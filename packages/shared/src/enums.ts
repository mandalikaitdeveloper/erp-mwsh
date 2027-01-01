import { z } from "zod";

// Canonical enums — value-matched to apps/api/prisma/schema.prisma. Source of
// truth is Prisma; keep these arrays in sync (SP3 adds a parity check).
export const STATUS = ["PENDING", "ACTIVE", "SUSPENDED"] as const;
export const FG_STATUS = ["PENDING", "ACTIVE", "FAVOURITE", "DISCONTINUE", "NEW_LAUNCHING"] as const;
export const ROLE = ["STAFF", "SUPER_ADMIN", "OWNER", "DEVELOPER"] as const;
export const ITEM_TYPE = ["FG", "RM"] as const;
export const ITEM_STATUS = ["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"] as const;
export const GENDER = ["WOMEN", "MEN", "UNISEX"] as const;
export const ISSUANCE_TYPE = ["OFFLINE", "ONLINE", "SPIN_WHEEL", "GARANSI_OUT", "B2B", "LAIN_LAIN", "BAGI_VIAL"] as const;
export const SupplierSource = ["LOCAL", "IMPORT"] as const;
export const SupplierCurrency = ["IDR", "USD", "CNY", "EUR", "JPY"] as const;
export const TRANSFER_STATUS = ["PENDING", "APPROVED", "SHIPMENT", "RECEIVED", "FULFILLMENT", "COMPLETED", "PARTIAL", "MISSING", "REJECTED", "CANCELLED"] as const;
export const TRANSFER_LOCATION_TYPE = ["WAREHOUSE", "OUTLET"] as const;
export const MOVEMENT_TYPE = ["IN", "OUT", "CORRECTION"] as const;
export const MOVEMENT_ENTITY_TYPE = ["FG", "RM"] as const;
export const MOVEMENT_LOCATION_TYPE = ["WAREHOUSE", "OUTLET"] as const;
export const MOVEMENT_REF_TYPE = ["PURCHASE_ORDER", "STOCK_TRANSFER", "STOCK_ADJUSTMENT", "ISSUANCE_TRANSACTION", "MANUAL"] as const;
export const WAREHOUSE_TYPE = ["FINISH_GOODS", "RAW_MATERIAL"] as const;
export const OUTLET_TYPE = ["RETAIL", "ONLINE", "POPUP"] as const;
export const INTEGRATION_CLIENT_STATUS = ["ACTIVE", "SUSPENDED"] as const;
// NONE = session live. Equals the Prisma enum SsoLogoutStatus (parity).
export const SSO_LOGOUT_STATUS = ["NONE", "PENDING", "SENT", "FAILED"] as const;
// Lowercase on purpose: equal to the wire values of POST /api/integration/v1/stock-documents.
export const INTEGRATION_STOCK_DOCUMENT_KIND = ["sale", "refund", "transfer_out", "transfer_in", "transfer_cancel", "receipt", "adjust", "count", "opening", "write_off"] as const;
// Wire-only upload kinds for the Outlet Sales/BARDAT JSON storage feature. Not a
// Prisma enum or a database column — files live on disk keyed by kind + period.
export const OUTLET_UPLOAD_KIND = ["SALES", "BARDAT"] as const;
export const LogActivities = ["CREATE", "UPDATE", "DELETE", "CLEAN", "LOGIN", "LOGOUT"] as const;

export const PRODEV_PROJECTION_STATUS = ["OPEN", "FINISHED"] as const;
export const FORECAST_TREND =["UP", "DOWN", "STABLE"] as const;
export const FORECAST_STATUS = ["DRAFT", "FINALIZED", "ADJUSTED"] as const;
export const FORECAST_MODEL = [
  "SIMPLE_MOVING_AVERAGE",
  "MA3",
  "WEIGHTED_MOVING_AVERAGE",
  "EXPONENTIAL_SMOOTHING",
  "HOLT_WINTERS",
  "LINEAR_REGRESSION",
  "ETS",
  "THETA",
  "AUTO",
  "PERCENTAGE",
] as const;
// Models a run request may ask the statistical engine to use. `PERCENTAGE` is a
// stored result marker written by the FG percentage engine and is never a
// runnable model, so run requests validate against this subset instead.
export const FORECAST_RUN_MODEL = [
  "SIMPLE_MOVING_AVERAGE",
  "MA3",
  "WEIGHTED_MOVING_AVERAGE",
  "EXPONENTIAL_SMOOTHING",
  "HOLT_WINTERS",
  "LINEAR_REGRESSION",
  "ETS",
  "THETA",
  "AUTO",
] as const;
export const FORECAST_EXPORT_MODE = ["PURE", "DISPLAY"] as const;
export const FORECAST_METHOD = ["MODEL", "PERCENTAGE"] as const;
export const FORECAST_AUTO_METRIC = ["MAE", "MAPE"] as const;
// Reason of one RM model decision in the RM mode (BR4–BR9, BR12); value-matched to the Prisma enum
// ForecastModelDecisionReason (check:parity).
export const FORECAST_MODEL_DECISION_REASON = ["NEW", "THRESHOLD", "MARGIN", "KEPT", "NO_MAPE", "MARGIN_OFF", "MANUAL"] as const;
export const FORECAST_ROLE = ["MAIN_BOTTLE", "VIAL", "ATOMIZER", "SINGLE"] as const;
export const FORECAST_ROLE_LABEL = {
  MAIN_BOTTLE: "Main Bottle",
  VIAL: "Vial",
  ATOMIZER: "Atomizer",
  SINGLE: "Single",
} as const satisfies Record<(typeof FORECAST_ROLE)[number], string>;
export const FORECAST_DIAGNOSTIC_CODE = [
  "MISSING_ROLE", "NO_ANCHOR",
  "EDAR_TOTAL_NOT_100", "ACUAN_TOTAL_NOT_100", "FG_NOT_ELIGIBLE", "AMBIGUOUS_SUGGESTION",
] as const;
export const FORECAST_DIAGNOSTIC_SEVERITY = ["WARNING"] as const;
export const FORECAST_HISTORY_ENTITY = ["SETTINGS", "GROUP", "PERCENTAGE", "BOOTSTRAP"] as const;
export const FORECAST_HISTORY_ACTION = ["CREATE", "UPDATE", "DELETE", "CONFIRM"] as const;

export const PurchaseOrderStatus = ["DRAFT", "PENDING_APPROVAL", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"] as const;
export const PurchaseApprovalDecision = ["PENDING", "APPROVED", "CORRECTION_REQUESTED"] as const;
export const PurchaseApprovalCorrectionScope = ["PO_HEADER", "PO_ITEM", "PAYMENT_TERM", "CHARGE"] as const;
export const PurchaseApprovalCorrectionStatus = ["OPEN", "ADDRESSED"] as const;
export const PurchaseApprovalCorrectionField = ["ordered_qty", "unit_price", "percent_of_total", "due_date", "fixed_amount", "percent_value"] as const;
export const PurchaseApprovalCorrectionOutcome = ["APPLIED", "CHANGED", "UNCHANGED", "REMOVED"] as const;
export const PurchaseOrderSource = ["FORECAST_WORK_ORDER", "MANUAL", "MIXED"] as const;
// Wire-only authorization category derived from the current Supplier. This is
// intentionally not a Prisma enum or PurchaseOrder column.
export const PurchaseOrderCategory = ["FRAGRANCE", "IMPORT", "LOCAL"] as const;
export const PurchaseOrderChangeType = ["SUBMITTED", "APPROVED", "CORRECTION_REQUESTED", "ORDERED", "AMENDED", "REMAINDER_CANCELLED", "PAYMENT_TERMS_AMENDED", "PAYMENT_TERM_PAID", "PAYMENT_TERM_UNPAID", "PAYMENT_TERM_DOCUMENT_ADDED", "PAYMENT_TERM_DOCUMENT_REMOVED", "PAYMENT_RECORDED", "PAYMENT_CANCELLED", "DRAFT_CREATED", "DRAFT_GENERATED", "DRAFT_UPDATED", "SUPPLIER_CHANGED", "DRAFT_MERGED", "DRAFT_SPLIT", "REVISION_REQUESTED", "REVISION_RETURNED", "REVISION_WITHDRAWN", "SPLIT_APPLIED", "SPLIT_CREATED", "WORK_ORDERS_RETURNED", "DRAFT_ADJUSTED"] as const;
// Prisma enums PurchaseOrderSignedDocumentSource, PurchaseOrderRevisionType, PurchaseOrderRevisionStatus (transaction-control data.md → Enums).
export const PurchaseOrderSignedDocumentSource = ["APPROVE", "PUBLISH", "REVISION", "SPLIT_ORIGIN", "SPLIT_CHILD"] as const;
export const PurchaseOrderRevisionType = ["AMEND", "SPLIT", "CANCEL_REMAINDER"] as const;
export const PurchaseOrderRevisionStatus = ["PENDING", "APPLIED", "RETURNED", "WITHDRAWN"] as const;
export const PurchaseOrderTermDocumentType = ["SUPPLIER_INVOICE", "PAYMENT_PROOF", "OTHER"] as const;
export const PurchaseOrderChargeType = ["PERCENT", "FIXED"] as const;
export const PurchaseChargeTreatment = ["LANDED_COST", "INPUT_VAT", "PREPAID_TAX", "PERIOD_EXPENSE", "DISCOUNT"] as const;
export const PurchaseChargeBilledBy = ["SUPPLIER", "THIRD_PARTY"] as const;
export const PurchaseOrderPaymentStatus = ["UNPAID", "PARTIALLY_PAID", "PAID"] as const;
export const PurchaseOrderPaymentTermStatus = ["UNPAID", "PAID"] as const;
export const PURCHASE_ORDER_PAYMENT_RECORD_STATUS = ["ACTIVE", "CANCELLED"] as const;
export const PURCHASE_ORDER_PAYMENT_SOURCE = ["MANUAL", "LEGACY"] as const;
// po-payment-term BR5: mirrors the Prisma enum PurchaseOrderPaymentRemainderChoice.
export const PURCHASE_ORDER_PAYMENT_REMAINDER_CHOICE = ["KEEP", "MOVE"] as const;
export const NotificationType = ["PO_PAYMENT_RECORDED", "QC_COUNT_DIFFERENCE", "QC_RECEIVE_DIFFERENCE", "PO_PAYMENT_TERM_REMINDER", "RECOMMENDATION_WO_RETURNED", "DRAFT_PO_ADJUSTED"] as const;
export const PurchaseReceiptType = ["RECEIPT", "REVERSAL"] as const;
export const PurchaseTrackingProductionStage = ["WAITING", "IN_PRODUCTION", "READY_TO_SHIP"] as const;
// Receipt flow. Each array matches the Prisma enum with the same name (enum parity).
export const PurchaseRejectFollowupStatus = ["PENDING", "DONE", "VOIDED"] as const;
export const PurchaseRejectFollowupOutcome = ["REPLACE", "CLOSE_SHORT"] as const;
export const PurchaseReceiptQuantityCorrectionSourceKind = ["COUNT", "REJECT_REPLACE", "REJECT_REPLACE_REVERSAL"] as const;
// Stock condition. One database enum; the database rejects HOLD on FG rows and RETURN on the old stock tables (ADR 0027).
export const StockCondition = ["GOOD", "HOLD", "REJECT", "RETURN"] as const;
export const WarehouseStockRole = ["STANDARD", "QC_INCOMING", "IN_TRANSIT"] as const;
// Warehouse transfer. Each array matches the Prisma enum with the same name (enum parity).
export const StockTransferStatus = [
  "DRAFT",
  "PACKING_LIST",
  "PREPARED",
  "PENDING_SEND_APPROVAL",
  "READY_TO_SEND",
  "IN_TRANSIT",
  "COMPLETED",
  "CANCELLED",
] as const;
// Marks a stock transfer document: LEGACY = made before S7c1 on fg_stocks or rm_stocks, ITEM = item stock (transfer data.md → S7c1).
export const STOCK_DOMAIN = ["LEGACY", "ITEM"] as const;
// S7f (ADR 0028): the kind of one transfer end, and the direction of a transfer that has an outlet end. Wire values only; no Prisma enum.
export const StockTransferLocationKind = ["WAREHOUSE", "OUTLET"] as const;
// SHIPMENT = a Warehouse sends GOOD to an outlet (Kiriman). RETURN = an outlet sends RETURN to a Warehouse (Retur).
export const StockTransferOutletDirection = ["SHIPMENT", "RETURN"] as const;
export const StockTransferReceiptStatus = ["PENDING_APPROVAL", "ACCEPTED", "REJECTED"] as const;
export const StockTransferResolutionKind = ["RETURN", "LOSS"] as const;
export const StockTransferResolutionStatus = ["PENDING", "DONE", "REJECTED", "CANCELLED"] as const;
export const ConditionDocumentStatus = ["POSTED", "REVERSED"] as const;
export const ConditionDocumentOperation = ["RECLASSIFY", "REVERSAL"] as const;
// Wire subsets per entity (no Prisma enum of their own): RM uses all three; FG never uses HOLD.
export const RMStockCondition = ["GOOD", "HOLD", "REJECT"] as const;
export const FGStockCondition = ["GOOD", "REJECT"] as const;
// Item stock (ADR 0027). Each array below is a wire subset or matches the Prisma enum with the same name.
export const ItemFGStockCondition = ["GOOD", "REJECT", "RETURN"] as const;
export const ItemStockConditionMove = ["GOOD_REJECT", "GOOD_RETURN", "RETURN_REJECT"] as const;
export const ItemStockOutletReturnStatus = ["POSTED", "REVERSED"] as const;
export const ItemStockDisposalStatus = ["WAITING_APPROVAL", "APPROVED", "CANCELLED"] as const;
// Item stock S7g, the daily sales import per outlet (README BR88–BR96). The status matches the Prisma enum; the kind and the
// state are wire values: a line is a SALE (positive file QTY) or a CUSTOMER_RETURN (negative), the state is the worker state.
export const ItemStockSalesImportStatus = ["POSTED", "CANCELLED"] as const;
export const ItemStockSalesImportLineKind = ["SALE", "CUSTOMER_RETURN"] as const;
export const ItemStockSalesImportState = ["QUEUED", "RUNNING", "DONE", "FAILED"] as const;
// QC Incoming. Each array matches the Prisma enum with the same name (enum parity).
export const QCIncomingStatus = ["AWAITING_RECEIPT", "QUANTITY_CHECK", "QUALITY_CHECK", "INSPECTION_COMPLETED", "CANCELLED"] as const;
export const QCIncomingCorrectionKind = ["RECEIVE", "COUNT", "DECISION"] as const;
// LEGACY: the receipt posts at physical receipt. COUNT: the receipt posts at the count. DIRECT: GOOD posts on the destination warehouse.
export const QCIncomingCoverageRule = ["LEGACY", "COUNT", "DIRECT"] as const;
export const QCIssueType = ["CONSUMPTION", "LOAN"] as const;
export const QCIssuePurpose = ["SAMPLING", "CUSTOMS", "OTHER", "PRODEV"] as const;
export const QCIssueStatus = ["POSTED", "PARTIALLY_RETURNED", "RETURNED", "SETTLED", "REVERSED"] as const;
export const QCIssueCorrectionKind = ["ISSUE", "RETURN", "SETTLEMENT"] as const;
// Stock kind a QC lot becomes at the receive (Kertas Tester become their paired FG).
export const QCDestinationKind = ["RM", "FG"] as const;
export const STOCK_OPNAME_STATUS = ["PLANNED", "COUNTING", "COUNTED", "WAITING_APPROVAL", "POSTED", "CANCELLED"] as const;
export const STOCK_OPNAME_DECISION_TYPE = ["APPROVE", "RETURN"] as const;
export const QCApprovalStage = ["QC", "RM"] as const;
export const QCApprovalDecision = ["APPROVED", "REJECTED"] as const;
export const QCAttachmentOwnerType = ["INCOMING", "ISSUE", "HANDOVER", "DECISION", "COUNT"] as const;
// Prisma enum QCAttachmentDocumentType. DELIVERY_NOTE and PACKING_LIST belong to INCOMING owners only, BERITA_ACARA to DECISION and COUNT owners only.
export const QCAttachmentDocumentType = ["DELIVERY_NOTE", "PACKING_LIST", "OTHER", "BERITA_ACARA"] as const;
export const QCAuditEventType = [
  "INCOMING_CREATED", "INCOMING_UPDATED", "INCOMING_CANCELLED", "INCOMING_RECEIVED", "INCOMING_COUNTED", "INCOMING_DECIDED",
  "INCOMING_CORRECTED", "ISSUE_POSTED", "ISSUE_RETURNED", "ISSUE_SETTLED", "ISSUE_REVERSED", "ISSUE_RETURN_REVERSED",
  "ISSUE_SETTLEMENT_REVERSED", "HANDOVER_CREATED", "HANDOVER_REVISED", "HANDOVER_SUBMITTED", "HANDOVER_QC_APPROVED",
  "HANDOVER_RM_APPROVED", "HANDOVER_REJECTED", "HANDOVER_CANCELLED", "HANDOVER_RECEIVED", "HANDOVER_REVERSED",
  "ATTACHMENT_ADDED", "ATTACHMENT_DELETED", "LOT_PLACE_DECIDED",
  // Dormant S4-2c values: no wire schema or route uses them. They stay because the Prisma enum keeps them (A1, T22).
  "ISSUE_RELEASED", "ISSUE_RELEASE_REVERSED",
] as const;
// Quality decision and place of a lot (docs/modules/qc/lot-inspection/data.md and docs/modules/qc/lot-release/data.md → Enums).
// DECIDED is the final decision; the other three are outcomes of the quality check (docs/modules/qc/final-decision/data.md).
export const QCDecisionResult = ["DECIDED", "HOLD", "RECHECK", "RELEASED"] as const;
export const QCCountOutcome = ["RECHECK", "HOLD", "RELEASED"] as const;
// Request values of a quality check (no Prisma enum): REJECT_LOT stores a DECIDED decision that rejects the whole lot (BR13).
export const QCQualityCheckResult = ["RECHECK", "HOLD", "RELEASED", "REJECT_LOT"] as const;
// Request value only (full-inspection BR13): which check of a HOLD moves to "Hitung 100%" or "Sortir 100%". No Prisma enum.
export const QCFullInspectionCheck = ["COUNT", "QUALITY"] as const;
export const QCDecisionRecommendation = ["ACCEPT", "HOLD"] as const;
export const QCDefectSource = ["SAMPLE", "SORTING"] as const;
export const QCLotQualityStatus = ["HOLD", "RELEASE", "REJECT"] as const;
export const QCLotStockPlace = ["QC_WAREHOUSE", "DESTINATION"] as const;
// Prisma enum QCHandoverStatus. DRAFT, PENDING_*, and APPROVED belong to the removed handover.
export const QCHandoverStatus = [
  "DRAFT", "PENDING_QC_APPROVAL", "PENDING_RM_APPROVAL", "APPROVED", "SENT", "RECEIVED", "REJECTED", "CANCELLED", "REVERSED",
] as const;
// QC sampling standard (docs/modules/qc/sampling-standard/data.md → Enums; sampling-standard-simplify/data.md adds ARCHIVED
// and the three event types). Each array matches the Prisma enum with the same name.
export const QCSamplingStandardStatus = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export const QCInspectionLevel = ["S1", "S2", "S3", "S4", "I", "II", "III"] as const;
// LIMIT: lot at or below the full-inspection limit. LOT_NOT_ABOVE_SAMPLE: lot not larger than n unit of its cell.
export const QCFullInspectionReason = ["LIMIT", "LOT_NOT_ABOVE_SAMPLE"] as const;
// SPECIAL_DEFAULT_SET: the Default Uji Khusus mark moved (special-test BR6).
export const QCSamplingStandardEventType = ["CREATED", "UPDATED", "PUBLISHED", "DELETED", "DEFAULT_SET", "ARCHIVED", "RESTORED", "SPECIAL_DEFAULT_SET"] as const;
// RM Work Order and RM planning. Each array matches the Prisma enum with the same name (enum parity).
export const RMWorkOrderStatus = ["DRAFT", "APPROVED"] as const;
export const RmPlanningGroup = ["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"] as const;
export const RMWorkOrderChangeType = ["CREATED", "QUANTITY_UPDATED", "APPROVED", "RESET", "CORRECTION_UPDATED", "CORRECTION_CLEARED", "PO_ALLOCATED", "PRIORITY_UPDATED", "PO_RETURNED"] as const;

// z.enum wrappers + DTOs
export const StatusEnumSchema = z.enum(STATUS);
export const FGStatusEnumSchema = z.enum(FG_STATUS);
export const RoleEnumSchema = z.enum(ROLE);
export const GenderEnumSchema = z.enum(GENDER);
export const IssuanceTypeEnumSchema = z.enum(ISSUANCE_TYPE);
export const SupplierSourceEnumSchema = z.enum(SupplierSource);
export const SupplierCurrencyEnumSchema = z.enum(SupplierCurrency);
export const TransferStatusEnumSchema = z.enum(TRANSFER_STATUS);
export const TransferLocationTypeEnumSchema = z.enum(TRANSFER_LOCATION_TYPE);
export const MovementTypeEnumSchema = z.enum(MOVEMENT_TYPE);
export const MovementEntityTypeEnumSchema = z.enum(MOVEMENT_ENTITY_TYPE);
export const MovementLocationTypeEnumSchema = z.enum(MOVEMENT_LOCATION_TYPE);
export const MovementRefTypeEnumSchema = z.enum(MOVEMENT_REF_TYPE);
export const WarehouseTypeEnumSchema = z.enum(WAREHOUSE_TYPE);
export const OutletTypeEnumSchema = z.enum(OUTLET_TYPE);
export const IntegrationClientStatusEnumSchema = z.enum(INTEGRATION_CLIENT_STATUS);
export const SsoLogoutStatusEnumSchema = z.enum(SSO_LOGOUT_STATUS);
export const IntegrationStockDocumentKindEnumSchema = z.enum(INTEGRATION_STOCK_DOCUMENT_KIND);
export const LogActivitiesEnumSchema = z.enum(LogActivities);
export const ProdevProjectionStatusEnumSchema = z.enum(PRODEV_PROJECTION_STATUS);
export const ForecastTrendEnumSchema = z.enum(FORECAST_TREND);
export const ForecastStatusEnumSchema = z.enum(FORECAST_STATUS);
export const ForecastModelEnumSchema = z.enum(FORECAST_MODEL);
export const ForecastRunModelEnumSchema = z.enum(FORECAST_RUN_MODEL);
export const ForecastExportModeEnumSchema = z.enum(FORECAST_EXPORT_MODE, { error: "Mode export forecast tidak valid" });
export const ForecastMethodEnumSchema = z.enum(FORECAST_METHOD);
export const ForecastAutoMetricEnumSchema = z.enum(FORECAST_AUTO_METRIC);
export const ForecastModelDecisionReasonEnumSchema = z.enum(FORECAST_MODEL_DECISION_REASON);
export const ForecastRoleEnumSchema = z.enum(FORECAST_ROLE);
export const ForecastDiagnosticCodeEnumSchema = z.enum(FORECAST_DIAGNOSTIC_CODE);
export const ForecastDiagnosticSeverityEnumSchema = z.enum(FORECAST_DIAGNOSTIC_SEVERITY);
export const ForecastHistoryEntityEnumSchema = z.enum(FORECAST_HISTORY_ENTITY);
export const ForecastHistoryActionEnumSchema = z.enum(FORECAST_HISTORY_ACTION);
export const PurchaseOrderStatusEnumSchema = z.enum(PurchaseOrderStatus);
export const PurchaseApprovalDecisionEnumSchema = z.enum(PurchaseApprovalDecision);
export const PurchaseApprovalCorrectionScopeEnumSchema = z.enum(PurchaseApprovalCorrectionScope);
export const PurchaseApprovalCorrectionStatusEnumSchema = z.enum(PurchaseApprovalCorrectionStatus);
export const PurchaseApprovalCorrectionFieldEnumSchema = z.enum(PurchaseApprovalCorrectionField);
export const PurchaseApprovalCorrectionOutcomeEnumSchema = z.enum(PurchaseApprovalCorrectionOutcome);
export const PurchaseOrderSourceEnumSchema = z.enum(PurchaseOrderSource);
export const PurchaseOrderCategoryEnumSchema = z.enum(PurchaseOrderCategory);
export const PurchaseOrderChangeTypeEnumSchema = z.enum(PurchaseOrderChangeType);
export const PurchaseOrderSignedDocumentSourceEnumSchema = z.enum(PurchaseOrderSignedDocumentSource);
export const PurchaseOrderRevisionTypeEnumSchema = z.enum(PurchaseOrderRevisionType);
export const PurchaseOrderRevisionStatusEnumSchema = z.enum(PurchaseOrderRevisionStatus);
export const PurchaseOrderChargeTypeEnumSchema = z.enum(PurchaseOrderChargeType);
export const PurchaseChargeTreatmentEnumSchema = z.enum(PurchaseChargeTreatment);
export const PurchaseChargeBilledByEnumSchema = z.enum(PurchaseChargeBilledBy);
export const PurchaseOrderPaymentStatusEnumSchema = z.enum(PurchaseOrderPaymentStatus);
export const PurchaseOrderPaymentTermStatusEnumSchema = z.enum(PurchaseOrderPaymentTermStatus);
export const PurchaseOrderPaymentRecordStatusEnumSchema = z.enum(PURCHASE_ORDER_PAYMENT_RECORD_STATUS);
export const PurchaseOrderPaymentSourceEnumSchema = z.enum(PURCHASE_ORDER_PAYMENT_SOURCE);
export const PurchaseOrderPaymentRemainderChoiceEnumSchema = z.enum(PURCHASE_ORDER_PAYMENT_REMAINDER_CHOICE);
export const NotificationTypeEnumSchema = z.enum(NotificationType);
export const PurchaseOrderTermDocumentTypeEnumSchema = z.enum(PurchaseOrderTermDocumentType);
export type PurchaseOrderTermDocumentTypeDTO = z.infer<typeof PurchaseOrderTermDocumentTypeEnumSchema>;
export const PurchaseReceiptTypeEnumSchema = z.enum(PurchaseReceiptType);
export const PurchaseRejectFollowupStatusEnumSchema = z.enum(PurchaseRejectFollowupStatus, { error: "Status tindak lanjut REJECT tidak valid" });
export const PurchaseRejectFollowupOutcomeEnumSchema = z.enum(PurchaseRejectFollowupOutcome, { error: "Hasil tindak lanjut harus REPLACE atau CLOSE_SHORT" });
export const PurchaseReceiptQuantityCorrectionSourceKindEnumSchema = z.enum(PurchaseReceiptQuantityCorrectionSourceKind);
export const PurchaseTrackingProductionStageEnumSchema = z.enum(PurchaseTrackingProductionStage, { error: "Tahap produksi harus WAITING, IN_PRODUCTION, atau READY_TO_SHIP" });
export const StockConditionEnumSchema = z.enum(StockCondition);
export const RMStockConditionEnumSchema = z.enum(RMStockCondition, { error: "Kondisi RM harus GOOD, HOLD, atau REJECT" });
export const FGStockConditionEnumSchema = z.enum(FGStockCondition, { error: "Kondisi FG harus GOOD atau REJECT" });
export const ItemFGStockConditionEnumSchema = z.enum(ItemFGStockCondition, { error: "Kondisi harus Good, Reject, atau Return" });
export const ItemStockConditionMoveEnumSchema = z.enum(ItemStockConditionMove, { error: "Perpindahan kondisi tidak diizinkan" });
export const ItemStockOutletReturnStatusEnumSchema = z.enum(ItemStockOutletReturnStatus, { error: "Status retur outlet tidak valid" });
export const ItemStockDisposalStatusEnumSchema = z.enum(ItemStockDisposalStatus, { error: "Status pemusnahan tidak valid" });
export const ItemStockSalesImportStatusEnumSchema = z.enum(ItemStockSalesImportStatus, { error: "Status impor penjualan tidak valid" });
export const ItemStockSalesImportLineKindEnumSchema = z.enum(ItemStockSalesImportLineKind, { error: "Jenis baris impor penjualan tidak valid" });
export const ItemStockSalesImportStateEnumSchema = z.enum(ItemStockSalesImportState, { error: "Status proses impor penjualan tidak valid" });
export const WarehouseStockRoleEnumSchema = z.enum(WarehouseStockRole, { error: "Peran gudang tidak valid" });
export const StockTransferStatusEnumSchema = z.enum(StockTransferStatus, { error: "Status transfer stok tidak valid" });
export const StockDomainEnumSchema = z.enum(STOCK_DOMAIN, { error: "Domain stok tidak valid" });
export const StockTransferLocationKindEnumSchema = z.enum(StockTransferLocationKind, { error: "Jenis lokasi transfer harus WAREHOUSE atau OUTLET" });
export const StockTransferOutletDirectionEnumSchema = z.enum(StockTransferOutletDirection, { error: "Arah transfer outlet harus SHIPMENT atau RETURN" });
export const StockTransferReceiptStatusEnumSchema = z.enum(StockTransferReceiptStatus, { error: "Status pemeriksaan penerimaan tidak valid" });
export const StockTransferResolutionKindEnumSchema = z.enum(StockTransferResolutionKind, { error: "Jenis penyelesaian selisih harus RETURN atau LOSS" });
export const StockTransferResolutionStatusEnumSchema = z.enum(StockTransferResolutionStatus, { error: "Status penyelesaian selisih tidak valid" });
export const ConditionDocumentStatusEnumSchema = z.enum(ConditionDocumentStatus);
export const ConditionDocumentOperationEnumSchema = z.enum(ConditionDocumentOperation);
export const QCIncomingStatusEnumSchema = z.enum(QCIncomingStatus, { error: "Status Incoming QC tidak valid" });
export const QCIncomingCorrectionKindEnumSchema = z.enum(QCIncomingCorrectionKind, { error: "Jenis koreksi harus RECEIVE, COUNT, atau DECISION" });
export const QCIncomingCoverageRuleEnumSchema = z.enum(QCIncomingCoverageRule, { error: "Aturan coverage harus LEGACY, COUNT, atau DIRECT" });
export const QCIssueTypeEnumSchema = z.enum(QCIssueType, { error: "Jenis pengeluaran harus CONSUMPTION atau LOAN" });
export const QCIssuePurposeEnumSchema = z.enum(QCIssuePurpose, { error: "Tujuan pengeluaran harus SAMPLING, CUSTOMS, OTHER, atau PRODEV" });
export const QCIssueStatusEnumSchema = z.enum(QCIssueStatus, { error: "Status Goods Issue tidak valid" });
export const QCIssueCorrectionKindEnumSchema = z.enum(QCIssueCorrectionKind);
export const QCDestinationKindEnumSchema = z.enum(QCDestinationKind, { error: "Jenis tujuan tidak valid" });
export const StockOpnameStatusEnumSchema = z.enum(STOCK_OPNAME_STATUS, { error: "Status Stock Opname tidak valid" });
export const StockOpnameDecisionTypeEnumSchema = z.enum(STOCK_OPNAME_DECISION_TYPE, { error: "Keputusan Stock Opname harus APPROVE atau RETURN" });
export const QCApprovalStageEnumSchema =z.enum(QCApprovalStage, { error: "Tahap approval harus QC atau RM" });
export const QCApprovalDecisionEnumSchema = z.enum(QCApprovalDecision);
// The request contract allows four owners. `QCAttachmentOwnerType` above still lists HANDOVER because it mirrors the Prisma enum (check:parity).
export const QCAttachmentOwnerTypeEnumSchema = z.enum(["INCOMING", "ISSUE", "DECISION", "COUNT"], { error: "Pemilik lampiran harus INCOMING, ISSUE, DECISION, atau COUNT" });
export const QCAttachmentDocumentTypeEnumSchema = z.enum(QCAttachmentDocumentType, { error: "Jenis dokumen harus DELIVERY_NOTE, PACKING_LIST, OTHER, atau BERITA_ACARA" });
export const QCAuditEventTypeEnumSchema = z.enum(QCAuditEventType);
export const QCDecisionResultEnumSchema = z.enum(QCDecisionResult, { error: "Hasil pemeriksaan tidak valid" });
export const QCQualityCheckResultEnumSchema = z.enum(QCQualityCheckResult, { error: "Pilih cek ulang, hold, atau release" });
export const QCFullInspectionCheckEnumSchema = z.enum(QCFullInspectionCheck, { error: "Pilih cek kuantitas atau cek kualitas" });
export const QCCountOutcomeEnumSchema = z.enum(QCCountOutcome, { error: "Pilih cek ulang, hold, atau release" });
export const QCDecisionRecommendationEnumSchema = z.enum(QCDecisionRecommendation);
export const QCDefectSourceEnumSchema = z.enum(QCDefectSource, { error: "Sumber cacat harus SAMPLE atau SORTING" });
export const QCLotQualityStatusEnumSchema = z.enum(QCLotQualityStatus);
export const QCLotStockPlaceEnumSchema = z.enum(QCLotStockPlace);
export const QCHandoverStatusEnumSchema = z.enum(QCHandoverStatus);
export const QCSamplingStandardStatusEnumSchema = z.enum(QCSamplingStandardStatus, { error: "Status standar sampling harus DRAFT, PUBLISHED, atau ARCHIVED" });
export const QCInspectionLevelEnumSchema = z.enum(QCInspectionLevel, { error: "Level inspeksi harus S1, S2, S3, S4, I, II, atau III" });
export const QCFullInspectionReasonEnumSchema = z.enum(QCFullInspectionReason, { error: "Alasan inspeksi penuh tidak valid" });
export const QCSamplingStandardEventTypeEnumSchema = z.enum(QCSamplingStandardEventType);
export const RMWorkOrderStatusEnumSchema = z.enum(RMWorkOrderStatus);
export const RmPlanningGroupEnumSchema = z.enum(RmPlanningGroup);
export const RMWorkOrderChangeTypeEnumSchema = z.enum(RMWorkOrderChangeType);

export type StatusEnumDTO = z.infer<typeof StatusEnumSchema>;
export type FGStatusEnumDTO = z.infer<typeof FGStatusEnumSchema>;
export type RoleEnumDTO = z.infer<typeof RoleEnumSchema>;
export type GenderEnumDTO = z.infer<typeof GenderEnumSchema>;
export type SupplierSourceDTO = z.infer<typeof SupplierSourceEnumSchema>;
export type SupplierCurrencyDTO = z.infer<typeof SupplierCurrencyEnumSchema>;
export type WarehouseTypeDTO = z.infer<typeof WarehouseTypeEnumSchema>;
export type StockOpnameStatusDTO = z.infer<typeof StockOpnameStatusEnumSchema>;
export type StockOpnameDecisionTypeDTO = z.infer<typeof StockOpnameDecisionTypeEnumSchema>;
export type OutletTypeDTO = z.infer<typeof OutletTypeEnumSchema>;
export type IntegrationClientStatusDTO = z.infer<typeof IntegrationClientStatusEnumSchema>;
export type SsoLogoutStatusDTO = z.infer<typeof SsoLogoutStatusEnumSchema>;
export type IntegrationStockDocumentKindDTO = z.infer<typeof IntegrationStockDocumentKindEnumSchema>;
export type LogActivitiesDTO = z.infer<typeof LogActivitiesEnumSchema>;
export type ProdevProjectionStatusDTO = z.infer<typeof ProdevProjectionStatusEnumSchema>;
export type ForecastTrendDTO = z.infer<typeof ForecastTrendEnumSchema>;
export type ForecastStatusDTO = z.infer<typeof ForecastStatusEnumSchema>;
export type ForecastModelDTO = z.infer<typeof ForecastModelEnumSchema>;
export type ForecastRunModelDTO = z.infer<typeof ForecastRunModelEnumSchema>;
export type ForecastMethodDTO = z.infer<typeof ForecastMethodEnumSchema>;
export type ForecastAutoMetricDTO = z.infer<typeof ForecastAutoMetricEnumSchema>;
export type ForecastModelDecisionReasonDTO = z.infer<typeof ForecastModelDecisionReasonEnumSchema>;
export type ForecastRoleDTO = z.infer<typeof ForecastRoleEnumSchema>;
export type ForecastDiagnosticCodeDTO = z.infer<typeof ForecastDiagnosticCodeEnumSchema>;
export type ForecastDiagnosticSeverityDTO = z.infer<typeof ForecastDiagnosticSeverityEnumSchema>;
export type ForecastHistoryEntityDTO = z.infer<typeof ForecastHistoryEntityEnumSchema>;
export type ForecastHistoryActionDTO = z.infer<typeof ForecastHistoryActionEnumSchema>;
export type PurchaseOrderStatusDTO = z.infer<typeof PurchaseOrderStatusEnumSchema>;
export type PurchaseApprovalDecisionDTO = z.infer<typeof PurchaseApprovalDecisionEnumSchema>;
export type PurchaseApprovalCorrectionScopeDTO = z.infer<typeof PurchaseApprovalCorrectionScopeEnumSchema>;
export type PurchaseApprovalCorrectionStatusDTO = z.infer<typeof PurchaseApprovalCorrectionStatusEnumSchema>;
export type PurchaseApprovalCorrectionFieldDTO = z.infer<typeof PurchaseApprovalCorrectionFieldEnumSchema>;
export type PurchaseApprovalCorrectionOutcomeDTO = z.infer<typeof PurchaseApprovalCorrectionOutcomeEnumSchema>;
export type PurchaseOrderSourceDTO = z.infer<typeof PurchaseOrderSourceEnumSchema>;
export type PurchaseOrderCategoryDTO = z.infer<typeof PurchaseOrderCategoryEnumSchema>;
export type PurchaseOrderChangeTypeDTO = z.infer<typeof PurchaseOrderChangeTypeEnumSchema>;
export type PurchaseOrderSignedDocumentSourceDTO = z.infer<typeof PurchaseOrderSignedDocumentSourceEnumSchema>;
export type PurchaseOrderRevisionTypeDTO = z.infer<typeof PurchaseOrderRevisionTypeEnumSchema>;
export type PurchaseOrderRevisionStatusDTO = z.infer<typeof PurchaseOrderRevisionStatusEnumSchema>;
export type PurchaseOrderChargeTypeDTO = z.infer<typeof PurchaseOrderChargeTypeEnumSchema>;
export type PurchaseChargeTreatmentDTO = z.infer<typeof PurchaseChargeTreatmentEnumSchema>;
export type PurchaseChargeBilledByDTO = z.infer<typeof PurchaseChargeBilledByEnumSchema>;
export type PurchaseOrderPaymentStatusDTO = z.infer<typeof PurchaseOrderPaymentStatusEnumSchema>;
export type PurchaseOrderPaymentTermStatusDTO = z.infer<typeof PurchaseOrderPaymentTermStatusEnumSchema>;
export type PurchaseOrderPaymentRecordStatusDTO = z.infer<typeof PurchaseOrderPaymentRecordStatusEnumSchema>;
export type PurchaseOrderPaymentSourceDTO = z.infer<typeof PurchaseOrderPaymentSourceEnumSchema>;
export type PurchaseOrderPaymentRemainderChoiceDTO = z.infer<typeof PurchaseOrderPaymentRemainderChoiceEnumSchema>;
export type NotificationTypeDTO = z.infer<typeof NotificationTypeEnumSchema>;
export type PurchaseReceiptTypeDTO = z.infer<typeof PurchaseReceiptTypeEnumSchema>;
export type PurchaseRejectFollowupStatusDTO = z.infer<typeof PurchaseRejectFollowupStatusEnumSchema>;
export type PurchaseRejectFollowupOutcomeDTO = z.infer<typeof PurchaseRejectFollowupOutcomeEnumSchema>;
export type PurchaseReceiptQuantityCorrectionSourceKindDTO = z.infer<typeof PurchaseReceiptQuantityCorrectionSourceKindEnumSchema>;
export type PurchaseTrackingProductionStageDTO = z.infer<typeof PurchaseTrackingProductionStageEnumSchema>;
export type StockConditionDTO = z.infer<typeof StockConditionEnumSchema>;
export type RMStockConditionDTO = z.infer<typeof RMStockConditionEnumSchema>;
export type FGStockConditionDTO = z.infer<typeof FGStockConditionEnumSchema>;
export type ItemFGStockConditionDTO = z.infer<typeof ItemFGStockConditionEnumSchema>;
export type ItemStockConditionMoveDTO = z.infer<typeof ItemStockConditionMoveEnumSchema>;
export type ItemStockOutletReturnStatusDTO = z.infer<typeof ItemStockOutletReturnStatusEnumSchema>;
export type ItemStockDisposalStatusDTO = z.infer<typeof ItemStockDisposalStatusEnumSchema>;
export type ItemStockSalesImportStatusDTO = z.infer<typeof ItemStockSalesImportStatusEnumSchema>;
export type ItemStockSalesImportLineKindDTO = z.infer<typeof ItemStockSalesImportLineKindEnumSchema>;
export type ItemStockSalesImportStateDTO = z.infer<typeof ItemStockSalesImportStateEnumSchema>;
export type WarehouseStockRoleDTO = z.infer<typeof WarehouseStockRoleEnumSchema>;
export type StockTransferStatusDTO = z.infer<typeof StockTransferStatusEnumSchema>;
export type StockDomainDTO = z.infer<typeof StockDomainEnumSchema>;
export type StockTransferLocationKindDTO = z.infer<typeof StockTransferLocationKindEnumSchema>;
export type StockTransferOutletDirectionDTO = z.infer<typeof StockTransferOutletDirectionEnumSchema>;
export type StockTransferReceiptStatusDTO = z.infer<typeof StockTransferReceiptStatusEnumSchema>;
export type StockTransferResolutionKindDTO = z.infer<typeof StockTransferResolutionKindEnumSchema>;
export type StockTransferResolutionStatusDTO = z.infer<typeof StockTransferResolutionStatusEnumSchema>;
export type ConditionDocumentStatusDTO = z.infer<typeof ConditionDocumentStatusEnumSchema>;
export type ConditionDocumentOperationDTO = z.infer<typeof ConditionDocumentOperationEnumSchema>;
export type QCIncomingStatusDTO = z.infer<typeof QCIncomingStatusEnumSchema>;
export type QCIncomingCorrectionKindDTO = z.infer<typeof QCIncomingCorrectionKindEnumSchema>;
export type QCIncomingCoverageRuleDTO = z.infer<typeof QCIncomingCoverageRuleEnumSchema>;
export type QCIssueTypeDTO = z.infer<typeof QCIssueTypeEnumSchema>;
export type QCIssuePurposeDTO = z.infer<typeof QCIssuePurposeEnumSchema>;
export type QCIssueStatusDTO = z.infer<typeof QCIssueStatusEnumSchema>;
export type QCIssueCorrectionKindDTO = z.infer<typeof QCIssueCorrectionKindEnumSchema>;
export type QCDestinationKindDTO = z.infer<typeof QCDestinationKindEnumSchema>;
export type QCApprovalStageDTO = z.infer<typeof QCApprovalStageEnumSchema>;
export type QCApprovalDecisionDTO = z.infer<typeof QCApprovalDecisionEnumSchema>;
export type QCAttachmentOwnerTypeDTO = z.infer<typeof QCAttachmentOwnerTypeEnumSchema>;
export type QCAttachmentDocumentTypeDTO = z.infer<typeof QCAttachmentDocumentTypeEnumSchema>;
export type QCAuditEventTypeDTO = z.infer<typeof QCAuditEventTypeEnumSchema>;
export type QCDecisionResultDTO = z.infer<typeof QCDecisionResultEnumSchema>;
export type QCQualityCheckResultDTO = z.infer<typeof QCQualityCheckResultEnumSchema>;
export type QCFullInspectionCheckDTO = z.infer<typeof QCFullInspectionCheckEnumSchema>;
export type QCCountOutcomeDTO = z.infer<typeof QCCountOutcomeEnumSchema>;
export type QCDecisionRecommendationDTO = z.infer<typeof QCDecisionRecommendationEnumSchema>;
export type QCDefectSourceDTO = z.infer<typeof QCDefectSourceEnumSchema>;
export type QCLotQualityStatusDTO = z.infer<typeof QCLotQualityStatusEnumSchema>;
export type QCLotStockPlaceDTO = z.infer<typeof QCLotStockPlaceEnumSchema>;
export type QCHandoverStatusDTO = z.infer<typeof QCHandoverStatusEnumSchema>;
export type QCSamplingStandardStatusDTO = z.infer<typeof QCSamplingStandardStatusEnumSchema>;
export type QCInspectionLevelDTO = z.infer<typeof QCInspectionLevelEnumSchema>;
export type QCFullInspectionReasonDTO = z.infer<typeof QCFullInspectionReasonEnumSchema>;
export type QCSamplingStandardEventTypeDTO = z.infer<typeof QCSamplingStandardEventTypeEnumSchema>;

export const REPORT_SCOPE = ["ALL", "SELECTED"] as const;
export const RM_ANCHOR_ROLES = ["ANCHOR", "MEMBER"] as const;
// Prisma enum RMWorkOrderSource (forecast-discontinue D1).
export const RM_WORK_ORDER_SOURCE = ["GENERAL", "PRODEV", "DISCONTINUE"] as const;

// Prisma enums RecommendationSignOffScope and RecommendationSignOffEndReason (wo-signature).
export const RECOMMENDATION_SIGN_OFF_SCOPE = ["RM_GROUP", "PRODEV", "DISCONTINUE"] as const;
// recommendation-approval adds REJECTED, REVISED, and EMPTY_ENDED (data.md → Enums). purchase-estimate adds LEGACY_MOVED (BR11).
export const RECOMMENDATION_SIGN_OFF_END_REASON = ["REVOKED", "REPLACED_STALE", "REJECTED", "REVISED", "EMPTY_ENDED", "LEGACY_MOVED"] as const;
// Prisma enum RecommendationSignOffRole (wo-signature workflow change, BR21).
export const RECOMMENDATION_SIGN_OFF_ROLE = ["MAKER", "APPROVER"] as const;
// Prisma enum RMWorkOrderPriority (recommendation-approval BR2).
export const RM_WORK_ORDER_PRIORITY = ["PRIORITY", "NON_PRIORITY"] as const;
// Prisma enum RecommendationUnitEventType (recommendation-approval BR22, A25).
export const RECOMMENDATION_UNIT_EVENT_TYPE = ["DRAFT_PO_CREATED", "PO_ALLOCATED", "DRAFT_PO_DELETED", "WO_MOVED_OUT", "WO_MOVED_IN", "DRAFT_PO_SUPPLIER_CHANGED", "DRAFT_PO_MERGED", "DRAFT_PO_SPLIT", "DRAFT_PO_WO_RETURNED", "DRAFT_PO_ADJUSTED", "LEGACY_MOVED"] as const;
