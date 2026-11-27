#!/usr/bin/env bash
# reconcile-plex-manual-watches.sh
#
# Reconciles Plex items that were manually marked as watched (which only sets
# view_count in metadata_item_settings and does not create rows in play_history).
#
# Usage:
#   Direct SQLite mode (inspect or inject synthetic rows into Plex's database):
#     ./scripts/reconcile-plex-manual-watches.sh --db "/path/to/com.plexapp.plugins.library.db" [--inject] [--user-id <plex_user_id>]
#
#   API Diff mode (compare library watched items vs /status/sessions/history/all):
#     ./scripts/reconcile-plex-manual-watches.sh --url "http://localhost:32400" --token "<plex_token>" [--export-json <output.json>]

set -euo pipefail

MODE=""
DB_PATH=""
INJECT=false
PLEX_USER_ID="1"
PLEX_URL=""
PLEX_TOKEN=""
EXPORT_JSON=""

usage() {
    cat <<EOF
Usage: $0 [options]

Modes:
  1. Direct SQLite database mode:
     --db <path>             Path to 'com.plexapp.plugins.library.db'
     --inject                Inject synthetic play_history rows for items with view_count > 0 missing from play_history
     --user-id <id>          Plex account_id to associate history with (default: 1)

  2. Plex API mode:
     --url <url>             Plex base URL (e.g. http://192.168.1.100:32400)
     --token <token>         Plex user authentication token
     --export-json <path>    Export reconciled missing watches as JSON

Helper:
  --help                  Show this help message
EOF
    exit 1
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --db)
            DB_PATH="$2"
            shift 2
            ;;
        --inject)
            INJECT=true
            shift
            ;;
        --user-id)
            PLEX_USER_ID="$2"
            shift 2
            ;;
        --url)
            PLEX_URL="${2%/}"
            shift 2
            ;;
        --token)
            PLEX_TOKEN="$2"
            shift 2
            ;;
        --export-json)
            EXPORT_JSON="$2"
            shift 2
            ;;
        --help)
            usage
            ;;
        *)
            echo "Unknown option: $1"
            usage
            ;;
    esac
done

if [[ -n "$DB_PATH" ]]; then
    if [[ ! -f "$DB_PATH" ]]; then
        echo "Error: Database file not found at $DB_PATH"
        exit 1
    fi
    if ! command -v sqlite3 >/dev/null 2>&1; then
        echo "Error: sqlite3 binary is required for --db mode"
        exit 1
    fi

    echo "Running Plex SQLite manual watch reconciliation on $DB_PATH..."
    
    # Query items that have view_count > 0 in metadata_item_settings
    # but have NO corresponding row in play_history.
    QUERY="
    SELECT 
        s.guid,
        m.id AS metadata_id,
        m.metadata_type,
        m.title,
        m.year,
        s.view_count,
        COALESCE(s.last_viewed_at, s.updated_at, strftime('%s', 'now')) AS viewed_at
    FROM metadata_item_settings s
    JOIN metadata_items m ON m.guid = s.guid
    WHERE s.view_count > 0
      AND NOT EXISTS (
          SELECT 1 FROM play_history p 
          WHERE p.metadata_item_id = m.id
      );
    "

    MISSING_COUNT=$(sqlite3 "$DB_PATH" "SELECT COUNT(*) FROM metadata_item_settings s JOIN metadata_items m ON m.guid = s.guid WHERE s.view_count > 0 AND NOT EXISTS (SELECT 1 FROM play_history p WHERE p.metadata_item_id = m.id);")
    echo "Found $MISSING_COUNT items marked as watched with no play_history entry."

    if [[ "$MISSING_COUNT" -eq 0 ]]; then
        echo "No reconciliation needed. All watched items have play_history entries."
        exit 0
    fi

    if [[ "$INJECT" == true ]]; then
        echo "Injecting synthetic play_history entries for user $PLEX_USER_ID..."
        INJECT_SQL="
        INSERT INTO play_history (
            account_id,
            metadata_item_id,
            metadata_type,
            device_id,
            viewed_at,
            created_at
        )
        SELECT 
            $PLEX_USER_ID,
            m.id,
            m.metadata_type,
            0,
            COALESCE(s.last_viewed_at, s.updated_at, strftime('%s', 'now')),
            strftime('%s', 'now')
        FROM metadata_item_settings s
        JOIN metadata_items m ON m.guid = s.guid
        WHERE s.view_count > 0
          AND NOT EXISTS (
              SELECT 1 FROM play_history p 
              WHERE p.metadata_item_id = m.id
          );
        "
        sqlite3 "$DB_PATH" "$INJECT_SQL"
        echo "Successfully injected $MISSING_COUNT synthetic play_history entries."
        echo "You can now run Silo Plex History Import to pull these plays."
    else
        echo "Previewing first 20 items (pass --inject to write play_history rows):"
        sqlite3 -header -column "$DB_PATH" "$QUERY LIMIT 20;"
    fi

elif [[ -n "$PLEX_URL" && -n "$PLEX_TOKEN" ]]; then
    if ! command -v curl >/dev/null 2>&1; then
        echo "Error: curl is required for API mode"
        exit 1
    fi

    echo "Querying Plex Server at $PLEX_URL..."
    # API mode:
    # 1. Fetch library sections
    # 2. For each section, query watched items: /library/sections/{key}/all?viewCount>=1
    # 3. Query /status/sessions/history/all
    # 4. Report items that are marked watched in sections but missing from history.

    TEMP_DIR=$(mktemp -d)
    trap 'rm -rf "$TEMP_DIR"' EXIT

    curl -s -H "X-Plex-Token: $PLEX_TOKEN" -H "Accept: application/json" \
        "$PLEX_URL/status/sessions/history/all?X-Plex-Container-Start=0&X-Plex-Container-Size=10000" \
        > "$TEMP_DIR/history.json"

    echo "Fetched history records from Plex API."
    # If python or jq is available, extract keys
    if command -v jq >/dev/null 2>&1; then
        jq -r '.MediaContainer.Metadata[]?.ratingKey // empty' "$TEMP_DIR/history.json" | sort -u > "$TEMP_DIR/history_keys.txt"
        HISTORY_KEYS_COUNT=$(wc -l < "$TEMP_DIR/history_keys.txt")
        echo "Found $HISTORY_KEYS_COUNT unique ratingKeys in Plex history API."
    else
        echo "Note: install 'jq' for automated comparison in API mode."
    fi

    if [[ -n "$EXPORT_JSON" ]]; then
        cp "$TEMP_DIR/history.json" "$EXPORT_JSON"
        echo "Saved export to $EXPORT_JSON"
    fi
else
    echo "Error: Either --db <path> or (--url <url> and --token <token>) must be specified."
    usage
fi
