import { expect, test, vi } from "vitest";
import { RequestPurchaseOrderSchema } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import { handleApiFormError } from "@/lib/utils/error";

// T17 (BR16, DD2, AC36 web half): the stale-tab 422 holds one detail on the path ["root"]. Both the old and the new
// cancel dialog feed it to handleApiFormError, which puts the reload message in the form root.
test("the BR16 422 of a stale tab maps to the form root", () => {
    const message = "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan.";
    const error = new ApiClientError(422, message, { code: "VALIDATION_ERROR", message, details: [{ path: ["root"], message }] });
    const setError = vi.fn();
    const onUnmappedIssue = vi.fn();

    expect(handleApiFormError(error, setError, { onUnmappedIssue })).toBe(true);
    expect(setError.mock.calls).toEqual([["root", { type: "server", message }]]);
    expect(onUnmappedIssue).not.toHaveBeenCalled();
});

// QA1-F5 (AB10): the old dialog runs `RequestPurchaseOrderSchema.parse` before its PATCH and sends only when the parse passes.
// The old dialog code is not in the repo, so this test drives the parse of the three example bodies of AB10 (a)-(c), not the old
// browser run. It proves that the shared parser refuses them with the shown messages; "no PATCH" and the form message of the old
// tab stay unproved here (browser: pending user yes).
const staleBody = (cancel_qty: number, entries: number[], manual_cancel_qty: number) => ({
    expected_version: 3,
    reason: "Tutup sisa",
    cancellations: [{ item_slug: "poi-a", cancel_qty, manual_cancel_qty, allocation_cancellations: entries.map((value, index) => ({ work_order_id: 41 + index, cancel_qty: value })) }],
});
const refusals = (body: unknown) => {
    const result = RequestPurchaseOrderSchema.safeParse(body);
    return result.success ? null : result.error.issues.map((issue) => [issue.path.join("."), issue.message]);
};

test("AB10: the parse of the old dialog refuses a zero entry and a float total, and passes the AC8 checkbox close", () => {
    // (a) the zero entry of the checkbox close of the last 0.01 ROLL.
    expect(refusals(staleBody(0.01, [0], 0.01))).toEqual([["cancellations.0.allocation_cancellations.0.cancel_qty", expect.stringMatching(/0[.,]01|least|minimal/i)]]);
    // (b) the AC32 total 0.10 + 0.20 as a float: more than 2 decimals.
    expect(refusals(staleBody(0.1 + 0.2, [0.1], 0.2))).toEqual([["cancellations.0.cancel_qty", "Maksimal 2 angka desimal"]]);
    // (c) the second entry of "Batalkan sisa" on 0.30: 0.30 - 0.10 = 0.19999999999999998.
    expect(refusals(staleBody(0.3, [0.1, 0.3 - 0.1], 0))).toEqual([["cancellations.0.allocation_cancellations.1.cancel_qty", "Maksimal 2 angka desimal"]]);
    // Control: the checkbox close of AC8 (one entry 2, no marker) passes the parse, so it reaches the server and gets the BR16 422.
    expect(refusals(staleBody(2, [2], 0))).toBeNull();
});
