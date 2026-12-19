import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { incomingQueries } from "./incoming.queries";
import { baHoldPhotoSlugs, renderBaHoldPrint, type BaHoldPrint } from "./prints/ba-hold-print";

/**
 * The HTML of one BA HOLD with its photos (form FRM-QC-11, III Dokumentasi; user decision 2026-12-19). Each photo gets a new
 * short-lived link just before the print (AB12). A failed link stops the print, so a BA never prints without its photos.
 */
export function useBaHoldRender() {
  const client = useQueryClient();
  const store = useStore();
  const scope = useAuthScope();
  return async (data: Omit<BaHoldPrint, "photoLinks">): Promise<string> => {
    const slugs = baHoldPhotoSlugs(data);
    const links = await Promise.all(slugs.map((photoSlug) =>
      client.fetchQuery(incomingQueries.defectPhoto(data.incoming.slug, photoSlug, scope, () => authScopeFromStore(store)))));
    return renderBaHoldPrint({ ...data, photoLinks: new Map(slugs.map((slug, index) => [slug, links[index]!.url])) });
  };
}
