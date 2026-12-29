import { describe, test, expect } from "bun:test";
import {
  RECOMMENDATION_SIGN_OFF_END_REASON,
  RECOMMENDATION_SIGN_OFF_ROLE,
  RECOMMENDATION_SIGN_OFF_SCOPE,
} from "../../enums.ts";
import {
  QueryApproversSchema,
  QueryDiscontinueSignOffSchema,
  QueryRmSignOffSchema,
  QueryProdevSignOffSchema,
  RECOMMENDATION_ERROR_CODE,
  RECOMMENDATION_STAGE,
  RecommendationStageSchema,
  RequestDiscontinueRevokeSchema,
  RequestDiscontinueSignOffSchema,
  RequestProdevRevokeSchema,
  RequestProdevSignOffSchema,
  RequestRmRevokeSchema,
  RequestRmSignOffSchema,
  ApproverSignOffSchema,
  ResponseApproversSchema,
  ResponseSignOffSchema,
  SIGN_OFF_ERROR_CODE,
  SIGN_OFF_STATUS,
  SignOffApproverSchema,
} from "./sign-off.schema.ts";

const fingerprint = "a".repeat(64);
const workflow = { stage: "DRAFT", approver_sign_off: null, all_approved: false } as const;
const approverSignOff = { signer_name: "Approver", signature_url: null, signed_at: "2026-11-21T10:00:00.000Z" };
const approver = { email: "a@example.com", name: "Approver", signature_url: null, approved_at: "2026-11-20T10:00:00.000Z" };

describe("sign-off enums", () => {
  test("scope and end reason values", () => {
    expect([...RECOMMENDATION_SIGN_OFF_SCOPE]).toEqual(["RM_GROUP", "PRODEV", "DISCONTINUE"]);
    // Recommendation approval (data.md → Enums): REJECTED, REVISED, EMPTY_ENDED.
    expect([...RECOMMENDATION_SIGN_OFF_END_REASON]).toEqual(["REVOKED", "REPLACED_STALE", "REJECTED", "REVISED", "EMPTY_ENDED", "LEGACY_MOVED"]);
    expect([...SIGN_OFF_STATUS]).toEqual(["VALID", "STALE", "UNSIGNED"]);
  });
  test("role and stage values (BR21)", () => {
    expect([...RECOMMENDATION_SIGN_OFF_ROLE]).toEqual(["MAKER", "APPROVER"]);
    expect([...RECOMMENDATION_STAGE]).toEqual(["DRAFT", "DIAJUKAN", "DIRILIS"]);
    expect(RecommendationStageSchema.safeParse("DONE").success).toBe(false);
  });
  test("workflow error codes (api.md → New error codes)", () => {
    expect(RECOMMENDATION_ERROR_CODE).toEqual({
      RECOMMENDATION_LOCKED: "RECOMMENDATION_LOCKED",
      RECOMMENDATION_RELEASED: "RECOMMENDATION_RELEASED",
      APPROVER_SIGN_OFF_EXISTS: "APPROVER_SIGN_OFF_EXISTS",
      RECOMMENDATION_HAS_PO: "RECOMMENDATION_HAS_PO",
      RECOMMENDATION_NOT_SUBMITTED: "RECOMMENDATION_NOT_SUBMITTED",
      RECOMMENDATION_NOT_ALL_APPROVED: "RECOMMENDATION_NOT_ALL_APPROVED",
      RECOMMENDATION_NOT_RELEASED: "RECOMMENDATION_NOT_RELEASED",
    });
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
      ...workflow, status: "UNSIGNED", fingerprint, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [],
    });
    expect(parsed.status).toBe("UNSIGNED");
    expect(parsed.signed_at).toBeNull();
  });
  test("view: VALID carries the signer, an image URL, and a Date", () => {
    const parsed = ResponseSignOffSchema.parse({
      ...workflow, status: "VALID", fingerprint, signer_name: "Signer", signer_email: "s@example.com",
      signature_url: "https://files.example.com/sig.png", signed_at: "2026-11-20T10:00:00.000Z", approvers: [approver],
    });
    expect(parsed.signed_at).toBeInstanceOf(Date);
    expect(parsed.approvers).toHaveLength(1);
  });
  test("view: rejects an unknown status and a bad fingerprint", () => {
    const base = { ...workflow, fingerprint, signer_name: null, signer_email: null, signature_url: null, signed_at: null, approvers: [] };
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
    expect(ResponseApproversSchema.parse({ approvers: [approver], sign_off: signOff, approver_sign_off: null, units: [] }).approvers).toHaveLength(1);
    expect(ResponseApproversSchema.safeParse({}).success).toBe(false);
  });
  test("approvers response: sign_off is required and has no fingerprint, email, or approvers", () => {
    expect(ResponseApproversSchema.safeParse({ approvers: [approver] }).success).toBe(false);
    const valid = {
      status: "VALID" as const, signer_name: "Signer", signature_url: "https://files.example.com/sig.png", signed_at: "2026-11-20T10:00:00.000Z",
    };
    const parsed = ResponseApproversSchema.parse({
      approvers: [], approver_sign_off: null, units: [],
      sign_off: { ...valid, fingerprint, signer_email: "s@example.com", approvers: [approver] },
    });
    expect(parsed.sign_off).toEqual({ ...valid, signed_at: new Date(valid.signed_at) });
    expect(ResponseApproversSchema.safeParse({ approvers: [], approver_sign_off: null, units: [], sign_off: { ...valid, status: "DONE" } }).success).toBe(false);
  });
  test("approvers response: sign_off strips all six omitted keys and keeps the four maker fields (BR20)", () => {
    const valid = {
      status: "VALID" as const, signer_name: "Signer", signature_url: "https://files.example.com/sig.png", signed_at: "2026-11-20T10:00:00.000Z",
    };
    const omitted = {
      approvers: [approver], fingerprint, signer_email: "s@example.com", stage: "DIRILIS",
      approver_sign_off: { signer_name: "A", signature_url: null, signed_at: "2026-11-21T10:00:00.000Z" }, all_approved: true,
    };
    const parsed = ResponseApproversSchema.parse({ approvers: [], approver_sign_off: null, units: [], sign_off: { ...valid, ...omitted } });
    expect(Object.keys(parsed.sign_off).sort()).toEqual(["signature_url", "signed_at", "signer_name", "status"]);
    for (const key of Object.keys(valid)) {
      expect(ResponseApproversSchema.safeParse({ approvers: [], approver_sign_off: null, units: [], sign_off: { ...valid, [key]: undefined } }).success).toBe(false);
    }
  });
});

describe("approver requests reuse the maker request schemas (same shape, BR26)", () => {
  test("approver sign takes the unit and the maker fingerprint the approver saw", () => {
    expect(RequestRmSignOffSchema.safeParse({ group: "TESTER", month: 12, year: 2026, fingerprint }).success).toBe(true);
    expect(RequestDiscontinueSignOffSchema.safeParse({ month: 12, year: 2026, fingerprint }).success).toBe(true);
    expect(RequestProdevSignOffSchema.safeParse({ month: 12, year: 2026, fingerprint }).success).toBe(true);
  });
  test("approver revoke carries no fingerprint (strict)", () => {
    expect(RequestRmRevokeSchema.safeParse({ group: "FFO", month: 12, year: 2026, fingerprint }).success).toBe(false);
    expect(RequestDiscontinueRevokeSchema.safeParse({ month: 12, year: 2026, fingerprint }).success).toBe(false);
    expect(RequestProdevRevokeSchema.safeParse({ month: 12, year: 2026, fingerprint }).success).toBe(false);
  });
});

describe("workflow response fields (BR21, BR24, BR26)", () => {
  const view = { status: "VALID", fingerprint, signer_name: "Signer", signer_email: "s@example.com", signature_url: null, signed_at: "2026-11-20T10:00:00.000Z", approvers: [] } as const;

  test("view: stage, approver_sign_off, and all_approved are required", () => {
    expect(ResponseSignOffSchema.safeParse(view).success).toBe(false);
    for (const key of ["stage", "approver_sign_off", "all_approved"] as const) {
      const { [key]: _removed, ...rest } = { ...view, ...workflow };
      expect(ResponseSignOffSchema.safeParse(rest).success).toBe(false);
    }
  });
  test("view: DIRILIS carries the approver sign-off with a Date", () => {
    const parsed = ResponseSignOffSchema.parse({ ...view, stage: "DIRILIS", approver_sign_off: approverSignOff, all_approved: true });
    expect(parsed.stage).toBe("DIRILIS");
    expect(parsed.approver_sign_off?.signed_at).toBeInstanceOf(Date);
    expect(parsed.all_approved).toBe(true);
  });
  test("view: rejects an unknown stage and a non-boolean all_approved", () => {
    expect(ResponseSignOffSchema.safeParse({ ...view, ...workflow, stage: "DONE" }).success).toBe(false);
    expect(ResponseSignOffSchema.safeParse({ ...view, ...workflow, all_approved: "yes" }).success).toBe(false);
  });
  test("approver sign-off: name and time are required, the image URL is nullable", () => {
    expect(ApproverSignOffSchema.parse(approverSignOff).signature_url).toBeNull();
    expect(ApproverSignOffSchema.safeParse({ ...approverSignOff, signer_name: undefined }).success).toBe(false);
    expect(ApproverSignOffSchema.safeParse({ ...approverSignOff, signed_at: undefined }).success).toBe(false);
  });
  test("the main group summary stays the maker sign-off: no stage, approver sign-off, or all_approved", () => {
    const parsed = ResponseApproversSchema.parse({
      approvers: [], approver_sign_off: null, units: [],
      sign_off: { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null, ...workflow },
    });
    expect(Object.keys(parsed.sign_off).sort()).toEqual(["signature_url", "signed_at", "signer_name", "status"]);
  });
});

describe("approvers response units[] (BR24)", () => {
  const signOff = { status: "UNSIGNED", signer_name: null, signature_url: null, signed_at: null };
  const draft = { kind: "RM_GROUP", key: "FFO", label: "FFO", stage: "DRAFT", wo_count: 3 } as const;
  const submitted = { ...draft, stage: "DIAJUKAN", approved_count: 2, all_approved: false, can_sign: false, can_revoke: false };
  const response = (units: unknown[], approver_sign_off: unknown = null) => ({ approvers: [], sign_off: signOff, approver_sign_off, units });

  test("approver_sign_off and units are required", () => {
    expect(ResponseApproversSchema.safeParse({ approvers: [], sign_off: signOff }).success).toBe(false);
    expect(ResponseApproversSchema.safeParse({ approvers: [], sign_off: signOff, units: [] }).success).toBe(false);
    expect(ResponseApproversSchema.safeParse({ approvers: [], sign_off: signOff, approver_sign_off: null }).success).toBe(false);
  });
  test("accepts a DRAFT unit with label, stage, and wo_count only", () => {
    expect(ResponseApproversSchema.parse(response([draft])).units[0]).toEqual(draft);
  });
  test("rejects a DRAFT unit that carries approved_count, all_approved, can_sign, or can_revoke", () => {
    for (const extra of [{ approved_count: 0 }, { all_approved: false }, { can_sign: false }, { can_revoke: false }]) {
      expect(ResponseApproversSchema.safeParse(response([{ ...draft, ...extra }])).success).toBe(false);
    }
  });
  test("accepts DIAJUKAN and DIRILIS units with the four fields", () => {
    const parsed = ResponseApproversSchema.parse(response([
      submitted,
      { ...submitted, kind: "PRODEV", key: "projection-1", label: "Aurora", stage: "DIRILIS", approved_count: 3, all_approved: true, can_revoke: true },
      { ...submitted, kind: "DISCONTINUE", key: "DISCONTINUE", label: "Discontinue" },
    ], approverSignOff));
    expect(parsed.units.map((unit) => unit.stage)).toEqual(["DIAJUKAN", "DIRILIS", "DIAJUKAN"]);
    expect(parsed.approver_sign_off?.signed_at).toBeInstanceOf(Date);
  });
  test("rejects a DIAJUKAN or DIRILIS unit without one of the four fields", () => {
    for (const key of ["approved_count", "all_approved", "can_sign", "can_revoke"] as const) {
      const { [key]: _removed, ...rest } = submitted;
      expect(ResponseApproversSchema.safeParse(response([rest])).success).toBe(false);
      expect(ResponseApproversSchema.safeParse(response([{ ...rest, stage: "DIRILIS" }])).success).toBe(false);
    }
  });
  test("the key is the natural key per kind: group code, Projection id, or DISCONTINUE", () => {
    for (const group of ["FFO", "FP_LOCAL", "FP_IMPORT", "TESTER"]) {
      expect(ResponseApproversSchema.safeParse(response([{ ...draft, key: group }])).success).toBe(true);
    }
    expect(ResponseApproversSchema.safeParse(response([{ ...submitted, kind: "PRODEV", key: "projection-1" }])).success).toBe(true);
    expect(ResponseApproversSchema.safeParse(response([{ ...draft, kind: "DISCONTINUE", key: "DISCONTINUE" }])).success).toBe(true);
  });
  test("rejects the internal map key and a key of the wrong shape for the kind", () => {
    for (const bad of ["RM_GROUP:FP_LOCAL:2026-12", "NOPE", ""]) {
      expect(ResponseApproversSchema.safeParse(response([{ ...draft, key: bad }])).success).toBe(false);
    }
    expect(ResponseApproversSchema.safeParse(response([{ ...submitted, kind: "PRODEV", key: "" }])).success).toBe(false);
    expect(ResponseApproversSchema.safeParse(response([{ ...draft, kind: "DISCONTINUE", key: "DISCONTINUE:2026-12" }])).success).toBe(false);
    expect(ResponseApproversSchema.safeParse(response([{ ...draft, kind: "DISCONTINUE", key: "FFO" }])).success).toBe(false);
  });
  test("rejects an unknown kind, an unknown stage, and a negative count", () => {
    expect(ResponseApproversSchema.safeParse(response([{ ...draft, kind: "OTHER" }])).success).toBe(false);
    expect(ResponseApproversSchema.safeParse(response([{ ...draft, stage: "DONE" }])).success).toBe(false);
    expect(ResponseApproversSchema.safeParse(response([{ ...draft, wo_count: -1 }])).success).toBe(false);
    expect(ResponseApproversSchema.safeParse(response([{ ...submitted, approved_count: -1 }])).success).toBe(false);
  });
});
