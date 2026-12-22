import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { ApiClientError } from "@/lib/api";
import { qcPenyerahanKeys } from "../penyerahan/penyerahan.queries";
import { findLot } from "./incoming-ba-state";
import { terminalIncomingError } from "./incoming-errors";
import { incomingQueries, qcIncomingKeys } from "./incoming.queries";
import { baHoldPhotoDecisionSlug, baHoldPhotoSlugs, renderBaHoldPrint, type BaHoldPrint } from "./prints/ba-hold-print";
import { renderCountPrint } from "./prints/count-report-print";
import { useActionLotPrint } from "./use.lot-print";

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

/**
 * "Unduh BA" of one HOLD, on the pages Incoming and Penyerahan (final-decision BR14). QC signs this paper, so each print reads the
 * Incoming in its click: the loaded detail can be older than a save or a correction (form-templates BR5, BR8). A refused read (403, 404)
 * can end the access of the page too, so the open page reads its own data again and hides what it may no longer show (FS01).
 */
export function useActionBaPrint() {
  const client = useQueryClient();
  const store = useStore();
  const scope = useAuthScope();
  const { print, isPending } = useActionLotPrint();
  const renderBaHold = useBaHoldRender();
  const readIncoming = async (slug: string) => {
    try {
      // No retry: the print tab hides this page, and a hidden page pauses each retry until the print tab gives up.
      return await client.query({ ...incomingQueries.baPrint(slug, scope, () => authScopeFromStore(store)), retry: false });
    } catch (error) {
      if (terminalIncomingError(error)) {
        void client.invalidateQueries({ queryKey: qcIncomingKeys.scopedDetail(slug, scope), exact: true });
        void client.invalidateQueries({ queryKey: qcPenyerahanKeys.lots() });
      }
      throw error;
    }
  };
  const printBa = (incomingSlug: string, lotSlug: string, holdSlug: string) =>
    print(async () => {
      const incoming = await readIncoming(incomingSlug);
      const found = findLot(incoming, lotSlug);
      const count = found?.lot.counts.find(({ slug }) => slug === holdSlug);
      if (found && count) return renderCountPrint({ incoming, ...found, count });
      const hold = found?.lot.decisions.find(({ slug }) => slug === holdSlug);
      if (!found || !hold) throw new ApiClientError(404, "BA tidak ditemukan. Muat ulang halaman.");
      return renderBaHold({ incoming, ...found, hold });
    });
  return { printBa, isPending };
}
