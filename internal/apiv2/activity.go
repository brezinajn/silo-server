package apiv2

import (
	"context"
	"net/http"
	"strconv"

	"github.com/Silo-Server/silo-server/internal/userstore"
)

// ActivityService defines the activity operations backed by the user store.
type ActivityService interface {
	GetTitleWatchHistory(ctx context.Context, userID int, profileID string, mediaType string, tmdbID int, contentID string, title string) ([]userstore.WatchHistoryEntry, error)
	ListActivityHistory(ctx context.Context, userID int, profileID string, after *userstore.HistoryKey, limit int) ([]userstore.WatchHistoryEntry, error)
}

// ActivityWatchEntry represents one watch session in the activity history.
type ActivityWatchEntry struct {
	ID             string  `json:"id" doc:"Unique history record ID" example:"1042"`
	MediaItemID    string  `json:"media_item_id" doc:"Catalog content ID or unhosted ID" example:"movie:heat-1995"`
	PlayedAt       Instant `json:"played_at" doc:"When the watch occurred" example:"2026-01-02T03:04:05.000Z"`
	Completed      bool    `json:"completed" doc:"Whether the watch reached completion threshold" example:"true"`
	Title          string  `json:"title,omitempty" doc:"Title of movie or episode" example:"Heat"`
	SeriesTitle    string  `json:"series_title,omitempty" doc:"Series title if episode" example:"Breaking Bad"`
	SeasonNumber   *int    `json:"season_number,omitempty" doc:"Season number if episode" example:"1"`
	EpisodeNumber  *int    `json:"episode_number,omitempty" doc:"Episode number if episode" example:"1"`
	Year           *int    `json:"year,omitempty" doc:"Release year" example:"1995"`
	ClientName     string  `json:"client_name,omitempty" doc:"Client or player app" example:"Silo Web"`
	DevicePlatform string  `json:"device_platform,omitempty" doc:"Device or OS platform" example:"Chrome / macOS"`
	PlayedSeconds  float64 `json:"played_seconds,omitempty" doc:"Seconds watched during this session" example:"7200"`
	PlayMethod     string  `json:"play_method,omitempty" doc:"Playback method: direct_play, direct_stream, transcode" example:"direct_play"`
}

// TitleHistoryInput is the query for watch history of a specific title.
type TitleHistoryInput struct {
	MediaType string `query:"media_type" doc:"Media type: movie or series" example:"movie"`
	TMDBID    int    `query:"tmdb_id" doc:"TMDB ID (optional)" example:"949"`
	ContentID string `query:"content_id" doc:"Silo Content ID (optional)" example:"movie:heat-1995"`
	Title     string `query:"title" doc:"Title or Series Title (optional)" example:"Breaking Bad"`
}

// TitleHistoryOutput is the response containing the title's watch history.
type TitleHistoryOutput struct {
	Body struct {
		Items []ActivityWatchEntry `json:"items" doc:"List of watch sessions for this title, most recent first"`
	}
}

// ActivityListInput is the query for profile activity history.
type ActivityListInput struct {
	LimitParam
	Cursor string `query:"cursor" doc:"Opaque cursor from page.next_cursor" example:"eyJvIjo1MH0"`
}

// ActivityCollection is the response envelope for paginated activity history.
type ActivityCollection struct {
	Collection[ActivityWatchEntry]
}

// ActivityCollectionOutput is the listProfileActivityHistory response.
type ActivityCollectionOutput struct {
	Body ActivityCollection
}

// ActivityCapabilities represents the activity capability document.
type ActivityCapabilities struct {
	Capability
	UnhostedSupported bool `json:"unhosted_supported" doc:"Whether unhosted watch history is supported"`
}

// ActivityCapabilitiesOutput is the getActivityCapabilities response.
type ActivityCapabilitiesOutput struct {
	Status       int
	ETag         string `header:"ETag"`
	CacheControl string `header:"Cache-Control"`
	Body         ActivityCapabilities
}

const opListActivityHistory = "listProfileActivityHistory"

func registerActivity(reg *Registry) {
	cursors := NewCursors(reg.deps.CursorSecret)

	// GET /api/v2/activity/capabilities
	Register(reg, Operation{
		Operation: humaOp(http.MethodGet, Prefix+"/activity/capabilities", "getActivityCapabilities", "activity",
			"Discover playback activity and history capabilities."),
		Class:         ClassProfileScoped,
		ServiceBacked: true,
	}, func(ctx context.Context, _ *CapabilityInput) (*ActivityCapabilitiesOutput, error) {
		state := StateAvailable
		if reg.deps.Activity == nil {
			state = StateNotConfigured
		}
		allowed := capabilityLoginAllowed(ctx)
		return &ActivityCapabilitiesOutput{
			CacheControl: cacheControlPrivateNoCache,
			Body: ActivityCapabilities{
				Capability: Capability{
					State:   state,
					Allowed: &allowed,
				},
				UnhostedSupported: true,
			},
		}, nil
	})

	// GET /api/v2/activity/title-history
	Register(reg, Operation{
		Operation: humaOp(http.MethodGet, Prefix+"/activity/title-history", "getTitleWatchHistory", "activity",
			"Get watch sessions for a specific title (movie or series) for the acting profile."),
		Class:         ClassProfileScoped,
		ServiceBacked: true,
	}, func(ctx context.Context, in *TitleHistoryInput) (*TitleHistoryOutput, error) {
		return reg.getTitleWatchHistory(ctx, in)
	})

	// GET /api/v2/activity/history
	Register(reg, Operation{
		Operation: humaOp(http.MethodGet, Prefix+"/activity/history", opListActivityHistory, "activity",
			"List the acting profile's detailed play history sessions, most recent first."),
		Class:         ClassProfileScoped,
		ServiceBacked: true,
	}, func(ctx context.Context, in *ActivityListInput) (*ActivityCollectionOutput, error) {
		return reg.listActivityHistory(ctx, cursors, in)
	})
}

func (reg *Registry) getTitleWatchHistory(ctx context.Context, in *TitleHistoryInput) (*TitleHistoryOutput, error) {
	if reg.deps.Activity == nil {
		return nil, unavailable("activity")
	}
	userID, profileID, p := viewerIdentity(ctx)
	if p != nil {
		return nil, p
	}

	entries, err := reg.deps.Activity.GetTitleWatchHistory(ctx, userID, profileID, in.MediaType, in.TMDBID, in.ContentID, in.Title)
	if err != nil {
		return nil, serviceProblem(err)
	}

	items := make([]ActivityWatchEntry, 0, len(entries))
	for _, e := range entries {
		playedAt, p := storeInstant(e.WatchedAt)
		if p != nil {
			continue
		}
		var playedSec float64
		if e.PlayedSeconds != nil {
			playedSec = *e.PlayedSeconds
		}
		items = append(items, ActivityWatchEntry{
			ID:             e.ID,
			MediaItemID:    e.MediaItemID,
			PlayedAt:       playedAt,
			Completed:      e.Completed,
			Title:          e.Title,
			SeriesTitle:    e.SeriesTitle,
			SeasonNumber:   e.SeasonNumber,
			EpisodeNumber:  e.EpisodeNumber,
			Year:           e.Year,
			ClientName:     e.ClientName,
			DevicePlatform: e.DevicePlatform,
			PlayedSeconds:  playedSec,
			PlayMethod:     e.PlayMethod,
		})
	}

	out := &TitleHistoryOutput{}
	out.Body.Items = items
	return out, nil
}

func (reg *Registry) listActivityHistory(ctx context.Context, cursors *Cursors, in *ActivityListInput) (*ActivityCollectionOutput, error) {
	if reg.deps.Activity == nil {
		return nil, unavailable("activity")
	}
	userID, profileID, p := viewerIdentity(ctx)
	if p != nil {
		return nil, p
	}

	scope := CursorScope{
		OperationID: opListActivityHistory,
		Security:    strconv.Itoa(userID) + "/" + profileID,
		Sort:        "-played_at,-id",
		Tiebreaker:  "id",
	}

	var after *userstore.HistoryKey
	if in.Cursor != "" {
		var pos historyPosition
		if p := cursors.Decode(scope, in.Cursor, &pos); p != nil {
			return nil, p
		}
		after = &userstore.HistoryKey{WatchedAt: pos.WatchedAt, ID: pos.ID}
	}

	entries, err := reg.deps.Activity.ListActivityHistory(ctx, userID, profileID, after, in.Limit+1)
	if err != nil {
		return nil, serviceProblem(err)
	}

	next := ""
	if len(entries) > in.Limit {
		entries = entries[:in.Limit]
		last := entries[len(entries)-1]
		next, err = cursors.Encode(scope, historyPosition{WatchedAt: last.WatchedAt, ID: last.ID})
		if err != nil {
			return nil, NewProblem(TypeInternalError, "An unexpected error occurred.")
		}
	}

	items := make([]ActivityWatchEntry, 0, len(entries))
	for _, e := range entries {
		playedAt, p := storeInstant(e.WatchedAt)
		if p != nil {
			continue
		}
		var playedSec float64
		if e.PlayedSeconds != nil {
			playedSec = *e.PlayedSeconds
		}
		items = append(items, ActivityWatchEntry{
			ID:             e.ID,
			MediaItemID:    e.MediaItemID,
			PlayedAt:       playedAt,
			Completed:      e.Completed,
			Title:          e.Title,
			SeriesTitle:    e.SeriesTitle,
			SeasonNumber:   e.SeasonNumber,
			EpisodeNumber:  e.EpisodeNumber,
			Year:           e.Year,
			ClientName:     e.ClientName,
			DevicePlatform: e.DevicePlatform,
			PlayedSeconds:  playedSec,
			PlayMethod:     e.PlayMethod,
		})
	}

	return &ActivityCollectionOutput{
		Body: ActivityCollection{Collection: Paginated(items, next)},
	}, nil
}
