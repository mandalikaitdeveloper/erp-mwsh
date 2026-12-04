import { useEffect, useMemo } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Option } from "@/components/ui/form/select";
import { useSetAtom } from "jotai";
import { useActionTableReport } from "@/hooks/use-table-report-actions";
import { printTableReportInHost } from "@/lib/utils/print-host";
import { formatSignOffPeriod } from "@/lib/utils/print-signature";
import type { ApiClientError } from "@/lib/api";
import type { RefreshSession } from "@/features/auth/auth.refresh-lock";
import { useRmIssuanceDisabled } from "@/features/auth/use.rm-issuance-disabled";
import { notificationAtom } from "@/shared/store";
import type {
  QueryItemIssuanceDTO,
  QueryItemIssuanceEntryDTO,
  QueryItemIssuanceItemsDTO,
  QueryItemIssuanceRekapDTO,
  RequestItemIssuanceLockDTO,
  RequestSaveItemIssuanceFgDTO,
  RequestSaveItemIssuanceRmDTO,
  ResponseItemIssuanceLockDTO,
  ResponseSaveItemIssuanceFgDTO,
  ResponseSaveItemIssuanceRmDTO,
} from "@erp/shared/item/issuance/issuance.schema";
import type {
  RequestItemIssuanceRekapReportFgDTO,
  RequestItemIssuanceRekapReportRmDTO,
  RequestItemIssuanceReportFgDTO,
  RequestItemIssuanceReportRmDTO,
  ResponseItemIssuanceRekapReportFgDTO,
  ResponseItemIssuanceRekapReportRmDTO,
  ResponseItemIssuanceReportFgDTO,
  ResponseItemIssuanceReportRmDTO,
} from "@erp/shared/item/issuance/issuance.report.schema";
import { ITEM_ISSUANCE_KEY, itemIssuanceQueries } from "./issuance.queries";
import * as issuanceService from "./issuance.service";
import type { ItemIssuanceType } from "./issuance.service";

// ─── READ ──────────────────────────────────────────────────────────
export function useItemIssuanceList(type: ItemIssuanceType, params: QueryItemIssuanceDTO) {
  return useQuery(itemIssuanceQueries.list(type, params));
}

export function useItemIssuanceRekap(type: ItemIssuanceType, params: QueryItemIssuanceRekapDTO | undefined) {
  return useQuery(itemIssuanceQueries.rekap(type, params));
}

export function useItemIssuanceEntry(type: ItemIssuanceType, params: QueryItemIssuanceEntryDTO | undefined) {
  return useQuery(itemIssuanceQueries.entry(type, params));
}

export function useItemIssuanceEligibleItems(type: ItemIssuanceType, params: QueryItemIssuanceItemsDTO | undefined) {
  return useQuery(itemIssuanceQueries.eligibleItems(type, params));
}

function useChannelPages(is_active?: boolean) {
  const q = useInfiniteQuery(itemIssuanceQueries.channels(is_active === undefined ? {} : { is_active }));
  useEffect(() => {
    if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
  }, [q.fetchNextPage, q.hasNextPage, q.isFetchingNextPage]);
  const channels = useMemo(() => q.data?.pages.flatMap((page) => page.items) ?? [], [q.data]);
  return { channels, isLoading: q.isLoading || q.isFetchingNextPage, isError: q.isError };
}

/** Active channels as select options (filters, import page). */
export function useItemIssuanceActiveChannels() {
  const { channels, isLoading, isError } = useChannelPages(true);
  const options = useMemo<Option[]>(() => channels.map((entry) => ({ value: entry.code, label: entry.name })), [channels]);
  return { options, isLoading, isError };
}

/** Every channel, active or not (lock panel, rekap page). */
export function useItemIssuanceAllChannels() {
  return useChannelPages();
}

function useInvalidateItemIssuance() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: [ITEM_ISSUANCE_KEY], type: "all" });
}

// ─── WRITE ─────────────────────────────────────────────────────────
export function useFormItemIssuance(type: ItemIssuanceType) {
  const setNotif = useSetAtom(notificationAtom);
  const invalidate = useInvalidateItemIssuance();
  const disabled = useRmIssuanceDisabled();

  const save = useMutation<
    ResponseSaveItemIssuanceFgDTO | ResponseSaveItemIssuanceRmDTO,
    ApiClientError,
    RequestSaveItemIssuanceFgDTO | RequestSaveItemIssuanceRmDTO,
    RefreshSession | undefined
  >({
    mutationKey: [ITEM_ISSUANCE_KEY, type, "save"],
    mutationFn: (body) => issuanceService.save(type, body),
    // BR3: an RM save while FG Forecast is active answers 409. FG is not affected, so only RM reads the session.
    onMutate: () => (type === "rm" ? disabled.begin() : undefined),
    onSuccess: (data) => {
      // ui.md: "Issuance GOR-30 Oktober 2026 disimpan".
      setNotif({ title: "Simpan Issuance", message: `Issuance ${data.sku} ${formatSignOffPeriod(data.month, data.year)} disimpan` });
      invalidate();
    },
    onError: (error, _body, requestedBy) => {
      if (type === "rm") disabled.fromError(error, requestedBy);
    },
  });

  return { save };
}

// ─── ACTION ────────────────────────────────────────────────────────
export function useActionItemIssuance(type: ItemIssuanceType) {
  const setNotif = useSetAtom(notificationAtom);
  const invalidate = useInvalidateItemIssuance();
  const disabled = useRmIssuanceDisabled();

  const lock = useMutation<ResponseItemIssuanceLockDTO, ApiClientError, RequestItemIssuanceLockDTO, RefreshSession | undefined>({
    mutationKey: [ITEM_ISSUANCE_KEY, type, "lock"],
    mutationFn: (body) => issuanceService.lock(type, body),
    // BR3: an RM lock or unlock while FG Forecast is active answers 409. FG is not affected.
    onMutate: () => (type === "rm" ? disabled.begin() : undefined),
    onSuccess: (data, body) => {
      // Result text of the lock side panel (ui.md): the count with the action, or a note for no row.
      setNotif(data.affected > 0
        ? { title: body.action === "lock" ? "Kunci Issuance" : "Buka Kunci Issuance", message: `${data.affected} data ${body.action === "lock" ? "dikunci" : "dibuka"}` }
        : { title: "Tidak Ada Perubahan", message: "Tidak ada data issuance untuk pilihan ini." });
      invalidate();
    },
    onError: (error, _body, requestedBy) => {
      if (type === "rm") disabled.fromError(error, requestedBy);
    },
  });

  return { lock };
}

// ─── REPORT (export-csv: CSV download and print) ───────────────────
export function useActionItemIssuanceReport(type: ItemIssuanceType) {
  return useActionTableReport<
    RequestItemIssuanceReportFgDTO | RequestItemIssuanceReportRmDTO,
    ResponseItemIssuanceReportFgDTO | ResponseItemIssuanceReportRmDTO
  >({
    csv: (body) => issuanceService.reportCsv(type, body),
    report: (body) => issuanceService.report(type, body),
    filename: `pengeluaran-item-${type}.csv`,
    print: printTableReportInHost,
  });
}

export function useActionItemIssuanceRekapReport(type: ItemIssuanceType) {
  return useActionTableReport<
    RequestItemIssuanceRekapReportFgDTO | RequestItemIssuanceRekapReportRmDTO,
    ResponseItemIssuanceRekapReportFgDTO | ResponseItemIssuanceRekapReportRmDTO
  >({
    csv: (body) => issuanceService.rekapReportCsv(type, body),
    report: (body) => issuanceService.rekapReport(type, body),
    filename: `rekap-pengeluaran-item-${type}.csv`,
    print: printTableReportInHost,
  });
}
