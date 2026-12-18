import { randomUUID } from "node:crypto";
import type { MovementEntityType } from "@prisma/client";
import prisma from "../../config/prisma.js";
import { nextStockDocumentNumber } from "../../lib/stock-document-number.js";
import type { TransferActor } from "../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { resolveActor, serverPeriod, transferIdempotency, writeEvent } from "../../modules/application/warehouse/transfer/internal/transfer.shared.js";
import { TRF_PREFIX } from "../fixtures/transfer.js";

// S12b (BR14, Q23): the legacy tables stay in the database, frozen, and a LEGACY transfer or opname stays readable as history.
// This file is the only warehouse test helper that writes the frozen RM and FG rows and LEGACY documents (ARC rule: one
// `legacy-rows.fixture.ts` per worker; seed and clean only, no assertions). Only the tests that guard a rule of the
// LEGACY history path use it. Every other warehouse suite builds ITEM rows.

/**
 * One old RM with one old rm_stocks row at a Warehouse, for the Warehouse role guard (S12b: it reads item stock only, so a frozen
 * row must not lock the role). Pair it with `cleanupLegacyRmStock`.
 */
export async function seedLegacyRmStock(locationId: string, barcode: string, slug: string): Promise<void> {
    const rm = await prisma.rawMaterial.create({ data: { barcode, slug, name: `Lama ${barcode}` } });
    await prisma.rMStock.create({ data: { rm_id: rm.id, location_id: locationId, period_month: new Date("2026-01-01T00:00:00.000Z"), qty: 0 } });
}

export async function cleanupLegacyRmStock(barcodePrefix: string): Promise<void> {
    await prisma.rMStock.deleteMany({ where: { rm: { barcode: { startsWith: barcodePrefix } } } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: { startsWith: barcodePrefix } } });
}

/**
 * One old FG with one old fg_stocks row at a Warehouse, for the Warehouse clean guard (a frozen row must not stop the clean).
 * Pair it with `cleanupLegacyFgStock`.
 */
export async function seedLegacyFgStock(locationId: string, code: string, slug: string): Promise<void> {
    const fg = await prisma.finishGood.create({ data: { code, slug, name: `Lama ${code}` } });
    await prisma.fGStock.create({ data: { fg_id: fg.id, location_id: locationId, period_month: new Date("2026-01-01T00:00:00.000Z"), qty: 3 } });
}

export async function cleanupLegacyFgStock(slugPrefix: string): Promise<void> {
    await prisma.fGStock.deleteMany({ where: { fg: { slug: { startsWith: slugPrefix } } } });
    await prisma.finishGood.deleteMany({ where: { slug: { startsWith: slugPrefix } } });
}

/**
 * Old FG rows with the given code and name, for the LEGACY opname list reader (Q23): it joins the frozen FG row to show the
 * code and the name of each LEGACY line. Returns the ids in the order of `rows`. Pair it with `cleanupLegacyFgRows`.
 */
export async function seedLegacyFgRows(rows: ReadonlyArray<{ code: string; name: string }>): Promise<string[]> {
    const ids: string[] = [];
    for (const row of rows) {
        const created = await prisma.finishGood.create({ data: { code: row.code, slug: row.code.toLowerCase(), name: row.name } });
        ids.push(created.id);
    }
    return ids;
}

/** Removes the old FG rows whose code starts with `prefix`. */
export async function cleanupLegacyFgRows(prefix: string): Promise<void> {
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: prefix } } });
}

/**
 * One old FG and one old RM with fixed code, barcode, and names, for a LEGACY opname history test (Q23). The opname lines
 * hold the ids in `entity_id` without a foreign key. Pair it with `cleanupLegacyOpnameCatalog`.
 */
export async function seedLegacyOpnameCatalog(): Promise<{ fgId: string; rmId: string }> {
    await cleanupLegacyOpnameCatalog();
    const fg = await prisma.finishGood.create({ data: { code: "SOHL-F1", slug: "sohl-f1", name: "Parfum Lama Satu" } });
    const rm = await prisma.rawMaterial.create({ data: { barcode: "SOHL-R1", slug: "sohl-r1", name: "Bahan Lama Satu" } });
    return { fgId: fg.id, rmId: rm.id };
}

export async function cleanupLegacyOpnameCatalog(): Promise<void> {
    await prisma.finishGood.deleteMany({ where: { code: "SOHL-F1" } });
    await prisma.rawMaterial.deleteMany({ where: { barcode: "SOHL-R1" } });
}

export type LegacyCatalog = { rm: { id: string; slug: string }; fg: { id: string; slug: string } };

/** One old RM and one old FG, named by the transfer prefix. Pair it with `cleanupLegacyTransferCatalog`. */
export async function seedLegacyCatalog(tag: string): Promise<LegacyCatalog> {
    const rm = await prisma.rawMaterial.create({ data: { barcode: `TRFT-LRM-${tag}`, slug: `${TRF_PREFIX}lrm-${tag}`, name: `TRF-T RM lama ${tag}`, is_others: false }, select: { id: true, slug: true } });
    const fg = await prisma.finishGood.create({ data: { code: `TRFT-LFG-${tag}`, slug: `${TRF_PREFIX}lfg-${tag}`, name: `TRF-T FG lama ${tag}` }, select: { id: true, slug: true } });
    return { rm, fg };
}

export type LegacyTransferInput = {
    entity_type: MovementEntityType;
    source: { id: string };
    destination: { id: string };
    // `item_id` is the id of the old raw material (RM) or finish good (FG), as the old create stored it.
    lines: Array<{ item_id: string; stock_condition?: "GOOD" | "REJECT"; qty: number }>;
    actor: TransferActor;
    notes?: string;
};

/**
 * Writes a LEGACY draft the way the old create did: header (stock_domain LEGACY, DRAFT, version 1, a TRF document number),
 * lines (rm_id or fg_id, reserved_qty 0), and the CREATE event. The API no longer creates LEGACY documents (BR49).
 * Test code only.
 */
export async function newLegacyTransfer(input: LegacyTransferInput): Promise<{ id: string; slug: string }> {
    return prisma.$transaction(async (tx) => {
        const documentNumber = await nextStockDocumentNumber("TRF", tx, serverPeriod().key);
        const created = await tx.stockTransfer.create({
            data: {
                slug: documentNumber.toLowerCase(), document_number: documentNumber, entity_type: input.entity_type, stock_domain: "LEGACY", status: "DRAFT",
                source_warehouse_id: input.source.id, destination_warehouse_id: input.destination.id,
                notes: input.notes?.trim() || null, created_by_id: input.actor.id, created_by: input.actor.email,
            },
            select: { id: true, slug: true },
        });
        // The line key is (transfer_id, stock_domain), so the lines go in as their own statement.
        await tx.stockTransferItem.createMany({
            data: input.lines.map((line) => ({
                transfer_id: created.id, stock_domain: "LEGACY" as const,
                ...(input.entity_type === "RM" ? { rm_id: line.item_id } : { fg_id: line.item_id }),
                stock_condition: line.stock_condition ?? "GOOD", requested_qty: line.qty,
            })),
        });
        const idempotency = transferIdempotency("CREATE", input.actor, randomUUID(), { legacy_fixture: created.slug });
        await writeEvent(tx, { transfer_id: created.id, action: "CREATE", status_before: null, status_after: "DRAFT", actor: await resolveActor(tx, input.actor), idempotency });
        return created;
    });
}

/** Removes the old RM and FG rows of this prefix and the LEGACY lines that point at them. Run it before `cleanupTransferFixtures`. */
export async function cleanupLegacyTransferCatalog(): Promise<void> {
    const rms = (await prisma.rawMaterial.findMany({ where: { slug: { startsWith: TRF_PREFIX } }, select: { id: true } })).map((row) => row.id);
    const fgs = (await prisma.finishGood.findMany({ where: { slug: { startsWith: TRF_PREFIX } }, select: { id: true } })).map((row) => row.id);
    await prisma.stockTransferItem.deleteMany({ where: { OR: [{ rm_id: { in: rms } }, { fg_id: { in: fgs } }] } });
    await prisma.rawMaterial.deleteMany({ where: { id: { in: rms } } });
    await prisma.finishGood.deleteMany({ where: { id: { in: fgs } } });
}
