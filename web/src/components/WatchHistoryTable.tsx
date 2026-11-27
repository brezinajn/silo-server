import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCurrentProfile } from "@/hooks/useCurrentProfile";
import { v2 } from "@/api/v2/request";
import { formatRuntimeMinutes } from "@/lib/mediaFormat";
import { formatRelativeTime } from "@/lib/date";
import { formatDate, formatTime } from "@/lib/datetime";
import { CheckCircle2, Clock, Tv, ChevronDown, ChevronUp } from "lucide-react";

export interface ActivityWatchEntry {
  id: string;
  media_item_id: string;
  played_at: string;
  completed: boolean;
  title?: string;
  series_title?: string;
  season_number?: number;
  episode_number?: number;
  year?: number;
  client_name?: string;
  device_platform?: string;
  played_seconds?: number;
  play_method?: string;
}

interface WatchHistoryTableProps {
  contentId?: string;
  tmdbId?: number | string;
  mediaType: "movie" | "series" | "season" | "episode";
  title?: string;
}

export function WatchHistoryTable({ contentId, tmdbId, mediaType, title }: WatchHistoryTableProps) {
  const { profile } = useCurrentProfile();
  const [expanded, setExpanded] = useState(true);

  const { data, isLoading } = useQuery<{ items: ActivityWatchEntry[] }>({
    queryKey: ["title-watch-history", mediaType, contentId, tmdbId, title, profile?.id],
    queryFn: async () => {
      const numericTmdbId = tmdbId ? Number(tmdbId) : undefined;
      const res = await v2("GET /api/v2/activity/title-history", {
        query: {
          media_type: mediaType,
          content_id: contentId,
          tmdb_id: Number.isFinite(numericTmdbId) ? numericTmdbId : undefined,
          title: title || undefined,
        },
      });
      return (res ?? { items: [] }) as { items: ActivityWatchEntry[] };
    },
    enabled: Boolean(contentId || tmdbId || title),
  });

  const items = data?.items ?? [];

  if (isLoading) {
    return (
      <div className="border-border/40 bg-card/60 animate-pulse rounded-xl border p-5 backdrop-blur-md">
        <div className="bg-muted/40 mb-4 h-5 w-40 rounded" />
        <div className="space-y-2">
          <div className="bg-muted/20 h-8 rounded" />
          <div className="bg-muted/20 h-8 rounded" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="border-border/30 bg-card/40 rounded-xl border p-5 backdrop-blur-md">
        <div className="flex items-center justify-between">
          <div className="text-foreground/90 flex items-center gap-2 text-sm font-semibold">
            <Clock className="text-primary size-4" />
            <span>Play History</span>
          </div>
          <span className="text-muted-foreground text-xs">No plays recorded yet</span>
        </div>
      </div>
    );
  }

  return (
    <div className="border-border/40 bg-card/60 overflow-hidden rounded-xl border backdrop-blur-md">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="bg-muted/20 hover:bg-muted/30 flex w-full items-center justify-between p-4 text-left transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <Clock className="text-primary size-4" />
          <span className="text-foreground text-sm font-semibold tracking-tight">Play History</span>
          <span className="bg-primary/10 text-primary border-primary/20 rounded-full border px-2 py-0.5 text-xs font-medium">
            {items.length} {items.length === 1 ? "play" : "plays"}
          </span>
        </div>
        <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
          <span>{expanded ? "Collapse" : "Expand"}</span>
          {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
        </div>
      </button>

      {expanded && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-border/40 bg-muted/10 text-muted-foreground border-b font-medium">
                <th className="px-4 py-2.5">Date & Time</th>
                {(mediaType === "series" || mediaType === "season") && (
                  <th className="px-4 py-2.5">Episode</th>
                )}
                <th className="px-4 py-2.5">Duration</th>
                <th className="px-4 py-2.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-border/20 text-foreground/90 divide-y">
              {items.map((entry) => {
                const date = new Date(entry.played_at);
                const isRecent = Date.now() - date.getTime() < 7 * 24 * 60 * 60 * 1000;
                const relative = formatRelativeTime(entry.played_at);
                return (
                  <tr key={entry.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="text-foreground font-medium">
                        {isRecent && relative ? relative : formatDate(date, "medium")}
                      </div>
                      <div className="text-muted-foreground text-[11px]">{formatTime(date)}</div>
                    </td>

                    {(mediaType === "series" || mediaType === "season") && (
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5 font-medium">
                          <Tv className="text-muted-foreground size-3.5 shrink-0" />
                          <span className="text-primary font-semibold">
                            {entry.season_number === 0
                              ? entry.episode_number != null
                                ? `Special·E${entry.episode_number}`
                                : "Special"
                              : entry.season_number != null && entry.episode_number != null
                                ? `S${entry.season_number}·E${entry.episode_number}`
                                : entry.season_number != null
                                  ? `S${entry.season_number}`
                                  : entry.episode_number != null
                                    ? `E${entry.episode_number}`
                                    : "Special"}
                          </span>
                          {entry.title ? (
                            <span className="text-muted-foreground max-w-[200px] truncate">
                              — {entry.title}
                            </span>
                          ) : null}
                        </div>
                      </td>
                    )}

                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-medium">
                        {entry.played_seconds && entry.played_seconds > 0
                          ? formatRuntimeMinutes(Math.round(entry.played_seconds / 60))
                          : "—"}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {entry.completed ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
                          <CheckCircle2 className="size-3" />
                          Completed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-400">
                          Partial
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
