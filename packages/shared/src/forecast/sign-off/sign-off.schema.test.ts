import { describe, test, expect } from "bun:test";
import { RECOMMENDATION_SIGN_OFF_END_REASON, RECOMMENDATION_SIGN_OFF_SCOPE } from "../../enums.ts";
import {
  QueryApproversSchema,
  QueryDiscontinueSignOffSchema,
  QueryRmSignOffSchema,
  QueryProdevSignOffSchema,
  RequestDiscontinueRevokeSchema,
  RequestDiscontinueSignOffSchema,
  RequestProdevRevokeSchema,
  RequestProdevSignOffSchema,
  RequestRmRevokeSchema,
  RequestRmSignOffSchema,
  ResponseApproversSchema,
  ResponseSignOffSchema,
  SIGN_OFF_ERROR_CODE,
  SIGN_OFF_STATUS,
  SignOffApproverSchema,
} from "./sign-off.schema.ts";

const fingerprint = "a".repeat(64);
const approver = { email: "a@example.com", name: "Approver", signature_url: null, approved_at: "2026-11-20T10:00:00.000Z" };

describe("sign-off enums", () => {
  test("scope and end reason values", () => {
    expect([...RECOMMENDATION_SIGN_OFF_SCOPE]).toEqual(["RM_GROUP", "PRODEV", "DISCONTINUE"]);
    expect([...RECOMMENDATION_SIGN_OFF_END_REASON]).toEqual(["REVOKED", "REPLACED_STALE"]);
    expect([...SIGN_OFF_STATUS]).toEqual(["VALID", "STALE", "UNSIGNED"]);
  });
  test("error codes", () => {
    expect(SIGN_OFF_ERROR_CODE).toEqual({
      SIGN_OFF_EXISTS: "SIGN_OFF_EXISTS",
      SIGN_OFF_STALE: "SIGN_OFF_STALE",
      SIGN_OFF_NO_WORK_ORDER: "SIGN_OFF_NO_WORK_ORDER",
    });
  });
});

describe("sign request schemas", () => {
  test("RM sign accepts group, month, year, and a 64 hex fingerprint", () => {
    expect(RequestRmSignOffSchema.safeParse({ group: "FFO", month: 11, year: 2026, fingerprint }).success).toBe(true);
  });
  test("rejects a bad fingerprint", () => {
    for (const bad of ["A".repeat(64), "a".repeat(63), "a".repeat(65), "g".repeat(64), ""]) {
      expect(RequestRmSignOffSchema.safeParse({ group: "FFO", month: 11, year: 2026, fingerprint: bad }).success).toBe(false);
      expect(RequestDiscontinueSignOffSchema.safeParse({ month: 11, year: 2026, fingerprint: bad }).success).toBe(false);
      expect(RequestProdevSignOffSchema.safeParse({ month: 11, year: 2026, fingerprint: bad }).success).toBe(false);
    }
  });
  test("rejects an unknown field (strict)", () => {
    expect(RequestRmSignOffSchema.safeParse({ group: "FFO", month: 11, year: 2026, fingerprint, extra: 1 }).success).toBe(false);
    expect(RequestDiscontinueSignOffSchema.safeParse({ month: 11, year: 2026, fingerprint, extra: 1 }).success).toBe(false);
    expect(RequestProdevSignOffSchema.safeParse({ month: 11, year: 2026, fingerprint, extra: 1 }).success).toBe(false);
  });
  test("rejects month and year outside the range and an unknown group", () => {
    expect(RequestDiscontinueSignOffSchema.safeParse({ month: 0, year: 2026, fingerprint }).success).toBe(false);
    expect(RequestDiscontinueSignOffSchema.safeParse({ month: 13, year: 2026, fingerprint }).success).toBe(false);
    expect(RequestDiscontinueSignOffSchema.safeParse({ month: 1, year: 1999, fingerprint }).success).toBe(false);
    expect(RequestDiscontinueSignOffSchema.safeParse({ month: 1, year: 2101, fingerprint }).success).toBe(false);
    expect(RequestRmSignOffSchema.safeParse({ group: "NOPE", month: 1, year: 2026, fingerprint }).success).toBe(false);
  });
  test("rejects string numbers in JSON bodies", () => {
    expect(RequestDiscontinueSignOffSchema.safeParse({ month: "11", year: 2026, fingerprint }).success).toBe(false);
  });
  test("rejects a missing field", () => {
    expect(RequestRmSignOffSchema.safeParse({ month: 11, year: 2026, fingerprint }).success).toBe(false);
    expect(RequestProdevSignOffSchema.safeParse({ month: 11, year: 2026 }).success).toBe(false);
  });
});

describe("revoke request schemas", () => {
  test("accept the unit without a fingerprint", () => {
    expect(RequestRmRevokeSchema.safeParse({ group: "TESTER", month: 11, year: 2026 }).success).toBe(true);
    expect(RequestDiscontinueRevokeSchema.safeParse({ month: 11, year: 2026 }).success).toBe(true);
    expect(RequestProdevRevokeSchema.safeParse({ month: 11, year: 2026 }).success).toBe(true);
  });
  test("reject a fingerprint (strict)", () => {
    expect(RequestRmRevokeSchema.safeParse({ group: "FFO", month: 11, year: 2026, fingerprint }).success).toBe(false);
    expect(RequestDiscontinueRevokeSchema.safeParse({ month: 11, year: 2026, fingerprint }).success).toBe(false);
    expect(RequestProdevRevokeSchema.safeParse({ month: 11, year: 2026, fingerprint }).success).toBe(false);
  });
});

describe("query schemas", () => {
  test("convert query strings to numbers", () => {
    expect(QueryRmSignOffSchema.parse({ group: "FP_LOCAL", month: "11", year: "2026" })).toEqual({ group: "FP_LOCAL", month: 11, year: 2026 });
    expect(QueryDiscontinueSignOffSchema.parse({ month: "1", year: "2000" })).toEqual({ month: 1, year: 2000 });
    expect(QueryProdevSignOffSchema.parse({ month: "12", year: "2100" })).toEqual({ month: 12, year: 2100 });
    expect(QueryApproversSchema.parse({ month: "11", year: "2026" })).toEqual({ month: 11, year: 2026 });
  });
  test("reject out-of-range and missing values", () => {
    expect(QueryDiscontinueSignOffSchema.safeParse({ month: "13", year: "2026" }).success).toBe(false);
    expect(QueryDiscontinueSignOffSchema.safeParse({ month: "11", year: "1999" }).success).toBe(false);
    expect(QueryDiscontinueSignOffSchema.safeParse({ month: "abc", year: "2026" }).success).toBe(false);
    expect(QueryRmSignOffSchema.safeParse({ month: "11", year: "2026" }).success).toBe(false);
    expect(QueryApproversSchema.safeParse({ month: "11" }).success).toBe(false);
  });
});

describe("response schemas", () => {
  test("view: UNSIGNED has null signer fields", () => {
    const parsed = ResponseSignOffSchema.parse({
      status: "UNSIGNED", fingerprint, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [],
    });
    expect(parsed.status).toBe("UNSIGNED");
    expect(parsed.signed_at).toBeNull();
  });
  test("view: VALID carries the signer, an image URL, and a Date", () => {
    const parsed = ResponseSignOffSchema.parse({
      status: "VALID", fingerprint, signer_name: "Signer", signer_email: "s@example.com",
      signature_url: "https://files.example.com/sig.png", signed_at: "2026-11-20T10:00:00.000Z", approvers: [approver],
    });
    expect(parsed.signed_at).toBeInstanceOf(Date);
    expect(parsed.approvers).toHaveLength(1);
  });
  test("view: rejects an unknown status and a bad fingerprint", () => {
    const base = { fingerprint, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [] };
    expect(ResponseSignOffSchema.safeParse({ ...base, status: "DONE" }).success).toBe(false);
    expect(ResponseSignOffSchema.safeParse({ ...base, status: "UNSIGNED", fingerprint: "x" }).success).toBe(false);
  });
  test("approver: signature_url is nullable and approved_at is a Date", () => {
    const parsed = SignOffApproverSchema.parse(approver);
    expect(parsed.signature_url).toBeNull();
    expect(parsed.approved_at).toBeInstanceOf(Date);
    expect(SignOffApproverSchema.safeParse({ ...approver, email: undefined }).success).toBe(false);
  });
  test("approvers response wraps the list and the main group sign-off (BR20)", () => {
    const signOff = { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null };
    expect(ResponseApproversSchema.parse({ approvers: [approver], sign_off: signOff }).approvers).toHaveLength(1);
    expect(ResponseApproversSchema.safeParse({}).success).toBe(false);
  });
  test("approvers response: sign_off is required and has no fingerprint, email, or approvers", () => {
    expect(ResponseApproversSchema.safeParse({ approvers: [approver] }).success).toBe(false);
    const valid = {
      status: "VALID" as const, signer_name: "Signer", signature_url: "https://files.example.com/sig.png", signed_at: "2026-11-20T10:00:00.000Z",
    };
    const parsed = ResponseApproversSchema.parse({
      approvers: [], sign_off: { ...valid, fingerprint, signer_email: "s@example.com", approvers: [approver] },
    });
    expect(parsed.sign_off).toEqual({ ...valid, signed_at: new Date(valid.signed_at) });
    expect(ResponseApproversSchema.safeParse({ approvers: [], sign_off: { ...valid, status: "DONE" } }).success).toBe(false);
  });
});
