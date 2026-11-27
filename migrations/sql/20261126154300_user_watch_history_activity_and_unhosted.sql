-- +goose Up
-- Add metadata snapshot and device fields to user_watch_history so plays
-- can be displayed in full detail even when media is removed from the server,
-- and index by external provider IDs (TMDB) for fast title history lookups.
-- +goose StatementBegin
ALTER TABLE public.user_watch_history
    ADD COLUMN IF NOT EXISTS title TEXT,
    ADD COLUMN IF NOT EXISTS series_title TEXT,
    ADD COLUMN IF NOT EXISTS season_number INTEGER,
    ADD COLUMN IF NOT EXISTS episode_number INTEGER,
    ADD COLUMN IF NOT EXISTS year INTEGER,
    ADD COLUMN IF NOT EXISTS client_name TEXT,
    ADD COLUMN IF NOT EXISTS device_platform TEXT,
    ADD COLUMN IF NOT EXISTS played_seconds DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS play_method TEXT;

CREATE INDEX IF NOT EXISTS idx_user_watch_history_tmdb_id
    ON public.user_watch_history (user_id, profile_id, (watch_identity->'provider_ids'->>'tmdb'), watched_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_watch_history_series_tmdb_id
    ON public.user_watch_history (user_id, profile_id, (watch_identity->'series_provider_ids'->>'tmdb'), watched_at DESC);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS public.idx_user_watch_history_series_tmdb_id;
DROP INDEX IF EXISTS public.idx_user_watch_history_tmdb_id;

ALTER TABLE public.user_watch_history
    DROP COLUMN IF EXISTS play_method,
    DROP COLUMN IF EXISTS played_seconds,
    DROP COLUMN IF EXISTS device_platform,
    DROP COLUMN IF EXISTS client_name,
    DROP COLUMN IF EXISTS year,
    DROP COLUMN IF EXISTS episode_number,
    DROP COLUMN IF EXISTS season_number,
    DROP COLUMN IF EXISTS series_title,
    DROP COLUMN IF EXISTS title;
-- +goose StatementEnd
