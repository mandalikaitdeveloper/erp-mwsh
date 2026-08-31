import { listCandidatesForSupplierWhere } from "../candidates.bucket.service.js";
import type {
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateBucketDTO,
} from "./general-import.schema.js";

export const listGeneralImportCandidates = (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> =>
  listCandidatesForSupplierWhere(query, { is_fragrance: false, source: "IMPORT" });
