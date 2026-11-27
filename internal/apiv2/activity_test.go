package apiv2

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Silo-Server/silo-server/internal/userstore"
)

type fakeActivity struct {
	titleEntries []userstore.WatchHistoryEntry
	listEntries  []userstore.WatchHistoryEntry
}

func (f *fakeActivity) GetTitleWatchHistory(ctx context.Context, userID int, profileID string, mediaType string, tmdbID int, contentID string, title string) ([]userstore.WatchHistoryEntry, error) {
	return f.titleEntries, nil
}

func (f *fakeActivity) ListActivityHistory(ctx context.Context, userID int, profileID string, after *userstore.HistoryKey, limit int) ([]userstore.WatchHistoryEntry, error) {
	return f.listEntries, nil
}

func TestActivityEndpoints(t *testing.T) {
	year := 1995
	playedSec := 7200.0
	fake := &fakeActivity{
		titleEntries: []userstore.WatchHistoryEntry{
			{
				ID:             "1",
				ProfileID:      "p-test",
				MediaItemID:    "movie:heat-1995",
				WatchedAt:      "2026-01-02T15:04:05Z",
				Completed:      true,
				Title:          "Heat",
				Year:           &year,
				ClientName:     "Silo Web",
				DevicePlatform: "Chrome",
				PlayedSeconds:  &playedSec,
				PlayMethod:     "direct_play",
			},
		},
		listEntries: []userstore.WatchHistoryEntry{
			{
				ID:             "1",
				ProfileID:      "p-test",
				MediaItemID:    "movie:heat-1995",
				WatchedAt:      "2026-01-02T15:04:05Z",
				Completed:      true,
				Title:          "Heat",
				Year:           &year,
				ClientName:     "Silo Web",
				DevicePlatform: "Chrome",
				PlayedSeconds:  &playedSec,
				PlayMethod:     "direct_play",
			},
		},
	}

	deps := parityDeps(false)
	deps.Activity = fake
	handler := NewHandler(deps)

	withAuth := func(req *http.Request) *http.Request {
		req.Header.Set("Authorization", "Bearer "+memberToken)
		req.Header.Set("X-Profile-Id", "p-owner")
		return req
	}

	t.Run("capabilities", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, Prefix+"/activity/capabilities", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, withAuth(req))

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
		}

		var body ActivityCapabilities
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("unmarshal error: %v", err)
		}
		if body.State != StateAvailable || !body.UnhostedSupported {
			t.Fatalf("unexpected capability response: %+v", body)
		}
	})

	t.Run("title-history", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, Prefix+"/activity/title-history?media_type=movie&tmdb_id=949", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, withAuth(req))

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
		}

		var res struct {
			Items []ActivityWatchEntry `json:"items"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
			t.Fatalf("unmarshal error: %v", err)
		}
		if len(res.Items) != 1 || res.Items[0].Title != "Heat" {
			t.Fatalf("unexpected items: %+v", res.Items)
		}
	})

	t.Run("activity-history", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, Prefix+"/activity/history?limit=10", nil)
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, withAuth(req))

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
		}

		var res struct {
			Items []ActivityWatchEntry `json:"items"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil {
			t.Fatalf("unmarshal error: %v", err)
		}
		if len(res.Items) != 1 || res.Items[0].Title != "Heat" {
			t.Fatalf("unexpected items: %+v", res.Items)
		}
	})
}
