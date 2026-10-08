import { describe, expect, test } from "bun:test";
import { RequestUserReportSchema, ResponseUserReportSchema } from "../user/user.schema.js";
import { RequestDivisionReportSchema, ResponseDivisionReportSchema } from "../rbac/division/division.schema.js";
import { RequestPositionReportSchema, ResponsePositionReportSchema } from "../rbac/position/position.schema.js";
import { RequestActivityLogReportSchema, ResponseActivityLogReportSchema } from "../activity-log/activity-log.schema.js";
import { RequestAddressReportSchema, ResponseAddressReportSchema } from "../me/address/address.schema.js";

const uuid = "123e4567-e89b-42d3-a456-426614174000";
describe("administrative report contracts", () => {
    for (const [name, request, response, id, column] of [
        ["user", RequestUserReportSchema, ResponseUserReportSchema, uuid, "email"],
        ["division", RequestDivisionReportSchema, ResponseDivisionReportSchema, uuid, "name"],
        ["position", RequestPositionReportSchema, ResponsePositionReportSchema, uuid, "division"],
        ["activity", RequestActivityLogReportSchema, ResponseActivityLogReportSchema, 1, "description"],
        ["address", RequestAddressReportSchema, ResponseAddressReportSchema, uuid, "street"],
    ] as const) {
        test(`${name} validates stable identity and rejects paging, secrets and incomplete selection`, () => {
            expect(request.safeParse({ scope: "ALL" }).success).toBe(true);
            expect(request.safeParse({ scope: "SELECTED", selected_ids: [id], columns: [column] }).success).toBe(true);
            for (const payload of [
                { scope: "SELECTED", selected_ids: [] },
                { scope: "SELECTED", selected_ids: [id, id] },
                { scope: "SELECTED", selected_ids: ["not-an-id"] },
                { scope: "ALL", query: { page: 1, take: 25 } },
                { scope: "ALL", columns: ["password"] },
                { scope: "ALL", columns: ["permissions_private"] },
            ]) expect(request.safeParse(payload).success).toBe(false);
            const report = { title: name, columns: [{ key: column, label: column }], rows: [{ [column]: "Value" }], total: 1 };
            expect(response.safeParse(report).success).toBe(true);
            expect(response.safeParse({ ...report, total: 200 }).success).toBe(false);
            expect(response.safeParse({ ...report, columns: [{ key: "password", label: "Password" }], rows: [{ password: "secret" }] }).success).toBe(false);
        });
    }
    test("activity identity remains numeric and address query cannot choose another owner", () => {
        expect(RequestActivityLogReportSchema.safeParse({ scope: "SELECTED", selected_ids: ["1"] }).success).toBe(false);
        expect(RequestAddressReportSchema.safeParse({ scope: "ALL", query: { user_id: uuid } }).success).toBe(false);
        expect(RequestUserReportSchema.safeParse({ scope: "ALL", query: { status: "ACTIVE", position_id: uuid, search: "a" } }).success).toBe(true);
        expect(RequestPositionReportSchema.safeParse({ scope: "ALL", query: { division_id: uuid } }).success).toBe(true);
        expect(RequestActivityLogReportSchema.safeParse({ scope: "ALL", query: { date_from: "2026-10-01", date_to: "2026-10-08", email: "a" } }).success).toBe(true);
    });
});
