import { listCandidatesForSupplierWhere } from "../candidates.bucket.service.js";
import type {
  QueryPurchaseRmCandidateDTO,
  ResponsePurchaseRmCandidateBucketDTO,
} from "./general-import.schema.js";
import prisma from "../../../../../../config/prisma.js";
import { listSuppliersForRmWithClient } from "../../suppliers/suppliers.service.js";
import type { ResponsePurchaseRmSupplierCompareDTO } from "../../suppliers/suppliers.schema.js";
import { addCandidateToDraft, assertCandidateScope } from "../candidate-draft.service.js";
import type { RequestPurchaseRmCandidateDraftActionDTO } from "../fragrance/fragrance.schema.js";
import type { RequestUser } from "../../../../../../types/index.js";

export const listGeneralImportCandidates = (
  query: QueryPurchaseRmCandidateDTO,
): Promise<ResponsePurchaseRmCandidateBucketDTO[]> =>
  listCandidatesForSupplierWhere(query, { is_fragrance: false, source: "IMPORT" });

export const listGeneralImportSuppliers = (rmSlug: string): Promise<ResponsePurchaseRmSupplierCompareDTO> =>
  prisma.$transaction(async (tx) => {
    await assertCandidateScope(tx, rmSlug, { is_fragrance: false, source: "IMPORT" });
    return listSuppliersForRmWithClient(tx, rmSlug, { is_fragrance: false, source: "IMPORT" });
  });

export const addGeneralImportCandidateToDraft = (rmSlug: string, body: RequestPurchaseRmCandidateDraftActionDTO, actorEmail: string, actor: RequestUser) =>
  addCandidateToDraft(rmSlug, body, actorEmail, actor, { is_fragrance: false, source: "IMPORT" });
