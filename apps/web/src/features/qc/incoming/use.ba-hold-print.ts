import { notifyManager, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { ApiClientError } from "@/lib/api";
import { qcPenyerahanKeys } from "../penyerahan/penyerahan.queries";
import { findLot } from "./incoming-ba-state";
import { terminalIncomingError } from "./incoming-errors";
import { incomingQueries, qcIncomingKeys } from "./incoming.queries";
import { baHoldPhotoDecisionSlug, baHoldPhotoSlugs, renderBaHoldPrint, type BaHoldPrint } from "./prints/ba-hold-print";
import { renderCountPrint } from "./prints/count-report-print";
import { renderInspectionFormPrint } from "./prints/inspection-form-print";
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
 * Ends the access to the cached detail after a refused read of it (FS01). A query with data keeps its error through each later fetch, so
 * only a successful read shows the detail again. An earlier read stops, because its answer can be older than the refusal. It stops with an
 * error (`revert: false`): the default gives the cached detail to each caller that waits, such as "Laporan" of Penyerahan.
 */
async function refuseDetail(client: QueryClient, slug: string, scope: string, error: ApiClientError) {
  const target = { queryKey: qcIncomingKeys.scopedDetail(slug, scope), exact: true };
  // The refusal comes after the error of the stopped read, which would replace it.
  await client.cancelQueries(target, { revert: false });
  client.getQueryCache().find(target)?.setState({ status: "error", error });
  // After the notification of the refusal: a fast 429 or 503 would replace the refusal before the page has seen it.
  notifyManager.schedule(() => void client.invalidateQueries(target));
}

/**
 * The Incoming for a paper that QC signs. Each print reads it in its click: the loaded detail can be older than a save or a correction
 * (form-templates BR5, BR8, BR19). A refused read (403, 404) ends the access of the page too, so the page hides the detail at once and
 * reads it again (FS01).
 */
function useSignedPrintRead() {
  const client = useQueryClient();
  const store = useStore();
  const scope = useAuthScope();
  return async (slug: string) => {
    try {
      // No retry: the print tab hides this page, and a hidden page pauses each retry until the print tab gives up.
      return await client.query({ ...incomingQueries.signedPrint(slug, scope, () => authScopeFromStore(store)), retry: false });
    } catch (error) {
      if (error instanceof ApiClientError && terminalIncomingError(error)) {
        await refuseDetail(client, slug, scope, error);
        void client.invalidateQueries({ queryKey: qcPenyerahanKeys.lots() });
      }
      throw error;
    }
  };
}

/** "Unduh BA" of one HOLD, on the pages Incoming and Penyerahan (final-decision BR14). */
export function useActionBaPrint() {
  const { print, isPending } = useActionLotPrint();
  const readIncoming = useSignedPrintRead();
  const renderBaHold = useBaHoldRender();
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

/** "Unduh Pemeriksaan Barang Datang" of one lot (form-templates BR12, BR13). */
export function useActionInspectionFormPrint() {
  const { print, isPending } = useActionLotPrint();
  const readIncoming = useSignedPrintRead();
  const printInspectionForm = (incomingSlug: string, lotSlug: string) =>
    print(async () => {
      const incoming = await readIncoming(incomingSlug);
      const found = findLot(incoming, lotSlug);
      const form = found?.lot.inspection_form;
      if (!found || !form) throw new ApiClientError(404, "Form pemeriksaan lot ini tidak tersedia. Muat ulang halaman.");
      return renderInspectionFormPrint({ incoming, ...found, form });
    });
  return { printInspectionForm, isPending };
}
