import { z } from "zod";
import { SupplierSource } from "../../../enums.js";
import {
  QueryPurchaseRmCandidateSchema,
  ResponsePurchaseRmCandidateSchema,
} from "../candidates.schema.js";

export { QueryPurchaseRmCandidateSchema };
export type { QueryPurchaseRmCandidateDTO } from "../candidates.schema.js";

export const ResponsePurchaseRmCandidateBucketSchema = ResponsePurchaseRmCandidateSchema.extend({
  supplier_slug: z.string(),
  supplier_name: z.string(),
  source: z.enum(SupplierSource),
});

export type ResponsePurchaseRmCandidateBucketDTO = z.infer<
  typeof ResponsePurchaseRmCandidateBucketSchema
>;
