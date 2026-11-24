// The workflow fields every sign-off view carries after the contract lock (api.md → Workflow change).
// A fixture spreads these to stay a valid ResponseSignOffDTO; a test overrides what it checks.
export const WORKFLOW_FIELDS = { stage: "DRAFT" as const, approver_sign_off: null, all_approved: false };

// The same fields as the wire carries them (no Date to parse).
export const WIRE_WORKFLOW_FIELDS = { stage: "DRAFT", approver_sign_off: null, all_approved: false };
