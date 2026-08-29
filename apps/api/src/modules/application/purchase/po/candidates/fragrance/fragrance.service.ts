import { listCandidatesForSupplierWhere } from "../candidates.shared.js";
import type {
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateBucketDTO,
} from "./fragrance.schema.js";

export const listFragranceCandidates = (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> =>
  listCandidatesForSupplierWhere(query, { is_fragrance: true });
