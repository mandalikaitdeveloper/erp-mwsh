import { ResponseQCIssueSchema, type ResponseQCIssueDTO } from "@erp/shared/qc/issue/issue.schema";
import { wireIssue, wireItemFields } from "@/test/qc/qc.fixtures";

const ROLL = { sku: "SHR-10", name: "Shrink 10", unit: "ROLL", itemUnit: "PCS", ratio: { n: "500", d: "1" } } as const;

type Release = {
  slug?: string;
  qty?: number;
  reason?: string;
  created_by?: string;
  reversed_by?: string | null;
  reversed_at?: string | null;
  reverse_reason?: string | null;
};

const releaseRow = (row: Release) => ({
  slug: row.slug ?? "rel-1",
  qty: row.qty ?? 0.2,
  reason: row.reason ?? "Hasil uji lolos",
  occurred_on: "2026-12-18",
  created_by: row.created_by ?? "qc@example.com",
  created_at: "2026-12-18T03:00:00.000Z",
  reversed_by: row.reversed_by ?? null,
  reversed_at: row.reversed_at ?? null,
  reverse_reason: row.reverse_reason ?? null,
});

// AC42, AC62: a LOAN issue of 1 ROLL (500 PCS) of SHR-10 with 0.6 ROLL returned. `releases` lists the releases of the line.
export const loanIssueWithReturn = (options: { type?: "LOAN" | "CONSUMPTION"; status?: "POSTED" | "REVERSED"; releases?: Release[] } = {}): ResponseQCIssueDTO => {
  const { rm: _rm, fg: _fg, ...lotBase } = wireIssue.items[0]!.lot as Record<string, unknown>;
  const releases = (options.releases ?? []).map(releaseRow);
  const released = releases.filter((row) => row.reversed_at === null).reduce((sum, row) => sum + row.qty, 0);
  return ResponseQCIssueSchema.parse({
    ...wireIssue,
    type: options.type ?? "LOAN",
    status: options.status ?? "POSTED",
    version: 4,
    created_at: "2026-12-16T03:00:00.000Z",
    updated_at: "2026-12-16T03:00:00.000Z",
    summary: { issued_qty: 1, returned_qty: 0.6, settled_qty: 0, outstanding_qty: 0.4, item_count: 1 },
    items: [{
      slug: "iss-item-1",
      lot: { ...lotBase, ...wireItemFields(ROLL), item_unit_qty: 1500 },
      source_condition: "GOOD",
      issued_qty: 1,
      returned_qty: 0.6,
      settled_qty: 0,
      outstanding_qty: 0.4,
      item_unit_qty: 500,
      returns: [{ slug: "ret-1", qty: 0.6, notes: null, occurred_on: "2026-12-17", created_by: "qc@example.com", created_at: "2026-12-17T03:00:00.000Z", reversed: false }],
      settlements: [],
      released_qty: Math.round(released * 100) / 100,
      releases,
    }],
    corrections: [],
    timeline: [],
    attachments: [],
  });
};
