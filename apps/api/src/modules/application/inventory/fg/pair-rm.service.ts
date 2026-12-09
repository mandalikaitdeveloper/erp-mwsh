import type { Prisma } from "@prisma/client";
import {
    FG_ALREADY_PAIRED,
    PAIR_UNIT_MISMATCH,
    RM_ALREADY_PAIRED,
    RM_BARCODE_TAKEN,
    type RMBarcodeTakenDetailsDTO,
    type RequestFGPairedRmDTO,
} from "@erp/shared/inventory/fg/fg.schema";
import { ConflictError, NotFoundError, ValidationError } from "../../../../lib/errors.js";
import { isPrismaUniqueErrorOn } from "../../../../lib/prisma-errors.js";
import { createRMWithParams } from "../rm/rm-write.service.js";
import { assertNotOpenProdevMember } from "./prodev-member.service.js";
import { throwPairWriteError } from "../inventory-pair.service.js";

// FG paired RM link (docs/modules/inventory/fg/README.md P2–P8): one code path for
// `POST /inventory/fg/:slug/paired-rm` and the pair at create (PC1, PC2).

// The RM barcode limit of RequestRMSchema; create mode copies the FG code into it (P4).
const RM_BARCODE_MAX_LENGTH = 50;

export type PairRmAccess = { canReadRm: boolean };

/** The FG row the caller locked (P13), with its unit. */
export type PairFg = { id: string; code: string; name: string; unit_id: number | null; unit_name: string | null };

export type PairRmOutcome = { rm_id: string; rm_barcode: string | null; created: boolean; recipe_item_added: boolean };

type LockedRm = { id: string; barcode: string | null; unit_id: number | null; is_others: boolean; paired_fg_id: string | null };

export const fgAlreadyPairedError = () => new ConflictError("Produk ini sudah punya RM pasangan", FG_ALREADY_PAIRED);
const rmAlreadyPaired = () => new ConflictError("RM ini sudah berpasangan dengan produk lain", RM_ALREADY_PAIRED);
const barcodeTaken = (details?: RMBarcodeTakenDetailsDTO) =>
    new ConflictError("Kode produk sudah dipakai sebagai barcode RM lain. Hubungkan RM itu.", RM_BARCODE_TAKEN, details);

/**
 * Links an existing RM (P2) or creates the RM from the FG (P4, P5), then adds it to the recipe (P6, P7).
 * The caller holds the FG row lock and has checked P1; this locks the RM row after it (P13).
 */
export const pairRmInTx = async (
    db: Prisma.TransactionClient,
    fg: PairFg,
    data: RequestFGPairedRmDTO,
    actorEmail: string,
    access: PairRmAccess,
): Promise<PairRmOutcome> => {
    let rmId: string;
    let rmBarcode: string | null;
    let created = false;
    if (data.mode === "EXISTING") {
        const [rm] = await db.$queryRaw<LockedRm[]>`
            SELECT id, barcode, unit_id, is_others, paired_fg_id FROM raw_materials
            WHERE slug = ${data.rm_slug} AND deleted_at IS NULL
            FOR UPDATE`;
        if (!rm) throw new NotFoundError("RM tidak ditemukan");
        if (rm.is_others) throw new ValidationError("RM Others tidak bisa dipasangkan", undefined, 422);
        if (rm.paired_fg_id) throw rmAlreadyPaired();
        if (rm.unit_id === null || fg.unit_id === null || rm.unit_id !== fg.unit_id) {
            throw new ValidationError("Unit RM harus sama dengan unit produk", undefined, 422, PAIR_UNIT_MISMATCH);
        }
        await db.rawMaterial.update({ where: { id: rm.id }, data: { paired_fg_id: fg.id, updated_by: actorEmail } });
        rmId = rm.id;
        rmBarcode = rm.barcode;
    } else {
        if (fg.unit_id === null || fg.unit_name === null) throw new ValidationError("Isi unit produk dulu", undefined, 422);
        if (fg.code.length > RM_BARCODE_MAX_LENGTH) {
            throw new ValidationError("Kode produk lebih dari 50 karakter; hubungkan RM yang ada", undefined, 422);
        }
        const taken = await db.rawMaterial.findUnique({ where: { barcode: fg.code }, select: { slug: true, name: true, deleted_at: true } });
        if (taken) {
            throw barcodeTaken(access.canReadRm ? { rm_slug: taken.slug, rm_name: taken.name, is_deleted: taken.deleted_at !== null } : undefined);
        }
        const rm = await createRMWithParams(db, {
            name: fg.name, unit: fg.unit_name, unit_id: fg.unit_id, barcode: fg.code, is_others: false, paired_fg_id: fg.id,
        }, actorEmail);
        rmId = rm.id;
        rmBarcode = fg.code;
        created = true;
    }

    const inRecipe = await db.fGRecipeItem.count({ where: { fg_id: fg.id, rm_id: rmId } });
    if (inRecipe === 0) {
        await assertNotOpenProdevMember(db, fg.id);
        await db.fGRecipe.upsert({
            where: { fg_id: fg.id },
            create: { fg_id: fg.id, updated_by: actorEmail },
            update: { updated_by: actorEmail },
        });
        await db.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rmId, quantity: 1, use_size_calc: false } });
    }
    return { rm_id: rmId, rm_barcode: rmBarcode, created, recipe_item_added: inRecipe === 0 };
};

/** Throws a pair write failure as the pair route answers it: a P2002 race as 409, then P10 and P14 (`throwPairWriteError`). */
export const throwPairRmError = (err: unknown): never => {
    if (isPrismaUniqueErrorOn(err, "paired_fg_id")) throw rmAlreadyPaired();
    if (isPrismaUniqueErrorOn(err, "barcode")) throw barcodeTaken();
    return throwPairWriteError(err);
};
