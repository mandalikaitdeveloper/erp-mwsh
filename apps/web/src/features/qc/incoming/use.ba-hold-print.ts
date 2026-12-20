import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { ApiClientError } from "@/lib/api";
import { incomingQueries } from "./incoming.queries";
import { baHoldPhotoDecisionSlug, baHoldPhotoSlugs, renderBaHoldPrint, type BaHoldPrint } from "./prints/ba-hold-print";

/**
 * The HTML of one BA HOLD with its photos (form FRM-QC-11, III Dokumentasi; user decision 2026-12-19). One read gives a new
 * short-lived link for every photo of the decision whose lines the BA shows (final-decision BR52, AB12). That decision has exactly the
 * photos that the BA prints. A failed read, a printed photo without exactly one link, or an extra link stops the print.
 */
export function useBaHoldRender() {
  const client = useQueryClient();
  const store = useStore();
  const scope = useAuthScope();
  return async (data: Omit<BaHoldPrint, "photoLinks">): Promise<string> => {
    const slugs = baHoldPhotoSlugs(data);
    if (slugs.length === 0) return renderBaHoldPrint(data);
    // One read per print: a failed read stops it, and a retry must not print after a refused link (L165: the rule stays here).
    const { photos } = await client.query({
      ...incomingQueries.decisionPhotos(data.incoming.slug, baHoldPhotoDecisionSlug(data), scope, () => authScopeFromStore(store)),
      retry: false,
    });
    const links = new Map(photos.map((photo) => [photo.slug, photo.url]));
    if (links.size !== photos.length || links.size !== slugs.length || slugs.some((slug) => !links.has(slug))) {
      throw new ApiClientError(502, "Foto BA tidak lengkap. Muat ulang halaman, lalu cetak lagi.");
    }
    return renderBaHoldPrint({ ...data, photoLinks: new Map(slugs.map((slug) => [slug, links.get(slug)!])) });
  };
}
