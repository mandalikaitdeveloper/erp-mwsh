export * from "@erp/shared/purchase/po/candidates/candidates.schema";

// Approver boxes of the candidates list (wo-signature): the contract lives with the sign-off schemas.
export {
  QueryApproversSchema,
  ResponseApproversSchema,
  type QueryApproversDTO,
  type ResponseApproversDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
