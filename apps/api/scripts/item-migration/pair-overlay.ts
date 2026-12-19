import type { Prisma } from "@prisma/client";
import { sourceLookup } from "./blockers.js";
import { isOverlayKind, sanitizeEcho, type MappingRefusal, type MappingRow } from "./mapping-file.js";
import { setPairSetting } from "./pair-sql.js";

/**
 * The PAIR, UNIT, and OTHERS rows of the mapping file (data.md §3, Q34, Q36, Q37, Q42). They replace the data steps that the
 * rehearsal did in the old system, so the production data stays as it is until the cutover. The script never writes the
 * legacy tables: it reads them through this overlay.
 */
export type PairOverlay = {
    /** RM id → the FG id it joins (like `raw_materials.paired_fg_id`). */
    pairs: Map<string, string>;
    /** `FG:<id>` or `RM:<id>` → the unit id of a UNIT row. */
    units: Map<string, number>;
    /** FG ids whose item is not Others (OTHERS rows). */
    not_others: Set<string>;
    /** The valid rows, for the dry run and the report. */
    applied: Array<{ line: number; kind: string; source_code: string; value: string }>;
};

export const emptyOverlay = (): PairOverlay => ({ pairs: new Map(), units: new Map(), not_others: new Set(), applied: [] });

type Masters = {
    fgs: Array<{ id: string; code: string; unit_id: number | null; is_others: boolean }>;
    rms: Array<{ id: string; barcode: string | null; paired_fg_id: string | null; unit_id: number | null; is_others: boolean }>;
    units: Array<{ id: number; name: string }>;
};

type Db = Pick<Prisma.TransactionClient, "finishGood" | "rawMaterial" | "unit">;

const unitKey = (name: string): string => name.trim().toLowerCase();

/**
 * Checks each overlay row against the master rows, in the order PAIR, UNIT, PAIR unit check, OTHERS. Pure. A refused row names its line and
 * changes nothing; the run stops on any refusal. Each valid row resolves one open condition: PAIR the SKU collision of an RM barcode equal
 * to an FG code, UNIT a unit difference of a pair, OTHERS an Others FG whose RM is not Others.
 */
export function resolveOverlay(rows: readonly MappingRow[], masters: Masters): { overlay: PairOverlay; refusals: MappingRefusal[] } {
    const overlay = emptyOverlay();
    const refusals: MappingRefusal[] = [];
    const refuse = (row: MappingRow, reason: string): void => void refusals.push({ line: row.line, reason: sanitizeEcho(reason) });
    const sourceOf = sourceLookup(masters);
    const fgById = new Map(masters.fgs.map((fg) => [fg.id, fg] as const));
    const rmById = new Map(masters.rms.map((rm) => [rm.id, rm] as const));
    const fgByCode = new Map(masters.fgs.map((fg) => [fg.code.trim(), fg] as const));
    const unitsByName = new Map<string, number[]>();
    for (const unit of masters.units) unitsByName.set(unitKey(unit.name), [...(unitsByName.get(unitKey(unit.name)) ?? []), unit.id]);

    // The RM that joins an FG: a legacy pair or an accepted PAIR row. One RM per FG (BR2).
    const pairedRmOfFg = new Map<string, { rmId: string; line: number | null }>();
    for (const rm of masters.rms) if (rm.paired_fg_id !== null) pairedRmOfFg.set(rm.paired_fg_id, { rmId: rm.id, line: null });
    const fgOfRm = (rmId: string): string | null => rmById.get(rmId)?.paired_fg_id ?? overlay.pairs.get(rmId) ?? null;
    const accepted: Array<{ row: MappingRow; rmId: string; fgId: string }> = [];
    const valid = new Set<number>();

    for (const row of rows.filter((candidate) => candidate.kind === "PAIR")) {
        const source = sourceOf("RM", row.source_code);
        if (!source || source.kind !== "RM") { refuse(row, `Sumber RM ${row.source_code} tidak ditemukan`); continue; }
        const fg = fgByCode.get(row.value);
        if (!fg) { refuse(row, `FG ${row.value} tidak ditemukan`); continue; }
        const rm = source.rm;
        if (rm.paired_fg_id !== null) { refuse(row, "RM sudah berpasangan di data lama, baris ini tidak menyelesaikan satu blocker yang terbuka"); continue; }
        if (rm.is_others) { refuse(row, "RM adalah Others, tidak bisa dipasangkan dengan FG"); continue; }
        if ((rm.barcode?.trim() ?? "") !== fg.code.trim()) { refuse(row, `Barcode RM harus sama dengan kode FG ${fg.code.trim()}`); continue; }
        const earlier = pairedRmOfFg.get(fg.id);
        if (earlier) { refuse(row, `FG ${fg.code.trim()} sudah punya RM pasangan${earlier.line === null ? " di data lama" : ` (baris ${earlier.line})`}`); continue; }
        overlay.pairs.set(rm.id, fg.id);
        pairedRmOfFg.set(fg.id, { rmId: rm.id, line: row.line });
        accepted.push({ row, rmId: rm.id, fgId: fg.id });
        valid.add(row.line);
    }

    const effectiveUnit = (key: string, own: number | null): number | null => overlay.units.get(key) ?? own;
    const unitRows: Array<{ row: (typeof rows)[number]; sourceKey: string; partnerKey: string; partnerUnit: number | null }> = [];
    for (const row of rows.filter((candidate) => candidate.kind === "UNIT")) {
        const source = sourceOf(row.source_type, row.source_code);
        if (!source) { refuse(row, `Sumber ${row.source_type} ${row.source_code} tidak ditemukan`); continue; }
        const ids = unitsByName.get(unitKey(row.value)) ?? [];
        if (ids.length === 0) { refuse(row, `Unit ${row.value} tidak ditemukan`); continue; }
        if (ids.length > 1) { refuse(row, `Nama unit ${row.value} dipakai lebih dari satu unit`); continue; }
        const partner = source.kind === "FG"
            ? (pairedRmOfFg.has(source.fg.id) ? rmById.get(pairedRmOfFg.get(source.fg.id)!.rmId) : undefined)
            : (fgOfRm(source.rm.id) ? fgById.get(fgOfRm(source.rm.id)!) : undefined);
        if (!partner) { refuse(row, "UNIT hanya berlaku untuk FG atau RM yang berpasangan; baris ini tidak menyelesaikan satu kondisi yang terbuka"); continue; }
        const sourceUnit = source.kind === "FG" ? source.fg.unit_id : source.rm.unit_id;
        const sourceKey = source.kind === "FG" ? `FG:${source.fg.id}` : `RM:${source.rm.id}`;
        const partnerKey = source.kind === "FG" ? `RM:${partner.id}` : `FG:${partner.id}`;
        // CODE review T30 r1: each row resolves one open condition, judged on the effective units after the earlier rows.
        // A second row for the same source and kind is refused earlier by the mapping file parser ("Baris ganda").
        if (effectiveUnit(partnerKey, partner.unit_id) === effectiveUnit(sourceKey, sourceUnit)) { refuse(row, "Unit FG dan RM pasangannya sudah sama; baris ini tidak menyelesaikan satu kondisi yang terbuka"); continue; }
        if (ids[0] === sourceUnit) { refuse(row, "VALUE sama dengan unit sumber saat ini"); continue; }
        overlay.units.set(sourceKey, ids[0]!);
        unitRows.push({ row, sourceKey, partnerKey, partnerUnit: partner.unit_id });
        valid.add(row.line);
    }
    // A UNIT row must leave its pair with one unit: a value that the partner does not reach (directly or by its own row) is refused.
    for (const { row, sourceKey, partnerKey, partnerUnit } of unitRows) {
        if (overlay.units.get(sourceKey) !== effectiveUnit(partnerKey, partnerUnit)) {
            refuse(row, "VALUE tidak menyamakan unit FG dan RM pasangannya; baris ini tidak menyelesaikan satu kondisi yang terbuka");
            valid.delete(row.line);
        }
    }
    for (const { row, sourceKey } of unitRows) if (!valid.has(row.line)) overlay.units.delete(sourceKey);

    // A PAIR row needs equal units, after the UNIT rows (the trigger fg_rm_pair_invariant of the old system).
    for (const { row, rmId, fgId } of accepted) {
        const rmUnit = effectiveUnit(`RM:${rmId}`, rmById.get(rmId)!.unit_id);
        const fgUnit = effectiveUnit(`FG:${fgId}`, fgById.get(fgId)!.unit_id);
        if (rmUnit !== fgUnit) {
            refuse(row, "Unit RM dan FG berbeda; tambahkan baris UNIT yang menyamakannya");
            overlay.pairs.delete(rmId);
            pairedRmOfFg.delete(fgId);
            valid.delete(row.line);
        }
    }

    for (const row of rows.filter((candidate) => candidate.kind === "OTHERS")) {
        const source = sourceOf("FG", row.source_code);
        if (!source || source.kind !== "FG") { refuse(row, `Sumber FG ${row.source_code} tidak ditemukan`); continue; }
        if (!source.fg.is_others) { refuse(row, "FG bukan Others; baris ini tidak menyelesaikan satu kondisi yang terbuka"); continue; }
        const rm = pairedRmOfFg.has(source.fg.id) ? rmById.get(pairedRmOfFg.get(source.fg.id)!.rmId) : undefined;
        if (!rm) { refuse(row, "OTHERS hanya berlaku untuk FG yang berpasangan dengan RM"); continue; }
        if (rm.is_others) { refuse(row, "RM pasangan juga Others; baris ini tidak menyelesaikan satu kondisi yang terbuka"); continue; }
        overlay.not_others.add(source.fg.id);
        valid.add(row.line);
    }

    overlay.applied = rows.filter((row) => valid.has(row.line) && isOverlayKind(row.kind))
        .map((row) => ({ line: row.line, kind: row.kind, source_code: row.source_code, value: row.value }));
    return { overlay, refusals };
}

/**
 * Reads the master rows, resolves the overlay rows, and sets the pair setting for the rest of the transaction (`pair-sql.ts`).
 * It reads the masters only when a PAIR, UNIT, or OTHERS row exists, so a run without such a row is unchanged. Call it before
 * the preconditions: they read paired RM rows too.
 */
export async function prepareOverlay(tx: Db & Pick<Prisma.TransactionClient, "$executeRaw">, rows: readonly MappingRow[]): Promise<{ overlay: PairOverlay; refusals: MappingRefusal[] }> {
    const wanted = rows.filter((row) => isOverlayKind(row.kind));
    if (wanted.length === 0) return { overlay: emptyOverlay(), refusals: [] };
    const masters: Masters = {
        fgs: await tx.finishGood.findMany({ select: { id: true, code: true, unit_id: true, is_others: true } }),
        rms: await tx.rawMaterial.findMany({ select: { id: true, barcode: true, paired_fg_id: true, unit_id: true, is_others: true } }),
        units: await tx.unit.findMany({ select: { id: true, name: true } }),
    };
    const resolved = resolveOverlay(wanted, masters);
    await setPairSetting(tx, resolved.overlay.pairs);
    return resolved;
}

export function formatAppliedOverlay(overlay: PairOverlay): string[] {
    if (overlay.applied.length === 0) return [];
    return [
        `Baris mapping PAIR/UNIT/OTHERS yang dipakai: ${overlay.applied.length} (data lama tidak diubah)`,
        ...overlay.applied.map((row) => `  - baris ${row.line}: ${row.kind} ${row.source_code} ${row.value}`),
    ];
}
