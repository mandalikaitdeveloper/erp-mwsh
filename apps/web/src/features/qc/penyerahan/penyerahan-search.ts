import { z } from "zod";
import { QueryQCPenyerahanLotSchema, QueryQCPenyerahanSchema, type QueryQCPenyerahanDTO, type QueryQCPenyerahanLotDTO } from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { parseListSearch } from "@/lib/list-search";

const TabSchema = z.enum(["ready", "history"]).catch("ready");
export type PenyerahanTab = z.infer<typeof TabSchema>;
export type ReadySearch = { tab: "ready" } & QueryQCPenyerahanLotDTO;
export type HistorySearch = { tab: "history" } & QueryQCPenyerahanDTO;
export type PenyerahanSearch = ReadySearch | HistorySearch;

/** The URL of the page. Each tab has its own status values, so the status of the other tab falls away. */
export function parsePenyerahanSearch({ tab, ...search }: Record<string, unknown>): PenyerahanSearch {
  return TabSchema.parse(tab) === "history"
    ? { tab: "history", ...parseListSearch(QueryQCPenyerahanSchema, search) }
    : { tab: "ready", ...parseListSearch(QueryQCPenyerahanLotSchema, search) };
}
