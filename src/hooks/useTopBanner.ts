import { useQuery } from "@tanstack/react-query";
import { publicGet } from "@/lib/api";

interface SiteSettingsResponse {
  banner: { imageUrl: string; linkUrl: string | null; altText: string | null } | null;
}

export interface TopBannerResult {
  imageUrl: string;
  linkUrl: string | null;
  altText: string;
}

/**
 * Lee la configuración del banner superior (sitewide) desde site_settings.
 * Devuelve null si está desactivado o no hay imagen.
 */
export const useTopBanner = () => {
  return useQuery<TopBannerResult | null>({
    queryKey: ["topBanner"],
    queryFn: async (): Promise<TopBannerResult | null> => {
      // La API devuelve null si el banner está desactivado o sin imagen.
      const settings = await publicGet<SiteSettingsResponse>("/site-settings");
      const banner = settings.banner;
      if (!banner) return null;
      return {
        imageUrl: banner.imageUrl,
        linkUrl: banner.linkUrl?.trim() || null,
        altText: banner.altText?.trim() || "Espacio publicitario",
      };
    },
    staleTime: 1000 * 60 * 10,
    retry: 1,
  });
};
