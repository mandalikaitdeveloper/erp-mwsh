import { describe, expect, it } from "bun:test";
import { RequestFgRecommendationReportSchema, QueryFgRecommendationSchema, ResponseFgRecommendationRowSchema } from "./fg-recommendation.schema.js";

describe("FG recommendation report contract", () => {
  it("deduplicates selected pair IDs before validation", () => {
    const parsed = RequestFgRecommendationReportSchema.parse({ scope: "SELECTED", selected_ids: ["PAIR:1:a1:b", "PAIR:1:a1:b"] });
    expect(parsed).toEqual({ scope: "SELECTED", selected_ids: ["PAIR:1:a1:b"] });
  });

  it("rejects paging fields in the report query", () => {
    expect(RequestFgRecommendationReportSchema.safeParse({ scope: "ALL", query: { page: 2 } }).success).toBe(false);
  });

  it("applies list defaults and caps the requested FG group count", () => {
    expect(QueryFgRecommendationSchema.parse({}).take).toBe(20);
    expect(QueryFgRecommendationSchema.safeParse({ take: 101 }).success).toBe(false);
  });

  it("keeps missing forecast separate from known zero", () => {
    const common = { row_id: "FG:1:a", fg_slug: "fg", fg_code: "FG-1", fg_name: "Name", rm_slug: null, rm_code: null, rm_name: null, rm_unit: null, placeholder: true, fg_need: null, fg_forecast_missing: true, shared_bom_total: null, shared_total_incomplete: true, other_fgs: [], net_stock: null, physical_stock: null, open_po: null, recommendation: null, work_order_status: null, work_order_id: null, work_order_version: null, work_order_quantity: null, correction: null, purchase_category: null };
    expect(ResponseFgRecommendationRowSchema.parse({ ...common, monthly: [{ month: 1, year: 2026, amount: null, forecast_missing: true }] }).monthly[0]?.amount).toBeNull();
    expect(ResponseFgRecommendationRowSchema.parse({ ...common, monthly: [{ month: 1, year: 2026, amount: 0, forecast_missing: false }] }).monthly[0]?.amount).toBe(0);
  });
});
