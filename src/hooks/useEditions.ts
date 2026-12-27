import { useQuery } from "@tanstack/react-query";
import { publicGet } from "@/lib/api";
import type { ArticleListing } from "@/hooks/useArticles";

// ──────────────────────────────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────────────────────────────

export interface Sponsor {
  id: string;
  name: string;
  slug: string;
  logo_url: string;
  tagline: string | null;
  website_url: string | null;
}

export interface EditionListing {
  id: string;
  slug: string;
  year: number;
  month: number;
  edition_number: number | null;
  title: string | null;
  hero_description: string;
  cover_image_url: string | null;
  /** Fallback resuelto: imagen del artículo en posición 1 si no hay cover manual. */
  cover_fallback_url: string | null;
  cover_fallback_alt: string | null;
  published_at: string | null;
  sponsor: Sponsor | null;
}

export interface EditionDetail extends EditionListing {
  meta_title: string | null;
  meta_description: string | null;
  sponsored_article: ArticleListing | null;
  articles: ArticleListing[]; // ordered by edition_articles.position ASC
}

export interface AdjacentEditions {
  prev: { slug: string; year: number; month: number } | null;
  next: { slug: string; year: number; month: number } | null;
}

// ──────────────────────────────────────────────────────────────────────
// Queries (API pública: functions/api/v1/[[path]].ts)
// ──────────────────────────────────────────────────────────────────────

interface EditionListResponse {
  items: EditionListing[];
}

/** Listado público de ediciones publicadas, orden DESC.
 *  La API excluye la edición del mes actual y las futuras: una edición sale a
 *  la luz recién el día 1 del mes siguiente al que cubre. */
export const useEditionsList = () =>
  useQuery({
    queryKey: ["editions", "list"],
    queryFn: async (): Promise<EditionListing[]> => {
      const { items } = await publicGet<EditionListResponse>("/editions");
      return items;
    },
    staleTime: 1000 * 60 * 10,
  });

/** Detalle de una edición por slug, con artículos ordenados + nota patrocinada.
 *  La edición del mes actual y las futuras devuelven null (404 en la UI). */
export const useEdition = (slug: string | undefined) =>
  useQuery({
    queryKey: ["editions", "detail", slug],
    enabled: !!slug,
    queryFn: async (): Promise<EditionDetail | null> => {
      if (!slug) return null;
      try {
        return await publicGet<EditionDetail>(`/editions/${encodeURIComponent(slug)}`);
      } catch (error) {
        if ((error as { status?: number }).status === 404) return null;
        throw error;
      }
    },
    staleTime: 1000 * 60 * 5,
  });

/** Edición anterior y siguiente para el footer de navegación.
 *  La API solo devuelve ediciones pasadas y publicadas. */
export const useAdjacentEditions = (editionSlug: string | undefined) =>
  useQuery({
    queryKey: ["editions", "adjacent", editionSlug],
    enabled: !!editionSlug,
    queryFn: async (): Promise<AdjacentEditions> => {
      if (!editionSlug) return { prev: null, next: null };
      try {
        return await publicGet<AdjacentEditions>(`/editions/${encodeURIComponent(editionSlug)}/adjacent`);
      } catch (error) {
        if ((error as { status?: number }).status === 404) return { prev: null, next: null };
        throw error;
      }
    },
    staleTime: 1000 * 60 * 10,
  });

/** Sponsored info para mostrar el badge en Article.tsx cuando una nota es patrocinada. */
export interface ArticleSponsorship {
  edition_slug: string;
  edition_year: number;
  edition_month: number;
  edition_number: number | null;
  sponsor_name: string | null;
  sponsor_logo: string | null;
}

export const useArticleSponsorship = (articleSlug: string | undefined) =>
  useQuery({
    queryKey: ["editions", "sponsorship", articleSlug],
    enabled: !!articleSlug,
    queryFn: async (): Promise<ArticleSponsorship | null> => {
      if (!articleSlug) return null;
      const { sponsorship } = await publicGet<{ sponsorship: ArticleSponsorship | null }>(
        `/articles/${encodeURIComponent(articleSlug)}/sponsorship`,
      );
      return sponsorship;
    },
    staleTime: 1000 * 60 * 30,
  });
