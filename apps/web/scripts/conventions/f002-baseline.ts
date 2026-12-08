// Existing hooks that wrap a local `use*Mutation` and are not named `useForm*` or `useAction*` (F002, FD10).
// Entry format: "<path under apps/web>#<hook name>". A stale entry fails the check: delete it when the
// hook is renamed or removed. Never add a new entry; name a new hook `useForm*` or `useAction*`.
// The 22 QC hooks wrap `useQCMutation`. Renaming them is a later slice (docs/plans/2026-12-08-sop-gate-gaps.md).
export const F002_BASELINE: ReadonlySet<string> = new Set([
    "src/features/qc/attachment/use.attachment.ts#useAttachmentUpload",
    "src/features/qc/attachment/use.attachment.ts#useAttachmentDelete",
    "src/features/qc/handover/use.handover.ts#useHandoverCreate",
    "src/features/qc/handover/use.handover.ts#useHandoverEdit",
    "src/features/qc/handover/use.handover.ts#useHandoverSubmit",
    "src/features/qc/handover/use.handover.ts#useHandoverApproveQC",
    "src/features/qc/handover/use.handover.ts#useHandoverApproveRM",
    "src/features/qc/handover/use.handover.ts#useHandoverReject",
    "src/features/qc/handover/use.handover.ts#useHandoverReceive",
    "src/features/qc/handover/use.handover.ts#useHandoverCancel",
    "src/features/qc/handover/use.handover.ts#useHandoverReverse",
    "src/features/qc/incoming/use.incoming.ts#useIncomingEdit",
    "src/features/qc/incoming/use.incoming.ts#useIncomingReceive",
    "src/features/qc/incoming/use.incoming.ts#useIncomingCount",
    "src/features/qc/incoming/use.incoming.ts#useIncomingCorrect",
    "src/features/qc/incoming/use.incoming.ts#useIncomingCancel",
    "src/features/qc/issue/use.issue.ts#useIssueCreate",
    "src/features/qc/issue/use.issue.ts#useIssueReturn",
    "src/features/qc/issue/use.issue.ts#useIssueSettle",
    "src/features/qc/issue/use.issue.ts#useIssueReverse",
    "src/features/qc/issue/use.issue.ts#useIssueReverseReturn",
    "src/features/qc/issue/use.issue.ts#useIssueReverseSettlement",
]);
