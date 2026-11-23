import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";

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
};

export const unsignedView: ResponseSignOffDTO = {
    status: "UNSIGNED",
    fingerprint: FINGERPRINT,
    signer_name: null,
    signer_email: null,
    signature_url: null,
    signed_at: null,
    approvers: [],
};

export const staleView: ResponseSignOffDTO = { ...unsignedView, status: "STALE" };
