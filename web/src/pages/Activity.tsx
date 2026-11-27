import { useInfiniteQuery } from "@tanstack/react-query";
import { useCurrentProfile } from "@/hooks/useCurrentProfile";
import { v2 } from "@/api/v2/request";
import { formatRuntimeMinutes } from "@/lib/mediaFormat";
import { formatRelativeTime } from "@/lib/date";
import { formatDate, formatTime } from "@/lib/datetime";
import {
  Clock,
  Tv,
  Film,
  Smartphone,
  Monitor,
  CheckCircle2,
  Activity as ActivityIcon,
} from "lucide-react";
import { ActivityWatchEntry } from "@/components/WatchHistoryTable";

interface ActivityResponse {
  items: ActivityWatchEntry[];
  page: {
    next_cursor?: string;
    has_more?: boolean;
  };
}

export default function Activity() {
  const { profile } = useCurrentProfile();

  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useInfiniteQuery<ActivityResponse>({
      queryKey: ["profile-activity-history", profile?.id],
      queryFn: async ({ pageParam }) => {
        const res = await v2("GET /api/v2/activity/history", {
          query: {
            limit: 25,
            cursor: pageParam as string | undefined,
          },
        });
        return (res ?? { items: [], page: {} }) as ActivityResponse;
      },
      getNextPageParam: (lastPage) => lastPage.page?.next_cursor || undefined,
      initialPageParam: undefined,
    });

  const allEntries = data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="container mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="border-border/40 flex items-center justify-between border-b pb-5">
        <div className="flex items-center gap-3">
          <div className="bg-primary/10 border-primary/20 text-primary rounded-xl border p-2.5">
            <ActivityIcon className="size-6" />
          </div>
          <div>
            <h1 className="text-foreground text-2xl font-bold tracking-tight">Activity</h1>
            <p className="text-muted-foreground text-sm">
              Watch history and playback sessions for {profile?.name || "your profile"}
            </p>
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="animate-pulse space-y-3">
          <div className="bg-muted/40 h-14 rounded-xl" />
          <div className="bg-muted/30 h-14 rounded-xl" />
          <div className="bg-muted/20 h-14 rounded-xl" />
        </div>
      ) : allEntries.length === 0 ? (
        <div className="border-border/40 bg-card/40 rounded-2xl border p-12 text-center backdrop-blur-md">
          <Clock className="text-muted-foreground mx-auto mb-3 size-12 opacity-60" />
          <h2 className="text-foreground text-lg font-semibold">No watch activity yet</h2>
          <p className="text-muted-foreground mx-auto mt-1 max-w-sm text-sm">
            Media you stream or mark as watched will appear here with detailed playback metrics.
          </p>
        </div>
      ) : (
        <div className="border-border/40 bg-card/60 overflow-hidden rounded-2xl border shadow-sm backdrop-blur-md">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-border/40 bg-muted/20 text-muted-foreground border-b font-semibold">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Device</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-border/20 text-foreground/90 divide-y">
                {allEntries.map((entry) => {
                  const date = new Date(entry.played_at);
                  const isRecent = Date.now() - date.getTime() < 7 * 24 * 60 * 60 * 1000;
                  const relative = formatRelativeTime(entry.played_at);
                  const isSeries = Boolean(entry.series_title);

                  return (
                    <tr key={entry.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="text-foreground font-semibold">
                          {isRecent && relative ? relative : formatDate(date, "medium")}
                        </div>
                        <div className="text-muted-foreground text-[11px]">{formatTime(date)}</div>
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-start gap-2.5">
                          {isSeries ? (
                            <Tv className="text-primary mt-0.5 size-4 shrink-0" />
                          ) : (
                            <Film className="text-primary mt-0.5 size-4 shrink-0" />
                          )}
                          <div className="min-w-0">
                            {isSeries ? (
                              <>
                                <div className="text-foreground truncate font-semibold">
                                  {entry.series_title}
                                </div>
                                <div className="text-muted-foreground text-[11px]">
                                  <span className="text-primary font-medium">
                                    {entry.season_number != null && entry.episode_number != null
                                      ? `S${entry.season_number}·E${entry.episode_number}`
                                      : entry.season_number === 0 && entry.episode_number != null
                                        ? `Special·E${entry.episode_number}`
                                        : "Episode"}
                                  </span>{" "}
                                  {entry.title && `— ${entry.title}`}
                                </div>
                              </>
                            ) : (
                              <div className="text-foreground truncate font-semibold">
                                {entry.title || "Movie"}{" "}
                                {entry.year && (
                                  <span className="text-muted-foreground font-normal">
                                    ({entry.year})
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="font-medium">
                          {entry.played_seconds && entry.played_seconds > 0
                            ? formatRuntimeMinutes(Math.round(entry.played_seconds / 60))
                            : "—"}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {entry.device_platform?.toLowerCase().includes("mobile") ||
                          entry.device_platform?.toLowerCase().includes("android") ||
                          entry.device_platform?.toLowerCase().includes("ios") ? (
                            <Smartphone className="text-muted-foreground size-3.5" />
                          ) : (
                            <Monitor className="text-muted-foreground size-3.5" />
                          )}
                          <span className="font-medium">{entry.client_name || "Silo App"}</span>
                          {entry.device_platform && (
                            <span className="text-muted-foreground text-[11px]">
                              ({entry.device_platform})
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span className="text-muted-foreground capitalize">
                          {entry.play_method ? entry.play_method.replace("_", " ") : "Direct"}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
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

          {hasNextPage && (
            <div className="border-border/30 bg-muted/10 border-t p-4 text-center">
              <button
                type="button"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="bg-primary/10 hover:bg-primary/20 text-primary border-primary/20 inline-flex items-center justify-center rounded-lg border px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {isFetchingNextPage ? "Loading more..." : "Load More Activity"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
