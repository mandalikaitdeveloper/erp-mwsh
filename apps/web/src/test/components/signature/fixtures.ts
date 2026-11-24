import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";

export const FINGERPRINT = "f".repeat(64);

export const approverCD = [
    { email: "c@x.id", name: "Nama C", signature_url: "https://files.example.com/c.png", approved_at: new Date("2026-11-22T03:00:00.000Z") },
    { email: "d@x.id", name: "Nama D", signature_url: null, approved_at: new Date("2026-11-21T03:00:00.000Z") },
];

export const validView: ResponseSignOffDTO = {
    status: "VALID",
    fingerprint: FINGERPRINT,
    signer_name: "Nama A",
    signer_email: "a@x.id",
    signature_url: "https://files.example.com/a.png",
    signed_at: new Date("2026-11-23T03:15:00.000Z"),
    approvers: approverCD,
    ...WORKFLOW_FIELDS,
    stage: "DIAJUKAN",
};

export const unsignedView: ResponseSignOffDTO = {
    status: "UNSIGNED",
    fingerprint: FINGERPRINT,
    signer_name: null,
    signer_email: null,
    signature_url: null,
    signed_at: null,
    approvers: [],
    ...WORKFLOW_FIELDS,
};

export const staleView: ResponseSignOffDTO = { ...unsignedView, status: "STALE" };

// The approver sign-off "Diketahui" of the unit (BR26). The per-WO approvals in `approvers` are audit data only.
export const approverSignOff = { signer_name: "Nama E", signature_url: "https://files.example.com/e.png", signed_at: new Date("2026-11-25T03:00:00.000Z") };

export const submittedAllApprovedView: ResponseSignOffDTO = { ...validView, all_approved: true };
export const releasedView: ResponseSignOffDTO = { ...validView, stage: "DIRILIS", all_approved: true, approver_sign_off: approverSignOff };
