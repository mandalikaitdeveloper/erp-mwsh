import { z } from "zod";
import { QueryQCPenyerahanLotSchema, QueryQCPenyerahanSchema, type QueryQCPenyerahanDTO, type QueryQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { parseListSearch } from "@/lib/list-search";

const TabSchema = z.enum(["ready", "waiting", "history"]).catch("ready");
export type PenyerahanTab = z.infer<typeof TabSchema>;
export type ReadySearch = { tab: "ready" } & QueryQCPenyerahanLotDTO;
/** "Menunggu Diterima": the documents that wait for their warehouse (final-decision BR37). */
export type WaitingSearch = { tab: "waiting"; status: "SENT" } & Omit<QueryQCPenyerahanDTO, "status">;
export type HistorySearch = { tab: "history" } & QueryQCPenyerahanDTO;
export type PenyerahanSearch = ReadySearch | WaitingSearch | HistorySearch;

/** The URL of the page. Each tab has its own status values, so the status of the other tab falls away. */
export function parsePenyerahanSearch({ tab, ...search }: Record<string, unknown>): PenyerahanSearch {
  const open = TabSchema.parse(tab);
  if (open === "waiting") return { tab: open, ...parseListSearch(QueryQCPenyerahanSchema, search), status: "SENT" };
  return open === "history"
    ? { tab: "history", ...parseListSearch(QueryQCPenyerahanSchema, search) }
    : { tab: "ready", ...parseListSearch(QueryQCPenyerahanLotSchema, search) };
}
