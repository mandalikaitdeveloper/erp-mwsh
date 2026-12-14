// Existing hooks that call `useMutation` (directly or through a local `use*Mutation` wrapper) and are not named
// `useForm*` or `useAction*` (F002, FD10).
// Entry format: "<path under apps/web>#<hook name>". A stale entry fails the check: delete it when the
// hook is renamed or removed. Never add a new entry; name a new hook `useForm*` or `useAction*`.
// The first 12 entries are the QC hooks that wrap `useQCMutation` (9 handover hooks left with the handover, 2026-12-14). The rest are the direct `useMutation` hooks
// (T8; the plan expected nine, the checker finds 24). Renaming is a non-goal of the stock refactor.
export const F002_BASELINE: ReadonlySet<string> = new Set([
    "src/features/qc/attachment/use.attachment.ts#useAttachmentUpload",
    "src/features/qc/attachment/use.attachment.ts#useAttachmentDelete",
    "src/features/qc/incoming/use.incoming.ts#useIncomingEdit",
    "src/features/qc/incoming/use.incoming.ts#useIncomingCount",
    "src/features/qc/incoming/use.incoming.ts#useIncomingCorrect",
    "src/features/qc/incoming/use.incoming.ts#useIncomingCancel",
    "src/features/qc/issue/use.issue.ts#useIssueCreate",
    "src/features/qc/issue/use.issue.ts#useIssueReturn",
    "src/features/qc/issue/use.issue.ts#useIssueSettle",
    "src/features/qc/issue/use.issue.ts#useIssueReverse",
    "src/features/qc/issue/use.issue.ts#useIssueReverseReturn",
    "src/features/qc/issue/use.issue.ts#useIssueReverseSettlement",
    // Direct useMutation hooks:
    "src/features/inventory/fg/import/use.import.ts#useFGImportActions",
    "src/features/inventory/fg/sheet/use.sheet.ts#useFGResyncAll",
    "src/features/inventory/fg/sheet/use.sheet.ts#useFGSheetSync",
    "src/features/inventory/rm/import/use.import.ts#useRMImportActions",
    "src/features/inventory/rm/sheet/use.sheet.ts#useRMResyncAll",
    "src/features/inventory/rm/sheet/use.sheet.ts#useRMSheetSync",
    "src/features/outlet/upload/use.upload.ts#useOutletUploadState",
    "src/features/outlet/use.outlet.ts#useOutletActions",
    "src/features/outlet/use.outlet.ts#useOutletForm",
    "src/features/purchase/po/candidates/use.candidates.ts#useBulkApproveReviewAction",
    "src/features/purchase/po/candidates/use.candidates.ts#useDraftBulkApprove",
    "src/features/qc/attachment/use.attachment.ts#useAttachmentDownload",
    "src/features/suppliers/fragrance/import/use.import.ts#useFragranceImportActions",
    "src/features/suppliers/fragrance/sheet/use.sheet.ts#useFragranceResyncAll",
    "src/features/suppliers/fragrance/sheet/use.sheet.ts#useFragranceSheetSync",
    "src/features/suppliers/fragrance/use.fragrance.ts#useFragranceActions",
    "src/features/suppliers/fragrance/use.fragrance.ts#useFragranceForm",
    "src/features/suppliers/import/use.import.ts#useSupplierImportActions",
    "src/features/suppliers/sheet/use.sheet.ts#useSupplierResyncAll",
    "src/features/suppliers/sheet/use.sheet.ts#useSupplierSheetSync",
    "src/features/suppliers/use.supplier.ts#useSupplierActions",
    "src/features/suppliers/use.supplier.ts#useSupplierForm",
    "src/features/warehouse/use.warehouse.ts#useWarehouseActions",
    "src/features/warehouse/use.warehouse.ts#useWarehouseForm",
]);
