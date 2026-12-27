import { useQuery, useQueryClient } from "@tanstack/react-query";
import { publicGet } from "@/lib/api";
import { useCallback } from "react";

// Lightweight article for listings (home, grid, cards)
export interface ArticleListing {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string | null;
  featured_image_url: string | null;
  featured_image_alt: string | null;
  published_at: string;
  reading_time_minutes: number;
  is_pinned: boolean;
  pinned_order: number;
  category_name: string;
  author_name: string;
}

// Full article for detail page
export interface Article extends ArticleListing {
  subtitle: string | null;
  content: string;
  updated_at: string;
  created_at: string;
  status: string;
  views: number;
  likes: number;
  clicks: number;
  is_featured: boolean;
  is_trending: boolean;
  article_tags: string[] | null;
  meta_title: string | null;
  meta_description: string | null;
  og_image_url: string | null;
  video_platform: string | null;
  video_code: string | null;
  video_embed_url: string | null;
}

// La API devuelve la forma final (nombres de autor y categoría ya resueltos).
// Ver functions/api/v1/[[path]].ts.
interface ArticleListingResponse {
  items: ArticleListing[];
}

export const useArticles = (enabled = true) => {
  return useQuery({
    queryKey: ["articles"],
    enabled,
    queryFn: async (): Promise<ArticleListing[]> => {
      const { items } = await publicGet<ArticleListingResponse>("/articles");
      return items;
    },
    staleTime: 1000 * 60 * 5, // 5 minutes
    gcTime: 1000 * 60 * 10,
    refetchOnWindowFocus: false,
    retry: 2,
  });
};

export const useArticleBySlug = (slug: string, enabled = true) => {
  return useQuery({
    queryKey: ["article", slug],
    queryFn: async (): Promise<Article | null> => {
      try {
        return await publicGet<Article>(`/articles/${encodeURIComponent(slug)}`);
      } catch (error) {
        if (error instanceof Error && "status" in error && (error as { status: number }).status === 404) return null;
        throw new Error(`Error fetching article: ${(error as Error).message}`);
      }
    },
    enabled: enabled && !!slug,
    staleTime: 1000 * 60 * 5,
  });
};

export const useSearchArticles = (query: string) => {
  const trimmed = query.trim();
  return useQuery({
    queryKey: ["articles-search", trimmed],
    queryFn: async (): Promise<ArticleListing[]> => {
      const { items } = await publicGet<ArticleListingResponse>("/search", { q: trimmed });
      return items;
    },
    enabled: trimmed.length >= 2,
    staleTime: 1000 * 60 * 2,
    retry: 1,
  });
};

// Notas que mencionan un término en el título o el cuerpo (los listados no traen el contenido).
export const useArticlesMentioning = (term: string | undefined) => {
  const trimmed = (term ?? "").trim();
  return useQuery({
    queryKey: ["articles-mentioning", trimmed],
    queryFn: async (): Promise<ArticleListing[]> => {
      const { items } = await publicGet<ArticleListingResponse>("/search", { q: trimmed, in: "content" });
      return items;
    },
    enabled: trimmed.length >= 2,
    staleTime: 1000 * 60 * 5,
    retry: 1,
  });
};

export const useCategories = () => {
  const { data: articles } = useArticles();

  const categories = articles
    ? [...new Set(articles.map((a) => a.category_name))].sort()
    : [];

  return categories;
};

// Prefetch hook for hover-based prefetching
export const usePrefetchArticle = () => {
  const queryClient = useQueryClient();

  return useCallback(
    (slug: string) => {
      queryClient.prefetchQuery({
        queryKey: ["article", slug],
        queryFn: async () => {
          try {
            return await publicGet<Article>(`/articles/${encodeURIComponent(slug)}`);
          } catch {
            return null;
          }
        },
        staleTime: 1000 * 60 * 5,
      });
    },
    [queryClient]
  );
};
