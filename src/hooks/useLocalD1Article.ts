// Local synthetic-data experiment only. Vite enables it for serve, never build.
import { useQuery, useInfiniteQuery } from "@tanstack/react-query";
import { fetchLocalArticle, fetchLocalRelated, fetchLocalPage, fetchLocalSponsorship } from "@/lib/localD1Client";
declare const __D1_LOCAL_DEV__: boolean;
export const localD1Enabled = __D1_LOCAL_DEV__;
export function useLocalD1Article(slug: string) {
  return useQuery({
    queryKey: ["local-d1-article", slug],
    enabled: localD1Enabled && !!slug,
    retry: false,
    queryFn: () => fetchLocalArticle(slug),
  });
}
export function useLocalD1Related(category: string | undefined, slug: string | undefined) {
  return useQuery({
    queryKey: ["local-d1-related", category, slug],
    enabled: localD1Enabled && !!category && !!slug,
    retry: false,
    queryFn: () => fetchLocalRelated(category!, slug!),
  });
}

// Synthetic pagination only; query key isolates category changes.
export function useLocalD1Pages(category: string | null) {
  return useInfiniteQuery({
    queryKey: ['local-d1-pages', category],
    enabled: localD1Enabled,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchLocalPage(category, pageParam, pageParam === null ? 19 : 9),
    getNextPageParam: last => last.nextCursor ?? undefined,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function useLocalD1Sponsorship(slug: string) {
  return useQuery({
    queryKey: ['local-d1-sponsorship', slug],
    enabled: localD1Enabled && !!slug,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: () => fetchLocalSponsorship(slug),
  });
}
