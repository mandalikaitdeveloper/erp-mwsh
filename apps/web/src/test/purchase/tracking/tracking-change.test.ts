import { describe, expect, it } from "vitest";
import { ResponsePurchaseTrackingChangeSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { trackingChangeDetails, type TrackingChangeLabels } from "@/features/purchase/tracking/tracking-change";
import { change } from "./fixtures";

const parse = (overrides: Record<string, unknown>) => ResponsePurchaseTrackingChangeSchema.parse(change(overrides));
const LABELS: TrackingChangeLabels = {
    items: { "item-a": { label: "Bahan A (RM-A)", unit: "KG" }, "item-b": { label: "Bahan B (RM-B)", unit: "L" } },
    shipments: { "ship-a": "BL-001" },
};

describe("trackingChangeDetails", () => {
    it("names the target and operation", () => {
        expect(trackingChangeDetails(parse({ target: "PRODUCTION", operation: "SET" })).title).toBe("Progres produksi diatur");
        expect(trackingChangeDetails(parse({ target: "SHIPMENT", operation: "CREATE" })).title).toBe("Pengiriman dibuat");
        expect(trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE" })).title).toBe("Pengiriman diubah");
        expect(trackingChangeDetails(parse({ target: "REMARK", operation: "SET" })).title).toBe("Keterangan diubah");
        expect(trackingChangeDetails(parse({ target: "REMARK", operation: "CREATE" })).title).toBe("Keterangan dibuat");
        expect(trackingChangeDetails(parse({ target: "REMARK", operation: "UPDATE" })).title).toBe("Keterangan diubah");
    });

    it("describes a PO ETA revision with the old and the new ETA (BR8, AC11)", () => {
        const revision = trackingChangeDetails(
            parse({ target: "PO_ETA", operation: "UPDATE", before: { eta_date: "2027-01-15" }, after: { eta_date: "2027-01-18" }, reason: "Keterlambatan pengiriman" }),
        );
        expect(revision).toEqual({ title: "ETA PO diubah", subject: null, fields: [{ label: "ETA PO", before: "15 Jan 2027", after: "18 Jan 2027" }] });
    });

    it("describes the first PO ETA as a set, not a revision (BR8)", () => {
        const first = trackingChangeDetails(parse({ target: "PO_ETA", operation: "SET", before: null, after: { eta_date: "2027-01-10" } }));
        expect(first).toEqual({ title: "ETA PO diatur", subject: null, fields: [{ label: "ETA PO", before: "—", after: "10 Jan 2027" }] });
    });

    it("keeps the label ETA for the ETA of a shipment", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { eta_date: "2027-01-15" }, after: { eta_date: "2027-01-18" } }));
        expect(result.fields).toEqual([{ label: "ETA", before: "15 Jan 2027", after: "18 Jan 2027" }]);
    });

    it("names the automatic production start of the first payment (BR15)", () => {
        expect(trackingChangeDetails(parse({ target: "PRODUCTION", operation: "AUTO_START" })).title).toBe("Produksi dimulai otomatis dari pembayaran");
    });

    it("tells the finish of a batch apart from a plain progress save (the same SET command writes both)", () => {
        const base = { target: "PRODUCTION_BATCH", operation: "SET" };
        const open = { actual_finish_date: null };
        const done = { actual_finish_date: "2026-12-14T00:00:00.000Z" };
        expect(trackingChangeDetails(parse({ ...base, before: open, after: done })).title).toBe("Batch ditandai selesai");
        expect(trackingChangeDetails(parse({ ...base, before: done, after: open })).title).toBe("Selesai batch dibatalkan");
        expect(trackingChangeDetails(parse({ ...base, before: open, after: { ...open, production_days: 9 } })).title).toBe("Progres batch diatur");
    });

    it("writes check_required with its label and Ya or Tidak, never the raw key", () => {
        const result = trackingChangeDetails(parse({ target: "PRODUCTION_BATCH", operation: "SET", before: { check_required: true }, after: { check_required: false } }));
        expect(result.fields).toEqual([{ label: "Perlu cek produksi", before: "Ya", after: "Tidak" }]);
    });

    it("labels production days in a change line", () => {
        const result = trackingChangeDetails(parse({ target: "PRODUCTION", operation: "UPDATE", before: { production_days: 20 }, after: { production_days: 31 } }));
        expect(result.fields).toEqual([{ label: "Lama produksi (hari)", before: "20", after: "31" }]);
    });

    it("lists the new values of a first save", () => {
        const result = trackingChangeDetails(parse({ before: null, after: { stage: "IN_PRODUCTION", blocker_note: null, actual_start_date: "2026-11-02" } }));
        expect(result.fields).toEqual([{ label: "Tahap", before: "—", after: "Diproduksi supplier" }, { label: "Tanggal mulai aktual", before: "—", after: "2 Nov 2026" }]);
    });

    it("shows both values of a correction (AC30)", () => {
        const result = trackingChangeDetails(
            parse({
                target: "SHIPMENT",
                operation: "UPDATE",
                before: { arrived_on: "2026-11-10", reference: "BL-1" },
                after: { arrived_on: "2026-11-12", reference: "BL-1" },
                reason: "Salah input tanggal",
            }),
        );
        expect(result.fields).toEqual([{ label: "Tanggal tiba", before: "10 Nov 2026", after: "12 Nov 2026" }]);
    });

    it("shows a cleared value as an empty marker", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { eta_date: "2026-11-25" }, after: { eta_date: null } }));
        expect(result.fields).toEqual([{ label: "ETA", before: "25 Nov 2026", after: "—" }]);
    });

    it("keeps an unknown field readable instead of hiding it", () => {
        const result = trackingChangeDetails(parse({ before: null, after: { new_field: 3 } }));
        expect(result.fields).toEqual([{ label: "new_field", before: "—", after: "3" }]);
    });
});

describe("QC incoming link of a shipment (Q6)", () => {
    it("names qc_incoming_slug in Indonesian and shows its code, never the raw key", () => {
        const result = trackingChangeDetails(
            parse({ target: "SHIPMENT", operation: "UPDATE", before: { qc_incoming_slug: null }, after: { qc_incoming_slug: "qci-3" } }),
            { ...LABELS, incomings: { "qci-3": "QCI-0003" } },
        );
        expect(result.fields).toEqual([{ label: "Dokumen QC", before: "—", after: "QCI-0003" }]);
        expect(JSON.stringify(result.fields)).not.toContain("qc_incoming_slug");
    });

    it("falls back to the slug when the code is unknown", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: null, after: { qc_incoming_slug: "qci-3" } }), LABELS);
        expect(result.fields).toEqual([{ label: "Dokumen QC", before: "—", after: "qci-3" }]);
    });
});

describe("calendar fields and free text", () => {
    it("formats calendar dates with Indonesian month labels", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { shipped_on: "2026-11-22" }, after: { shipped_on: "2026-11-23T00:00:00.000Z" } }));
        expect(result.fields).toEqual([{ label: "Tanggal kirim", before: "22 Nov 2026", after: "23 Nov 2026" }]);
    });

    it("keeps a UTC-midnight business date in its stored calendar day", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { shipped_on: "2026-11-22T00:00:00.000Z" }, after: { shipped_on: "2026-11-23T00:00:00.000Z" } }));
        expect(result.fields).toEqual([{ label: "Tanggal kirim", before: "22 Nov 2026", after: "23 Nov 2026" }]);
    });

    it("formats a timestamp in a calendar field as its date", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { shipped_on: "2026-11-10T00:00:00.000Z" }, after: { shipped_on: "2026-11-12T00:00:00.000Z" } }));
        expect(result.fields).toEqual([{ label: "Tanggal kirim", before: "10 Nov 2026", after: "12 Nov 2026" }]);
    });

    it("keeps a reference that starts like a timestamp complete and distinguishable (AC30)", () => {
        const result = trackingChangeDetails(
            parse({ target: "SHIPMENT", operation: "UPDATE", before: { reference: "2026-11-12T08:00-DO-A" }, after: { reference: "2026-11-12T08:00-DO-B" } }),
        );
        expect(result.fields).toEqual([{ label: "Referensi", before: "2026-11-12T08:00-DO-A", after: "2026-11-12T08:00-DO-B" }]);
    });

    it("keeps transport method and blocker note text as written", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { transport_method: "SEA", blocker_note: "2026-11-12T08:00 tunda" }, after: { transport_method: "AIR", blocker_note: "2026-11-12T09:00 tunda" } }));
        expect(result.fields).toEqual([{ label: "Metode", before: "SEA", after: "AIR" }, { label: "Kendala", before: "2026-11-12T08:00 tunda", after: "2026-11-12T09:00 tunda" }]);
    });
});

describe("change history noise", () => {
    it("omits revision metadata while keeping user changes", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { revision: 1, reference: "BL-1" }, after: { revision: 2, reference: "BL-2" } }));
        expect(result.fields).toEqual([{ label: "Referensi", before: "BL-1", after: "BL-2" }]);
    });
});

describe("allocation changes by item (AC28–AC30)", () => {
    const update = (before: unknown, after: unknown, labels?: TrackingChangeLabels) =>
        trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { items: before }, after: { items: after } }), labels);

    it("shows the old and new quantity of each item with its unit", () => {
        const result = update([{ po_item_slug: "item-a", quantity: 10 }], [{ po_item_slug: "item-a", quantity: 30 }, { po_item_slug: "item-b", quantity: 5 }], LABELS);
        expect(result.fields).toEqual([{ label: "Bahan A (RM-A)", before: "10 KG", after: "30 KG" }, { label: "Bahan B (RM-B)", before: "—", after: "5 L" }]);
    });

    it("shows a swap that keeps the row count and the total (10/20 to 20/10)", () => {
        const result = update(
            [{ po_item_slug: "item-a", quantity: 10 }, { po_item_slug: "item-b", quantity: 20 }],
            [{ po_item_slug: "item-a", quantity: 20 }, { po_item_slug: "item-b", quantity: 10 }],
            LABELS,
        );
        expect(result.fields).toEqual([{ label: "Bahan A (RM-A)", before: "10 KG", after: "20 KG" }, { label: "Bahan B (RM-B)", before: "20 L", after: "10 L" }]);
    });

    it("never adds quantities of different units", () => {
        const result = update([{ po_item_slug: "item-a", quantity: 5 }, { po_item_slug: "item-b", quantity: 5 }], [{ po_item_slug: "item-a", quantity: 5 }], LABELS);
        expect(result.fields).toEqual([{ label: "Bahan B (RM-B)", before: "5 L", after: "—" }]);
        expect(JSON.stringify(result.fields)).not.toContain("10");
    });

    it("lists an unchanged item no more and a removed item as removed", () => {
        const result = update([{ po_item_slug: "item-a", quantity: 5 }, { po_item_slug: "item-b", quantity: 7 }], [{ po_item_slug: "item-a", quantity: 5 }], LABELS);
        expect(result.fields).toEqual([{ label: "Bahan B (RM-B)", before: "7 L", after: "—" }]);
    });

    it("falls back to the item slug and a bare quantity when no label is known", () => {
        const result = update([{ po_item_slug: "item-x", quantity: 1.5 }], [{ po_item_slug: "item-x", quantity: 2 }]);
        expect(result.fields).toEqual([{ label: "item-x", before: "1,5", after: "2" }]);
    });

    it("lists the allocations of a first save one per item", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "CREATE", before: null, after: { items: [{ po_item_slug: "item-a", quantity: 10 }, { po_item_slug: "item-b", quantity: 2.25 }] } }), LABELS);
        expect(result.fields).toEqual([{ label: "Bahan A (RM-A)", before: "—", after: "10 KG" }, { label: "Bahan B (RM-B)", before: "—", after: "2,25 L" }]);
    });
});

describe("event subject from the snapshot", () => {
    it("names the item of a production change", () => {
        const result = trackingChangeDetails(parse({ target: "PRODUCTION", before: { po_item_slug: "item-a", stage: "WAITING" }, after: { po_item_slug: "item-a", stage: "IN_PRODUCTION" }, operation: "UPDATE" }), LABELS);
        expect(result.subject).toBe("Item: Bahan A (RM-A)");
        expect(result.fields).toEqual([{ label: "Tahap", before: "Menunggu", after: "Diproduksi supplier" }]);
    });

    it("names the shipment of a shipment change, falling back to its slug", () => {
        const known = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { shipment_slug: "ship-a", reference: "A" }, after: { shipment_slug: "ship-a", reference: "B" } }), LABELS);
        expect(known.subject).toBe("Pengiriman: BL-001");
        const unknown = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { shipment_slug: "ship-z", reference: "A" }, after: { shipment_slug: "ship-z", reference: "B" } }), LABELS);
        expect(unknown.subject).toBe("Pengiriman: ship-z");
    });

    it("reads the subject from the new snapshot of a first save", () => {
        const result = trackingChangeDetails(parse({ target: "PRODUCTION", operation: "SET", before: null, after: { po_item_slug: "item-b", stage: "WAITING" } }), LABELS);
        expect(result.subject).toBe("Item: Bahan B (RM-B)");
        expect(result.fields).toEqual([{ label: "Tahap", before: "—", after: "Menunggu" }]);
    });

    it("never prints the subject slugs as changed values", () => {
        const result = trackingChangeDetails(parse({ target: "SHIPMENT", operation: "UPDATE", before: { shipment_slug: "ship-a", po_item_slug: "item-a", reference: "A" }, after: { shipment_slug: "ship-b", po_item_slug: "item-b", reference: "B" } }), LABELS);
        expect(result.fields).toEqual([{ label: "Referensi", before: "A", after: "B" }]);
    });

    it("keeps the older snapshot rendering without a subject", () => {
        const result = trackingChangeDetails(parse({ target: "PRODUCTION", operation: "SET", before: null, after: { stage: "IN_PRODUCTION" } }), LABELS);
        expect(result.subject).toBeNull();
        expect(result.fields).toEqual([{ label: "Tahap", before: "—", after: "Diproduksi supplier" }]);
    });
});

describe("PO remark change (BR21, AC29)", () => {
    it("shows the old and the new remark text in one line", () => {
        const result = trackingChangeDetails(
            parse({ target: "REMARK", operation: "SET", before: { remark: "Supplier minta DP 30% sebelum kirim" }, after: { remark: "DP sudah dibayar 2026-12-14" } }),
        );
        expect(result.fields).toEqual([{ label: "Keterangan", before: "Supplier minta DP 30% sebelum kirim", after: "DP sudah dibayar 2026-12-14" }]);
    });
});

describe("production batch history (production batches plan)", () => {
    const LABELS = { items: { "item-a": { label: "Bahan A", unit: "KG" } } };

    it("a new batch, a progress save, and a removal have their own titles and name the item and the batch", () => {
        const created = trackingChangeDetails(parse({ target: "PRODUCTION_BATCH", operation: "CREATE", before: null, after: { po_item_slug: "item-a", batch_no: 2, quantity: 400 } }), LABELS);
        expect(created.title).toBe("Batch produksi ditambahkan");
        expect(created.subject).toBe("Item: Bahan A · Batch 2");
        expect(trackingChangeDetails(parse({ target: "PRODUCTION_BATCH", operation: "SET" }), LABELS).title).toBe("Progres batch diatur");
        expect(trackingChangeDetails(parse({ target: "PRODUCTION_BATCH", operation: "DELETE", before: { po_item_slug: "item-a", batch_no: 2 }, after: { po_item_slug: "item-a", batch_no: 2, deleted: true } }), LABELS).title).toBe("Batch produksi dihapus");
    });

    it("the quantity change of a batch is listed with its label", () => {
        const result = trackingChangeDetails(parse({ target: "PRODUCTION_BATCH", operation: "SET", before: { po_item_slug: "item-a", batch_no: 1, quantity: 600 }, after: { po_item_slug: "item-a", batch_no: 1, quantity: 500 } }), LABELS);
        expect(JSON.stringify(result.fields)).toContain("Kuantitas");
    });
});

describe("trackingChangeDetails", () => {
    it("keeps separators inside text and individual shipment quantities in their original units", () => {
        const details = trackingChangeDetails(parse({
            target: "SHIPMENT", operation: "UPDATE",
            before: { reference: "A: B → C", items: [{ po_item_slug: "item-b", quantity: 1.5 }] },
            after: { reference: "X → Y", items: [{ po_item_slug: "item-a", quantity: 2 }] },
        }), LABELS);
        expect(details.fields).toEqual([
            { label: "Referensi", before: "A: B → C", after: "X → Y" },
            { label: "Bahan A (RM-A)", before: "—", after: "2 KG" },
            { label: "Bahan B (RM-B)", before: "1,5 L", after: "—" },
        ]);
    });
});
