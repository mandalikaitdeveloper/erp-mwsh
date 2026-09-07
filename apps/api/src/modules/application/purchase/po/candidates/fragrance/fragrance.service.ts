import prisma from "../../../../../../config/prisma.js";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { listCandidatesForSupplierWhere } from "../candidates.bucket.service.js";
import { listSuppliersForRmWithClient } from "../../suppliers/suppliers.service.js";
import { assertCandidateScope, addCandidateToDraft } from "../candidate-draft.service.js";
import type { RequestUser } from "../../../../../../types/index.js";
import type {
  QueryPurchaseRmCandidateDTO,
  RequestPurchaseRmCandidateDraftActionDTO,
  ResponsePurchaseRmCandidateBucketDTO,
  ResponsePurchaseRmSupplierCompareDTO,
} from "../candidates.schema.js";

export const listFragranceCandidates = (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> =>
  listCandidatesForSupplierWhere(query, { is_fragrance: true });

export const listFragranceSuppliers = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
  prisma.$transaction(async (tx) => {
    await assertCandidateScope(tx, rmSlug, { is_fragrance: true });
    return listSuppliersForRmWithClient(tx, rmSlug, { is_fragrance: true });
  });

export const addFragranceCandidateToDraft = async (
  rmSlug: string,
  body: RequestPurchaseRmCandidateDraftActionDTO,
  actorEmail: string,
  actor: RequestUser,
): Promise<ResponsePurchaseOrderDTO> => addCandidateToDraft(
  rmSlug, body, actorEmail, actor, { is_fragrance: true },
);
