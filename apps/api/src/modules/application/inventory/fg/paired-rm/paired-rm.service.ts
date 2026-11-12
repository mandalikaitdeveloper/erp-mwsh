import prisma from "../../../../../config/prisma.js";
import { ConflictError, NotFoundError, ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueErrorOn } from "../../../../../lib/prisma-errors.js";
import { FG_INCLUDE, mapFGResponse } from "../fg.service.js";
import { createRMWithParams } from "../../shared/rm-write.shared.js";
import { assertNotOpenProdevMember } from "../../shared/prodev-member.shared.js";
import { lockPairForFg, throwPairWriteError } from "../../shared/pair-invariant.shared.js";
import { enqueueRMSheetSync } from "../../rm/sheet/sheet.queue.js";
import {
    FG_ALREADY_PAIRED,
    PAIR_UNIT_MISMATCH,
    RM_ALREADY_PAIRED,
    RM_BARCODE_TAKEN,
    type RMBarcodeTakenDetailsDTO,
    type RequestFGPairedRmDTO,
    type ResponseFGDTO,
} from "./paired-rm.schema.js";

// The RM barcode limit of RequestRMSchema; create mode copies the FG code into it (FG README P4).
const RM_BARCODE_MAX_LENGTH = 50;

export type PairedRmAccess = { canReadRm: boolean };

export type PairedRmResult = {
    fg: ResponseFGDTO;
    fg_code: string;
    rm_id: string;
    rm_barcode: string | null;
    created: boolean;
    recipe_item_added: boolean;
};

type LockedFg = { id: string; code: string; name: string; unit_id: number | null; unit_name: string | null };
type LockedRm = { id: string; barcode: string | null; unit_id: number | null; is_others: boolean; paired_fg_id: string | null };

const fgAlreadyPaired = () => new ConflictError("Produk ini sudah punya RM pasangan", FG_ALREADY_PAIRED);
const rmAlreadyPaired = () => new ConflictError("RM ini sudah berpasangan dengan produk lain", RM_ALREADY_PAIRED);
const barcodeTaken = (details?: RMBarcodeTakenDetailsDTO) =>
    new ConflictError("Kode produk sudah dipakai sebagai barcode RM lain. Hubungkan RM itu.", RM_BARCODE_TAKEN, details);

/** Links an existing RM (P2) or creates the RM from the FG (P4, P5), then adds it to the recipe (P6, P7), in one transaction (P8). */
export const pair = async (
    fgSlug: string,
    data: RequestFGPairedRmDTO,
    actorEmail: string,
    access: PairedRmAccess,
): Promise<PairedRmResult> => {
    let result: Omit<PairedRmResult, "fg"> & { fg: ResponseFGDTO };
    try {
        result = await prisma.$transaction(async (tx) => {
            const [fg] = await tx.$queryRaw<LockedFg[]>`
                SELECT fg.id, fg.code, fg.name, fg.unit_id, u.name AS unit_name
                FROM finish_goods fg LEFT JOIN units u ON u.id = fg.unit_id
                WHERE fg.slug = ${fgSlug} AND fg.deleted_at IS NULL
                FOR UPDATE OF fg`;
            if (!fg) throw new NotFoundError("Produk tidak ditemukan");
            // P13: the FG row first, then its paired RM, live or in Trash (P1).
            if (await lockPairForFg(tx, fg.id)) throw fgAlreadyPaired();

            let rmId: string;
            let rmBarcode: string | null;
            let created = false;
            if (data.mode === "EXISTING") {
                const [rm] = await tx.$queryRaw<LockedRm[]>`
                    SELECT id, barcode, unit_id, is_others, paired_fg_id FROM raw_materials
                    WHERE slug = ${data.rm_slug} AND deleted_at IS NULL
                    FOR UPDATE`;
                if (!rm) throw new NotFoundError("RM tidak ditemukan");
                if (rm.is_others) throw new ValidationError("RM Others tidak bisa dipasangkan", undefined, 422);
                if (rm.paired_fg_id) throw rmAlreadyPaired();
                if (rm.unit_id === null || fg.unit_id === null || rm.unit_id !== fg.unit_id) {
                    throw new ValidationError("Unit RM harus sama dengan unit produk", undefined, 422, PAIR_UNIT_MISMATCH);
                }
                await tx.rawMaterial.update({ where: { id: rm.id }, data: { paired_fg_id: fg.id, updated_by: actorEmail } });
                rmId = rm.id;
                rmBarcode = rm.barcode;
            } else {
                if (fg.unit_id === null || fg.unit_name === null) throw new ValidationError("Isi unit produk dulu", undefined, 422);
                if (fg.code.length > RM_BARCODE_MAX_LENGTH) {
                    throw new ValidationError("Kode produk lebih dari 50 karakter; hubungkan RM yang ada", undefined, 422);
                }
                const taken = await tx.rawMaterial.findUnique({ where: { barcode: fg.code }, select: { slug: true, name: true, deleted_at: true } });
                if (taken) {
                    throw barcodeTaken(access.canReadRm ? { rm_slug: taken.slug, rm_name: taken.name, is_deleted: taken.deleted_at !== null } : undefined);
                }
                const rm = await createRMWithParams(tx, {
                    name: fg.name, unit: fg.unit_name, unit_id: fg.unit_id, barcode: fg.code, is_others: false, paired_fg_id: fg.id,
                }, actorEmail);
                rmId = rm.id;
                rmBarcode = fg.code;
                created = true;
            }

            const inRecipe = await tx.fGRecipeItem.count({ where: { fg_id: fg.id, rm_id: rmId } });
            if (inRecipe === 0) {
                await assertNotOpenProdevMember(tx, fg.id);
                await tx.fGRecipe.upsert({
                    where: { fg_id: fg.id },
                    create: { fg_id: fg.id, updated_by: actorEmail },
                    update: { updated_by: actorEmail },
                });
                await tx.fGRecipeItem.create({ data: { fg_id: fg.id, rm_id: rmId, quantity: 1, use_size_calc: false } });
            }

            const saved = await tx.finishGood.findUniqueOrThrow({ where: { id: fg.id }, include: FG_INCLUDE });
            return {
                fg: mapFGResponse(saved), fg_code: fg.code, rm_id: rmId, rm_barcode: rmBarcode, created, recipe_item_added: inRecipe === 0,
            };
        // The FG and RM row locks can wait for a recipe save, Prodev, or a PO approve (security F1).
        }, { maxWait: 5_000, timeout: 15_000 });
    } catch (err) {
        if (isPrismaUniqueErrorOn(err, "paired_fg_id")) throw rmAlreadyPaired();
        if (isPrismaUniqueErrorOn(err, "barcode")) throw barcodeTaken();
        return throwPairWriteError(err);
    }

    void enqueueRMSheetSync({ action: "upsert", rawMaterialId: result.rm_id });
    return result;
};
