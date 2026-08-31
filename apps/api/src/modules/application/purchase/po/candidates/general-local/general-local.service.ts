import { listCandidatesForSupplierWhere } from "../candidates.bucket.service.js";
import type {
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateBucketDTO,
} from "./general-local.schema.js";

export const listGeneralLocalCandidates = (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> =>
  listCandidatesForSupplierWhere(query, { is_fragrance: false, source: "LOCAL" });
