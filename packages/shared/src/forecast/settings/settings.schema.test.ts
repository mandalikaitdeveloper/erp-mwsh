import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
  FORECAST_AUTO_SWITCH_MARGIN_DEFAULT,
  FORECAST_GROUP_MEMBERS_MAX,
  ForecastConfigSnapshotSchema,
  ForecastMethodEnumSchema,
  ForecastRoleEnumSchema,
  QueryForecastHistorySchema,
  QueryForecastPercentageSchema,
  QueryForecastItemOptionSchema,
  QueryForecastGroupSchema,
  ParamForecastGroupSchema,
  RequestForecastBootstrapConfirmSchema,
  RequestForecastBootstrapSchema,
  RequestForecastGroupSchema,
  RequestForecastBootstrapCandidateSchema,
  RequestForecastPercentageSchema,
  RequestForecastSettingSchema,
  RequestForecastHistoryClearSchema,
  ResponseForecastBootstrapConfirmSchema,
  ResponseForecastDiagnosticSchema,
  ResponseForecastItemOptionSchema,
  ResponseForecastGroupMembershipSchema,
  ResponseForecastGroupSchema,
  ResponseForecastGroupSummarySchema,
  ResponseForecastPercentageSchema,
  ResponseForecastBootstrapSchema,
  ResponseForecastSettingSchema,
  WAREHOUSE_SAFETY_DEFAULTS,
  WarehouseSafetySchema,
  WarehouseSafetyScopeSchema,
} from "./index.ts";

const ITEM_ID = "3f2c8a14-7b6d-4e0a-9c55-1d2e3f4a5b6c";

// The settings request requires both scopes (AB3); the fixtures below use the deploy defaults.
const warehouse_safety = WAREHOUSE_SAFETY_DEFAULTS;

describe("Forecast Settings contracts", () => {
  test("validates compact forecast group membership", () => {
    const id = "a1b2c3d4-0000-4000-8000-000000000000";

    for (const role of ["MAIN_BOTTLE", "VIAL", "ATOMIZER", "SINGLE", null] as const) {
      expect(ResponseForecastGroupMembershipSchema.parse({ id, name: "ROSE", role })).toEqual({
        id,
        name: "ROSE",
        role,
      });
    }

    expect(ResponseForecastGroupMembershipSchema.safeParse({ id: "not-a-guid", name: "ROSE", role: "MAIN_BOTTLE" }).success).toBe(false);
    expect(ResponseForecastGroupMembershipSchema.safeParse({ id, name: "", role: "MAIN_BOTTLE" }).success).toBe(false);
    expect(ResponseForecastGroupMembershipSchema.safeParse({ id, name: "ROSE", role: "PRIMARY" }).success).toBe(false);
    expect(ResponseForecastGroupMembershipSchema.safeParse({ id, name: "ROSE", role: "MAIN_BOTTLE", extra: true }).success).toBe(false);
  });

  test("accepts both MODEL and PERCENTAGE for global updates", () => {
    expect(ForecastMethodEnumSchema.parse("MODEL")).toBe("MODEL");
    expect(ForecastMethodEnumSchema.parse("PERCENTAGE")).toBe("PERCENTAGE");
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
    }).success).toBe(true);
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "PERCENTAGE",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
    }).success).toBe(true);
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "UNKNOWN",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
    }).success).toBe(false);
  });

  test("rejects PERCENTAGE while FG forecast is inactive, accepts it when active", () => {
    const base = { use_lead_time: true, sales_history_months: 3, safety_window_months: 4, warehouse_safety };
    const inactive = RequestForecastSettingSchema.safeParse({
      ...base,
      forecast_method: "PERCENTAGE",
      fg_forecast_active: false,
    });
    expect(inactive.success).toBe(false);
    if (!inactive.success) {
      expect(inactive.error.issues.some((issue) => issue.path[0] === "forecast_method")).toBe(true);
    }
    expect(RequestForecastSettingSchema.safeParse({
      ...base,
      forecast_method: "PERCENTAGE",
      fg_forecast_active: true,
    }).success).toBe(true);
    expect(RequestForecastSettingSchema.safeParse({
      ...base,
      forecast_method: "MODEL",
      fg_forecast_active: false,
    }).success).toBe(true);
  });

  test("validates windows, roles, and nullable ACUAN", () => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 1,
      safety_window_months: 12,
      warehouse_safety,
    }).success).toBe(true);
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 13,
      safety_window_months: 4,
      warehouse_safety,
    }).success).toBe(false);
    expect(ForecastRoleEnumSchema.parse("MAIN_BOTTLE")).toBe("MAIN_BOTTLE");
    expect(RequestForecastGroupSchema.safeParse({
      name: "EDP 100",
      members: [{
        item_id: ITEM_ID,
        role: null,
        reference_distribution_percentage: null,
        distribution_percentage: 0,
        safety_percentage: 0,
      }],
    }).success).toBe(true);
    expect(RequestForecastGroupSchema.safeParse({
      name: "EDP 100",
      members: [{
        item_id: ITEM_ID,
        role: "MAIN_BOTTLE",
        reference_distribution_percentage: 1000,
        distribution_percentage: 0,
        safety_percentage: 0,
      }],
    }).success).toBe(false);
  });

  test("rejects numeric strings across settings JSON request schemas", () => {
    const validSettings = {
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
    } as const;
    expect(RequestForecastSettingSchema.safeParse({
      ...validSettings,
      sales_history_months: "3",
    }).success).toBe(false);
    expect(RequestForecastSettingSchema.safeParse({
      ...validSettings,
      safety_window_months: "4",
    }).success).toBe(false);
    expect(RequestForecastSettingSchema.safeParse({
      ...validSettings,
      fg_forecast_active: false,
      auto_mape_threshold: "25",
    }).success).toBe(false);

    const member = {
      item_id: ITEM_ID,
      role: null,
      reference_distribution_percentage: null,
      distribution_percentage: 0,
      safety_percentage: 0,
    };
    for (const field of [
      "reference_distribution_percentage",
      "distribution_percentage",
      "safety_percentage",
    ] as const) {
      expect(RequestForecastGroupSchema.safeParse({
        name: "EDP 100",
        members: [{ ...member, [field]: "10" }],
      }).success).toBe(false);
    }

    expect(RequestForecastPercentageSchema.safeParse({
      year: "2026",
      values: [{ month: 1, value: 5 }],
    }).success).toBe(false);
    expect(RequestForecastPercentageSchema.safeParse({
      year: 2026,
      values: [{ month: "1", value: 5 }],
    }).success).toBe(false);
    expect(RequestForecastPercentageSchema.safeParse({
      year: 2026,
      values: [{ month: 1, value: "5" }],
    }).success).toBe(false);

    expect(QueryForecastPercentageSchema.parse({ year: "2026" }).year).toBe(2026);
  });

  test.each([0, 100, 125, 200, 250, 999.99])("accepts Forecast member percentage value %s", (value) => {
    expect(RequestForecastGroupSchema.safeParse({
      name: "EDP 100",
      members: [{
        item_id: ITEM_ID,
        role: "MAIN_BOTTLE",
        reference_distribution_percentage: value,
        distribution_percentage: value,
        safety_percentage: value,
      }],
    }).success).toBe(true);
  });

  test.each([-0.01, 1000])("rejects Forecast member percentage value %s", (value) => {
    expect(RequestForecastGroupSchema.safeParse({
      name: "EDP 100",
      members: [{
        item_id: ITEM_ID,
        role: "MAIN_BOTTLE",
        reference_distribution_percentage: value,
        distribution_percentage: value,
        safety_percentage: value,
      }],
    }).success).toBe(false);
  });

  test.each(["GROUP", "BOOTSTRAP"] as const)("accepts 999.99 in %s history snapshots", (kind) => {
    const members = [{
      fg_slug: "fg-100",
      fg_code: "FG100",
      fg_name: "EDP 100",
      role: "MAIN_BOTTLE" as const,
      reference_distribution_percentage: 999.99,
      distribution_percentage: 999.99,
      safety_percentage: 999.99,
    }];
    const snapshot = kind === "GROUP"
      ? { kind, name: "EDP 100", version: 1, members }
      : { kind, groups: [{ name: "EDP 100", members }] };

    expect(ForecastConfigSnapshotSchema.safeParse(snapshot).success).toBe(true);
  });

  // Forecast Others stores a safety percentage up to 999.99 (Decimal(5,2)). A group or an FG
  // option that carries such a member must still parse, or the settings screen fails to load.
  test("group detail and item option responses accept a member percentage above 200", () => {
    const member = {
      item_id: ITEM_ID,
      sku: "FG100",
      name: "EDP 100",
      reference_distribution_percentage: 250,
      distribution_percentage: 250,
      safety_percentage: 999.99,
    };
    expect(ResponseForecastGroupSchema.safeParse({
      id: "a1b2c3d4-0000-4000-8000-000000000000",
      name: "EDP 100",
      version: 1,
      members: [{ ...member, role: "MAIN_BOTTLE", is_forecast_eligible: true }],
      diagnostics: [],
      totals: { edar: 250, acuan: 250 },
      created_at: "2026-12-08T00:00:00.000Z",
      updated_at: "2026-12-08T00:00:00.000Z",
    }).success).toBe(true);
    expect(ResponseForecastItemOptionSchema.safeParse({ ...member, status: "ACTIVE" }).success).toBe(true);
  });

  test("history member snapshots may carry display labels for UI diffs", () => {
    expect(ForecastConfigSnapshotSchema.safeParse({
      kind: "GROUP",
      name: "EDP 100",
      version: 1,
      members: [{
        fg_slug: "fg-100",
        fg_code: "FG100",
        fg_name: "Parfum EDP 100",
        role: "MAIN_BOTTLE",
        reference_distribution_percentage: 100,
        distribution_percentage: 100,
        safety_percentage: 20,
      }],
    }).success).toBe(true);
  });

  test("composes group create and update variants only at the consumer", () => {
    const createSchema = RequestForecastGroupSchema.omit({ version: true });
    const updateSchema = RequestForecastGroupSchema.required({ version: true });
    const group = { name: "EDP 100", members: [] };

    expect(createSchema.safeParse(group).success).toBe(true);
    expect(updateSchema.safeParse(group).success).toBe(false);
    expect(updateSchema.safeParse({ ...group, version: 1 }).success).toBe(true);
  });

  test("requires UUID group identities and optional diagnostic context", () => {
    expect(ParamForecastGroupSchema.safeParse({ id: "not-a-uuid" }).success).toBe(false);
    expect(
      ResponseForecastDiagnosticSchema.safeParse({
        code: "NO_ANCHOR",
        severity: "WARNING",
        details: "Group has no anchor",
      }).success,
    ).toBe(true);
  });

  test("distinguishes growth zero from missing and rejects duplicate months", () => {
    expect(ResponseForecastPercentageSchema.parse({
      year: 2026,
      month: 1,
      value: 0,
      updated_by: null,
      updated_at: null,
    }).value).toBe(0);
    expect(RequestForecastPercentageSchema.parse({
      year: 2026,
      values: [{ month: 1, value: null }],
    }).values[0]?.value).toBeNull();
    expect(RequestForecastPercentageSchema.safeParse({
      year: 2026,
      values: [{ month: 1, value: 1 }, { month: 1, value: 2 }],
    }).success).toBe(false);
  });

  test("group list take is 1-500 with default 25 like other paged lists (ADR 0026)", () => {
    expect(QueryForecastGroupSchema.parse({}).take).toBe(25);
    expect(QueryForecastGroupSchema.parse({ take: "250" }).take).toBe(250);
    expect(QueryForecastGroupSchema.parse({ take: "500" }).take).toBe(500);
    expect(QueryForecastGroupSchema.safeParse({ take: "501" }).success).toBe(false);
    expect(QueryForecastGroupSchema.safeParse({ take: "0" }).success).toBe(false);
  });

  test("normalizes item-option search and enforces pagination and year bounds", () => {
    expect(QueryForecastItemOptionSchema.parse({ search: "  " }).search).toBeUndefined();
    expect(QueryForecastItemOptionSchema.parse({}).page).toBe(1);
    expect(QueryForecastItemOptionSchema.parse({}).take).toBe(25);
    expect(QueryForecastItemOptionSchema.safeParse({ take: 101 }).success).toBe(false);
    expect(QueryForecastPercentageSchema.safeParse({ year: 1999 }).success).toBe(false);
    expect(QueryForecastPercentageSchema.parse({ year: 2026 }).year).toBe(2026);
  });

  test("item option names an FG item by item_id, sku, name, and status", () => {
    const option = {
      item_id: ITEM_ID, sku: "FG-100", name: "EDP 100", status: "ACTIVE" as const,
      reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0,
    };
    expect(ResponseForecastItemOptionSchema.parse(option)).toEqual(option);
    const withValues = { ...option, reference_distribution_percentage: 12.5, distribution_percentage: 999.99, safety_percentage: 30 };
    expect(ResponseForecastItemOptionSchema.parse(withValues)).toEqual(withValues);
    expect(ResponseForecastItemOptionSchema.safeParse({ ...option, distribution_percentage: 1000 }).success).toBe(false);
    expect(ResponseForecastItemOptionSchema.safeParse({ ...option, safety_percentage: -1 }).success).toBe(false);
    expect(ResponseForecastItemOptionSchema.safeParse({ ...option, reference_distribution_percentage: 1000 }).success).toBe(false);
    expect(ResponseForecastItemOptionSchema.safeParse({ ...option, distribution_percentage: undefined }).success).toBe(false);
    expect(ResponseForecastItemOptionSchema.safeParse({ ...option, safety_percentage: undefined }).success).toBe(false);
    expect(ResponseForecastItemOptionSchema.safeParse({ ...option, reference_distribution_percentage: undefined }).success).toBe(false);
    for (const status of ["NEW_LAUNCHING", "DISCONTINUE"]) {
      expect(ResponseForecastItemOptionSchema.safeParse({ ...option, status }).success).toBe(true);
    }
    expect(ResponseForecastItemOptionSchema.safeParse({ ...option, status: "FAVOURITE" }).success).toBe(false);
    expect(ResponseForecastItemOptionSchema.safeParse({ ...option, item_id: "fg-100" }).success).toBe(false);
    expect(ResponseForecastItemOptionSchema.safeParse({ ...option, sku: undefined }).success).toBe(false);
    expect(ResponseForecastItemOptionSchema.safeParse({ item_id: "fg-100", fg_code: null, fg_name: "EDP 100", status: "ACTIVE" }).success).toBe(false);
  });

  test("group member request names the item by item_id and drops fg_slug", () => {
    const member = { item_id: ITEM_ID, role: null, reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0 };
    expect(RequestForecastGroupSchema.safeParse({ name: "EDP 100", members: [member] }).success).toBe(true);
    expect(RequestForecastGroupSchema.safeParse({ name: "EDP 100", members: [{ ...member, item_id: "fg-100" }] }).success).toBe(false);
    const { item_id: _item_id, ...withoutItem } = member;
    expect(RequestForecastGroupSchema.safeParse({ name: "EDP 100", members: [{ ...withoutItem, fg_slug: "fg-100" }] }).success).toBe(false);
  });

  test("group member request caps the member list at 500 and keeps the response uncapped", () => {
    const member = { item_id: ITEM_ID, role: null, reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0 };
    const withMembers = (count: number) => ({ name: "EDP 100", members: Array.from({ length: count }, () => member) });
    expect(FORECAST_GROUP_MEMBERS_MAX).toBe(500);
    expect(RequestForecastGroupSchema.safeParse(withMembers(500)).success).toBe(true);
    const over = RequestForecastGroupSchema.safeParse(withMembers(501));
    expect(over.success).toBe(false);
    expect(over.error?.issues[0]?.message).toBe("Maksimal 500 anggota per grup forecast");
    const responseMember = { item_id: ITEM_ID, sku: "FG-100", name: "EDP 100", role: null, reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0, is_forecast_eligible: true };
    const stamp = new Date("2026-12-01T00:00:00.000Z");
    expect(ResponseForecastGroupSchema.safeParse({
      id: ITEM_ID, name: "EDP 100", version: 1, diagnostics: [], totals: { edar: 0, acuan: 0 },
      created_at: stamp, updated_at: stamp,
      members: Array.from({ length: 501 }, () => responseMember),
    }).success).toBe(true);
  });

  test("bootstrap candidate caps the member list at 500 for preview and confirm", () => {
    const member = { item_id: ITEM_ID, role: null, reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0 };
    const candidate = (count: number) => ({ name: "EDP 100", members: Array.from({ length: count }, () => member) });
    expect(RequestForecastBootstrapCandidateSchema.safeParse(candidate(500)).success).toBe(true);
    expect(RequestForecastBootstrapCandidateSchema.safeParse(candidate(501)).success).toBe(false);
    expect(RequestForecastBootstrapConfirmSchema.safeParse({ groups: [candidate(500)] }).success).toBe(true);
    expect(RequestForecastBootstrapConfirmSchema.safeParse({ groups: [candidate(501)] }).success).toBe(false);
    const over = RequestForecastBootstrapCandidateSchema.safeParse(candidate(501));
    expect(over.error?.issues[0]?.message).toBe("Maksimal 500 anggota per grup forecast");
  });

  test("group response member shows item_id, sku, and name; diagnostics carry item_id", () => {
    const group = {
      id: ITEM_ID,
      name: "EDP 100",
      version: 1,
      members: [{
        item_id: ITEM_ID,
        sku: "FG-100",
        name: "EDP 100 ML",
        role: "MAIN_BOTTLE",
        reference_distribution_percentage: 100,
        distribution_percentage: 100,
        safety_percentage: 10,
        is_forecast_eligible: true,
      }],
      diagnostics: [{ code: "NO_ANCHOR", severity: "WARNING", item_id: ITEM_ID, details: "x" }],
      totals: { edar: 100, acuan: 100 },
      created_at: "2026-12-08T00:00:00.000Z",
      updated_at: "2026-12-08T00:00:00.000Z",
    };
    expect(ResponseForecastGroupSchema.safeParse(group).success).toBe(true);
    expect(ResponseForecastGroupSchema.safeParse({ ...group, members: [{ ...group.members[0], item_id: "fg-100" }] }).success).toBe(false);
    expect(ResponseForecastDiagnosticSchema.safeParse({ ...group.diagnostics[0], item_id: "fg-100" }).success).toBe(false);
  });

  test("bootstrap candidate members carry item identity", () => {
    const member = { item_id: ITEM_ID, role: null, reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0 };
    expect(ResponseForecastBootstrapSchema.safeParse({
      groups: [{ name: "EDP", members: [{ ...member, sku: "FG-100", name: "EDP 100" }] }],
      diagnostics: [],
    }).success).toBe(true);
    expect(ResponseForecastBootstrapSchema.safeParse({
      groups: [{ name: "EDP", members: [{ ...member, fg_code: "FG-100", fg_name: "EDP 100" }] }],
      diagnostics: [],
    }).success).toBe(false);
  });

  test("history member snapshots parse the new item shape and the old fg shape", () => {
    const base = { role: "MAIN_BOTTLE" as const, reference_distribution_percentage: 100, distribution_percentage: 100, safety_percentage: 20 };
    const members = [
      { ...base, item_id: ITEM_ID, sku: "FG-100", name: "EDP 100" },
      { ...base, fg_slug: "fg-100", fg_code: "FG100", fg_name: "EDP 100" },
      { ...base, fg_slug: "fg-100" },
    ];
    const parsed = ForecastConfigSnapshotSchema.parse({ kind: "GROUP", name: "EDP 100", version: 1, members });
    if (parsed.kind !== "GROUP") throw new Error("expected GROUP");
    expect(parsed.members).toHaveLength(3);
    expect(parsed.members[0]).toMatchObject({ item_id: ITEM_ID, sku: "FG-100", name: "EDP 100" });
    expect(parsed.members[1]).toMatchObject({ fg_slug: "fg-100", fg_code: "FG100", fg_name: "EDP 100" });
    expect(ForecastConfigSnapshotSchema.safeParse({ kind: "BOOTSTRAP", groups: [{ name: "EDP", members }] }).success).toBe(true);
    expect(ForecastConfigSnapshotSchema.safeParse({ kind: "GROUP", name: "EDP", version: 1, members: [{ ...base }] }).success).toBe(false);
    expect(ForecastConfigSnapshotSchema.safeParse({ kind: "GROUP", name: "EDP", version: 1, members: [{ ...base, item_id: "fg-100" }] }).success).toBe(false);
  });

  test("history query rejects ambiguous search and invalid date ordering", () => {
    expect(QueryForecastHistorySchema.safeParse({ search: "x" }).success).toBe(false);
    expect(QueryForecastHistorySchema.parse({ start_date: "2026-01-01", end_date: "2026-01-31" }).end_date).toBe(
      "2026-01-31",
    );
    expect(QueryForecastHistorySchema.safeParse({ start_date: "2026-02-01", end_date: "2026-01-01" }).success).toBe(
      false,
    );
    expect(QueryForecastHistorySchema.safeParse({ start_date: "2026-13-01" }).success).toBe(false);
    expect(QueryForecastHistorySchema.safeParse({ start_date: "2026-02-31" }).success).toBe(false);
    expect(QueryForecastHistorySchema.safeParse({ start_date: "2024-02-29" }).success).toBe(true);
    expect(QueryForecastHistorySchema.safeParse({ start_date: "2026-1-1" }).success).toBe(false);
  });

  test("history clear schema accepts olderThan/all and rejects invalid days", () => {
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "all" }).success).toBe(true);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan", days: 30 }).success).toBe(true);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan", days: 0 }).success).toBe(false);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan", days: -5 }).success).toBe(false);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan", days: 1.5 }).success).toBe(false);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "olderThan" }).success).toBe(false);
    expect(RequestForecastHistoryClearSchema.safeParse({ mode: "unknown" }).success).toBe(false);
  });

  test("group summary carries counts/totals and no members", () => {
    expect(
      ResponseForecastGroupSummarySchema.safeParse({
        id: "a1b2c3d4-0000-4000-8000-000000000000",
        name: "EDP 100",
        version: 1,
        member_count: 2,
        warning_count: 0,
        totals: { edar: 100, acuan: 100 },
        updated_at: new Date().toISOString(),
      }).success,
    ).toBe(true);
  });

  test("bootstrap candidate carries no persisted id/version/timestamps", () => {
    const member = {
      item_id: ITEM_ID,
      role: "MAIN_BOTTLE" as const,
      reference_distribution_percentage: null,
      distribution_percentage: 0,
      safety_percentage: 20,
    };
    const candidate = { name: "HAMPERS EDP", members: [] };
    const previewCandidate = {
      ...candidate,
      members: [{ ...member, sku: "FG-100", name: "Parfum EDP 100" }],
    };
    expect(RequestForecastBootstrapCandidateSchema.safeParse(candidate).success).toBe(true);
    expect(RequestForecastBootstrapCandidateSchema.safeParse(previewCandidate).success).toBe(false);
    expect(
      RequestForecastBootstrapCandidateSchema.safeParse({
        ...candidate,
        id: "a1b2c3d4-0000-4000-8000-000000000000",
        version: 1,
        created_at: "2026-08-03T00:00:00.000Z",
      }).success,
    ).toBe(false);
    expect(RequestForecastBootstrapSchema.parse({ search: "   " }).search).toBeUndefined();
    expect(
      RequestForecastBootstrapCandidateSchema.safeParse({
        ...candidate,
        members: [{ ...member, role: "ADMIN" }],
      }).success,
    ).toBe(false);

    expect(RequestForecastBootstrapConfirmSchema.safeParse({ groups: [candidate] }).success).toBe(true);
    expect(RequestForecastBootstrapConfirmSchema.safeParse({ groups: [] }).success).toBe(false);
    expect(
      ResponseForecastBootstrapSchema.safeParse({ groups: [previewCandidate], diagnostics: [] }).success,
    ).toBe(true);
    expect(
      ResponseForecastBootstrapConfirmSchema.safeParse({
        groups: [{
          id: "a1b2c3d4-0000-4000-8000-000000000000",
          name: "HAMPERS EDP",
          version: 1,
          members: [],
          diagnostics: [],
          totals: { edar: 0, acuan: 0 },
          created_at: "2026-08-03T00:00:00.000Z",
          updated_at: "2026-08-03T00:00:00.000Z",
        }],
        diagnostics: [],
      }).success,
    ).toBe(true);
  });

  test("typed history snapshots are discriminated by kind", () => {
    expect(
      ForecastConfigSnapshotSchema.safeParse({
        kind: "SETTINGS",
        forecast_method: "MODEL",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
        fg_forecast_active: true,
        auto_selection_metric: "MAE",
        auto_mape_threshold: null,
      }).success,
    ).toBe(true);
    expect(
      ForecastConfigSnapshotSchema.safeParse({
        kind: "GROUP",
        name: "EDP 100",
        version: 1,
        members: [{ fg_slug: "fg-1", role: null, reference_distribution_percentage: null, distribution_percentage: 0, safety_percentage: 0 }],
      }).success,
    ).toBe(true);
    expect(ForecastConfigSnapshotSchema.safeParse({ kind: "PERCENTAGE", entries: [{ year: 2026, month: 1, value: 5 }] }).success).toBe(true);
    expect(ForecastConfigSnapshotSchema.safeParse({ kind: "BOOTSTRAP", groups: [] }).success).toBe(true);
    expect(
      ForecastConfigSnapshotSchema.safeParse({
        kind: "SETTINGS",
        forecast_method: "UNKNOWN",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
      }).success,
    ).toBe(false);
    expect(
      ForecastConfigSnapshotSchema.safeParse({
        kind: "PERCENTAGE",
        entries: [{ year: 2026, month: 1, value: 1000 }],
      }).success,
    ).toBe(false);
  });

  test("legacy history defaults only a missing safety percentage", () => {
    const legacy = {
      kind: "GROUP",
      name: "Legacy",
      version: 1,
      members: [{
        fg_slug: "legacy-fg",
        role: null,
        reference_distribution_percentage: null,
        distribution_percentage: 0,
      }],
    };
    const parsed = ForecastConfigSnapshotSchema.parse(legacy);
    expect(parsed.kind === "GROUP" && parsed.members[0]?.safety_percentage).toBe(0);
  });

  test.each(["invalid", -1, 1000])("history rejects provided malformed safety percentage %s", (value) => {
    expect(ForecastConfigSnapshotSchema.safeParse({
      kind: "GROUP",
      name: "Malformed",
      version: 1,
      members: [{
        fg_slug: "bad-fg",
        role: null,
        reference_distribution_percentage: null,
        distribution_percentage: 0,
        safety_percentage: value,
      }],
    }).success).toBe(false);
  });

  test("fg_forecast_active/auto_selection_metric/auto_mape_threshold default when omitted", () => {
    const parsed = RequestForecastSettingSchema.parse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
    });
    expect(parsed.fg_forecast_active).toBe(true);
    expect(parsed.auto_selection_metric).toBe("MAE");
    expect(parsed.auto_mape_threshold).toBeNull();
  });

  test.each(["MAE", "MAPE"] as const)("accepts auto_selection_metric value %s", (value) => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
      auto_selection_metric: value,
    }).success).toBe(true);
  });

  test("rejects an unknown auto_selection_metric value", () => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
      auto_selection_metric: "RMSE",
    }).success).toBe(false);
  });

  test.each([0, 500, 999.99])("accepts auto_mape_threshold value %s while FG forecast is inactive", (value) => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
      fg_forecast_active: false,
      auto_selection_metric: "MAE",
      auto_mape_threshold: value,
    }).success).toBe(true);
  });

  test("rejects auto_mape_threshold while FG forecast is active even when auto_selection_metric is MAPE", () => {
    const result = RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
      fg_forecast_active: true,
      auto_selection_metric: "MAPE",
      auto_mape_threshold: 25,
    });

    expect(result.success).toBe(false);
    if (result.success) throw new Error("Expected active FG forecast threshold to fail validation");
    expect(result.error.issues.some((issue) => issue.path.join(".") === "auto_mape_threshold")).toBe(true);
  });

  test.each([-0.01, 1000])("rejects auto_mape_threshold value %s", (value) => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
      auto_mape_threshold: value,
    }).success).toBe(false);
  });

  test("auto_mape_threshold accepts explicit null", () => {
    expect(RequestForecastSettingSchema.safeParse({
      forecast_method: "MODEL",
      use_lead_time: true,
      sales_history_months: 3,
      safety_window_months: 4,
      warehouse_safety,
      auto_mape_threshold: null,
    }).success).toBe(true);
  });

  test("SETTINGS snapshot requires fg_forecast_active, auto_selection_metric, and auto_mape_threshold", () => {
    expect(
      ForecastConfigSnapshotSchema.safeParse({
        kind: "SETTINGS",
        forecast_method: "MODEL",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
      }).success,
    ).toBe(false);
  });
});

test("outlet service level defaults to 80 and only accepts the shared Z levels", () => {
  const base = { forecast_method: "MODEL", use_lead_time: false, sales_history_months: 3, safety_window_months: 4, warehouse_safety };
  expect(RequestForecastSettingSchema.parse(base).outlet_service_level).toBe(80);
  expect(RequestForecastSettingSchema.parse({ ...base, outlet_service_level: 97.5 }).outlet_service_level).toBe(97.5);
  expect(RequestForecastSettingSchema.safeParse({ ...base, outlet_service_level: 82 }).success).toBe(false);
  expect(RequestForecastSettingSchema.safeParse({ ...base, outlet_service_level: "95" }).success).toBe(false);
});

describe("Forecast Settings auto switch margin (BR8, AB2)", () => {
  const request = {
    forecast_method: "MODEL",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: false,
    warehouse_safety,
  } as const;
  const response = {
    forecast_method: "MODEL",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: false,
    outlet_service_level: 80,
    warehouse_safety,
    fg_horizon_months: 4,
    auto_selection_metric: "MAPE",
    auto_mape_threshold: null,
    updated_by: null,
    updated_at: "2026-11-30T08:00:00.000Z",
  } as const;
  const settingsSnapshot = {
    kind: "SETTINGS",
    forecast_method: "MODEL",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: false,
    auto_selection_metric: "MAPE",
    auto_mape_threshold: null,
  } as const;

  test("exports the migration default margin 2", () => {
    expect(FORECAST_AUTO_SWITCH_MARGIN_DEFAULT).toBe(2);
  });

  test("leaves auto_switch_margin absent when the request omits it, so the stored margin stays (AC25)", () => {
    const parsed = RequestForecastSettingSchema.parse(request);

    expect(Object.hasOwn(parsed, "auto_switch_margin")).toBe(false);
  });

  test.each([0, 2, 7, 12.5, 99.99, 100])("accepts auto_switch_margin %s", (value) => {
    expect(RequestForecastSettingSchema.parse({ ...request, auto_switch_margin: value }).auto_switch_margin).toBe(value);
  });

  test.each([-1, -0.01, 100.01, 101, 2.005, 1.234])("rejects auto_switch_margin %s (AC15, AB2)", (value) => {
    const result = RequestForecastSettingSchema.safeParse({ ...request, auto_switch_margin: value });

    expect(result.success).toBe(false);
    if (result.success) throw new Error("Expected an out-of-range margin to fail validation");
    expect(result.error.issues.some((issue) => issue.path.join(".") === "auto_switch_margin")).toBe(true);
  });

  test.each(["2", null])("rejects a non-number auto_switch_margin %p", (value) => {
    expect(RequestForecastSettingSchema.safeParse({ ...request, auto_switch_margin: value }).success).toBe(false);
  });

  test("response carries auto_switch_margin as a number and still parses a response without it (L212)", () => {
    expect(ResponseForecastSettingSchema.parse({ ...response, auto_switch_margin: 2 }).auto_switch_margin).toBe(2);
    expect(Object.hasOwn(ResponseForecastSettingSchema.parse(response), "auto_switch_margin")).toBe(false);
  });

  test.each(["2.00", -1, 100.01])("response rejects auto_switch_margin %p", (value) => {
    expect(ResponseForecastSettingSchema.safeParse({ ...response, auto_switch_margin: value }).success).toBe(false);
  });

  test("SETTINGS snapshot keeps auto_switch_margin and reads an older snapshot without it (AC26)", () => {
    const parsed = ForecastConfigSnapshotSchema.parse({ ...settingsSnapshot, auto_switch_margin: 3 });
    expect(parsed.kind === "SETTINGS" && parsed.auto_switch_margin).toBe(3);

    const legacy = ForecastConfigSnapshotSchema.parse(settingsSnapshot);
    expect(legacy.kind === "SETTINGS" && Object.hasOwn(legacy, "auto_switch_margin")).toBe(false);

    expect(ForecastConfigSnapshotSchema.safeParse({ ...settingsSnapshot, auto_switch_margin: "3" }).success).toBe(false);
  });
});

describe("Forecast Settings warehouse safety scopes (contract final)", () => {
  // Bodies without warehouse_safety: the request must reject them, the response must reject them.
  const request = {
    forecast_method: "MODEL",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: false,
  } as const;
  const response = {
    forecast_method: "MODEL",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: false,
    outlet_service_level: 80,
    fg_horizon_months: 4,
    auto_selection_metric: "MAPE",
    auto_mape_threshold: null,
    updated_by: null,
    updated_at: "2026-11-30T08:00:00.000Z",
  } as const;
  const scope = { percentage: 30, sales_window_months: 2, application_months: 5 };
  const warehouseSafety = { top6: scope, others: { ...scope, percentage: 0 } };

  test.each([0, 10, 20, 30, 40, 50, 60, 70])("scope schema accepts percentage %s", (percentage) => {
    expect(WarehouseSafetyScopeSchema.safeParse({ ...scope, percentage }).success).toBe(true);
  });

  test.each([35, -10, 80, "10"])("scope schema rejects percentage %p", (percentage) => {
    expect(WarehouseSafetyScopeSchema.safeParse({ ...scope, percentage }).success).toBe(false);
  });

  test.each([1, 6, 12])("scope schema accepts months %s for both month fields", (months) => {
    expect(WarehouseSafetyScopeSchema.safeParse({ ...scope, sales_window_months: months, application_months: months }).success).toBe(true);
  });

  test.each([0, 13, 1.5, "3"])("scope schema rejects months %p in each month field", (months) => {
    expect(WarehouseSafetyScopeSchema.safeParse({ ...scope, sales_window_months: months }).success).toBe(false);
    expect(WarehouseSafetyScopeSchema.safeParse({ ...scope, application_months: months }).success).toBe(false);
  });

  test("scope schema is strict", () => {
    expect(WarehouseSafetyScopeSchema.safeParse({ ...scope, extra: 1 }).success).toBe(false);
    expect(WarehouseSafetyScopeSchema.safeParse({ percentage: 10, sales_window_months: 1 }).success).toBe(false);
  });

  test("WAREHOUSE_SAFETY_DEFAULTS holds the migration defaults and passes its own schema", () => {
    expect(WAREHOUSE_SAFETY_DEFAULTS).toEqual({
      top6: { percentage: 0, sales_window_months: 1, application_months: 6 },
      others: { percentage: 0, sales_window_months: 1, application_months: 3 },
    });
    expect(WarehouseSafetySchema.safeParse(WAREHOUSE_SAFETY_DEFAULTS).success).toBe(true);
  });

  test("warehouse safety object needs both keys and is strict", () => {
    expect(WarehouseSafetySchema.safeParse(warehouseSafety).success).toBe(true);
    expect(WarehouseSafetySchema.safeParse({ top6: scope }).success).toBe(false);
    expect(WarehouseSafetySchema.safeParse({ others: scope }).success).toBe(false);
    expect(WarehouseSafetySchema.safeParse({ ...warehouseSafety, lainnya: scope }).success).toBe(false);
    expect(WarehouseSafetySchema.safeParse({ top6: { ...scope, percentage: 35 }, others: scope }).success).toBe(false);
  });

  test("request requires warehouse_safety with no default (AB3)", () => {
    const result = RequestForecastSettingSchema.safeParse(request);
    expect(result.success).toBe(false);
    if (result.success) throw new Error("Expected a body without warehouse_safety to fail validation");
    expect(result.error.issues.some((issue) => issue.path.join(".") === "warehouse_safety")).toBe(true);
    expect(RequestForecastSettingSchema.safeParse({ ...request, warehouse_safety: undefined }).success).toBe(false);
    expect(RequestForecastSettingSchema.parse({ ...request, warehouse_safety: warehouseSafety }).warehouse_safety).toEqual(warehouseSafety);
  });

  test("request rejects an invalid warehouse_safety value", () => {
    expect(RequestForecastSettingSchema.safeParse({
      ...request,
      warehouse_safety: { top6: { ...scope, application_months: 13 }, others: scope },
    }).success).toBe(false);
    expect(RequestForecastSettingSchema.safeParse({ ...request, warehouse_safety: { top6: scope } }).success).toBe(false);
  });

  test("request has no warehouse_safety_stock_percentage: the key is not in the parsed output", () => {
    const parsed = RequestForecastSettingSchema.parse({ ...request, warehouse_safety: warehouseSafety, warehouse_safety_stock_percentage: 70 });
    expect(Object.hasOwn(parsed, "warehouse_safety_stock_percentage")).toBe(false);
    expect(Object.keys(RequestForecastSettingSchema.parse({ ...request, warehouse_safety: warehouseSafety }))).not.toContain(
      "warehouse_safety_stock_percentage",
    );
  });

  test("response requires warehouse_safety", () => {
    expect(ResponseForecastSettingSchema.safeParse(response).success).toBe(false);
    expect(ResponseForecastSettingSchema.parse({ ...response, warehouse_safety: warehouseSafety }).warehouse_safety).toEqual(warehouseSafety);
  });

  test("response has no warehouse_safety_stock_percentage: the key is not in the parsed output", () => {
    const parsed = ResponseForecastSettingSchema.parse({ ...response, warehouse_safety: warehouseSafety, warehouse_safety_stock_percentage: 0 });
    expect(Object.hasOwn(parsed, "warehouse_safety_stock_percentage")).toBe(false);
  });

  test("SETTINGS snapshot carries warehouse_safety as optional", () => {
    const snapshot = {
      kind: "SETTINGS",
      forecast_method: "MODEL",
      use_lead_time: false,
      sales_history_months: 3,
      safety_window_months: 4,
      fg_forecast_active: false,
      auto_selection_metric: "MAPE",
      auto_mape_threshold: null,
    } as const;
    const withScopes = ForecastConfigSnapshotSchema.parse({ ...snapshot, warehouse_safety: warehouseSafety });
    expect(withScopes.kind === "SETTINGS" && withScopes.warehouse_safety).toEqual(warehouseSafety);
    const legacy = ForecastConfigSnapshotSchema.parse({ ...snapshot, warehouse_safety_stock_percentage: 20 });
    expect(legacy.kind).toBe("SETTINGS");
    expect(Object.hasOwn(legacy, "warehouse_safety")).toBe(false);
    expect(legacy.kind === "SETTINGS" && legacy.warehouse_safety_stock_percentage).toBe(20);
    expect(ForecastConfigSnapshotSchema.safeParse({ ...snapshot, warehouse_safety: { top6: scope } }).success).toBe(false);
  });

  test("SETTINGS snapshot older than both warehouse properties still parses without either", () => {
    const older = ForecastConfigSnapshotSchema.parse({
      kind: "SETTINGS",
      forecast_method: "MODEL",
      use_lead_time: false,
      sales_history_months: 3,
      safety_window_months: 4,
      fg_forecast_active: false,
      auto_selection_metric: "MAPE",
      auto_mape_threshold: null,
    });
    expect(older.kind).toBe("SETTINGS");
    expect(Object.hasOwn(older, "warehouse_safety")).toBe(false);
    expect(Object.hasOwn(older, "warehouse_safety_stock_percentage")).toBe(false);
  });
});
