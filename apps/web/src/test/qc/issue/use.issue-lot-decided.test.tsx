/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/qc/issue/issue.service", () => ({
    list: vi.fn(), detail: vi.fn(), create: vi.fn(), recordReturn: vi.fn(), settle: vi.fn(), reverse: vi.fn(), reverseReturn: vi.fn(), reverseSettlement: vi.fn(),
}));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ correct: vi.fn() }));

import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCIssueSchema, type QCIssueReversalBlockedDTO } from "@erp/shared/qc/issue/issue.schema";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { useIncomingCorrect } from "@/features/qc/incoming/use.incoming";
import { qcIssueKeys } from "@/features/qc/issue/issue.queries";
import * as issueService from "@/features/qc/issue/issue.service";
import { useIssueCreate, useIssueDetail, useIssueReturn, useIssueReverseCommand, useIssueReverseReturn } from "@/features/qc/issue/use.issue";
import { wireIncoming, wireIssue } from "../qc.fixtures";
import { signedIn } from "../incoming/render-incoming-hook";

// C1 (special-test BR19, BR23, AC42): the Goods Issue of a special test sample shows whether its lot is decided. A write on another
// document changes that, and the detail in a fresh cache (staleTime 15 minutes, @/lib/query) must not keep the old answer.
const SAMPLE = "iss-sample";
const sample = (reversal_blocked: QCIssueReversalBlockedDTO | null) => ResponseQCIssueSchema.parse({
    ...wireIssue, slug: SAMPLE, issue_number: "QCG-202612-00013", type: "CONSUMPTION", due_date: null,
    summary: { issued_qty: 13, returned_qty: 0, settled_qty: 0, outstanding_qty: 0, item_count: 1 },
    items: [{ ...wireIssue.items[0]!, source_condition: "HOLD", issued_qty: 13, returned_qty: 0, settled_qty: 0, outstanding_qty: 0 }],
    lot_code: "L1", special_test: { name: "Uji Bocor" }, reversal_blocked, corrections: [], timeline: [], attachments: [],
});
const detail = vi.mocked(issueService.detail);
const items = [{ issue_item_slug: "iss-item-1", qty: 2, expected_lot_version: 2 }];
const saved = ResponseQCIssueSchema.parse({ ...wireIssue, slug: "iss-manual", issue_number: "QCG-202612-00014" });

afterEach(() => {
    cleanup();
    vi.resetAllMocks();
});

/** The user leaves the sample detail with its answer in the cache, runs the write, and comes back while the cache is fresh. */
async function returnAfter(before: QCIssueReversalBlockedDTO | null, after: QCIssueReversalBlockedDTO | null, write: (wrapper: ReturnType<typeof signedIn>["wrapper"]) => Promise<void>) {
    const { client, wrapper } = signedIn(["qc:issue:read"]);
    client.setQueryData(qcIssueKeys.detail(SAMPLE), sample(before));
    await write(wrapper);
    detail.mockResolvedValue(sample(after));
    const back = renderHook(() => useIssueDetail(SAMPLE), { wrapper });
    await waitFor(() => expect(back.result.current.data?.reversal_blocked ?? null).toBe(after));
    expect(detail.mock.calls).toEqual([[SAMPLE]]);
}

type Submit = { command: { submit: (body: object) => Promise<unknown> } };
const submitWith = (hook: () => unknown, body: object) => async (wrapper: ReturnType<typeof signedIn>["wrapper"]) => {
    const own = renderHook(() => hook() as Submit, { wrapper });
    await act(async () => { await own.result.current.command.submit(body); });
};

describe("C1: a Goods Issue write that changes the undecided rest of a lot refreshes every Goods Issue detail", () => {
    it("a manual Goods Issue of the rest shows LOT_DECIDED on the sample detail", () => {
        vi.mocked(issueService.create).mockResolvedValue(saved);
        return returnAfter(null, "LOT_DECIDED", submitWith(useIssueCreate, { type: "CONSUMPTION", items: [{ lot_slug: "lot-1", qty: 17 }] }));
    });

    it("a loan return into the lot clears LOT_DECIDED on the sample detail", () => {
        vi.mocked(issueService.recordReturn).mockResolvedValue(saved);
        return returnAfter("LOT_DECIDED", null, submitWith(() => useIssueReturn("iss-loan"), { expected_version: 1, event_items: items }));
    });

    it("the reversal of the manual Goods Issue clears LOT_DECIDED on the sample detail", () => {
        vi.mocked(issueService.reverse).mockResolvedValue(saved);
        return returnAfter("LOT_DECIDED", null, submitWith(() => useIssueReverseCommand("iss-manual"), { expected_version: 1, reason: "Salah input" }));
    });

    it("full-inspection A5: the reversal of the final Goods Issue leaves LOT_SORTED on the sample detail, because the sort result is still active", () => {
        vi.mocked(issueService.reverse).mockResolvedValue(saved);
        return returnAfter("LOT_DECIDED", "LOT_SORTED", submitWith(() => useIssueReverseCommand("iss-manual"), { expected_version: 1, reason: "Salah input" }));
    });

    it("the reversal of a loan return shows LOT_DECIDED on the sample detail", () => {
        vi.mocked(issueService.reverseReturn).mockResolvedValue(saved);
        return returnAfter(null, "LOT_DECIDED", async (wrapper) => {
            const own = renderHook(() => useIssueReverseReturn("iss-loan"), { wrapper });
            await act(async () => { await own.result.current.mutateAsync({ event_slug: "ret-1", expected_version: 1, reason: "Salah input" }); });
        });
    });
});

describe("C1: a decision correction refreshes every Goods Issue detail", () => {
    it.each([
        ["REJECT_LOT", "LOT_DECIDED"], ["a sort result (full-inspection A5)", "LOT_SORTED"],
    ] as const)("the correction of %s clears %s on the sample detail", (_name, blocked) => {
        vi.mocked(incomingService.correct).mockResolvedValue(ResponseQCIncomingSchema.parse(wireIncoming));
        return returnAfter(blocked, null, async (wrapper) => {
            const own = renderHook(() => useIncomingCorrect("inc-1"), { wrapper });
            await act(async () => {
                await own.result.current.mutateAsync({ expected_version: 3, expected_po_version: 5, correction_kind: "DECISION", source_event_slug: "dec-1", reason: "Salah tolak" });
            });
        });
    });
});
