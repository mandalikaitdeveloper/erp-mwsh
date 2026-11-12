import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import { FG_INCLUDE, mapFGResponse } from "../fg.service.js";
import { lockPairForFg } from "../../shared/pair-invariant.shared.js";
import { fgAlreadyPairedError, pairRmInTx, throwPairRmError, type PairFg, type PairRmAccess, type PairRmOutcome } from "../../shared/pair-rm.shared.js";
import { enqueueRMSheetSync } from "../../rm/sheet/sheet.queue.js";
import type { RequestFGPairedRmDTO, ResponseFGDTO } from "./paired-rm.schema.js";

export type PairedRmAccess = PairRmAccess;

export type PairedRmResult = PairRmOutcome & { fg: ResponseFGDTO; fg_code: string };

/** Links an existing RM or creates the RM from the FG for an existing FG, in one transaction (P1–P8). */
export const pair = async (
    fgSlug: string,
    data: RequestFGPairedRmDTO,
    actorEmail: string,
    access: PairedRmAccess,
): Promise<PairedRmResult> => {
    let result: PairedRmResult;
    try {
        result = await prisma.$transaction(async (tx) => {
            const [fg] = await tx.$queryRaw<PairFg[]>`
                SELECT fg.id, fg.code, fg.name, fg.unit_id, u.name AS unit_name
                FROM finish_goods fg LEFT JOIN units u ON u.id = fg.unit_id
                WHERE fg.slug = ${fgSlug} AND fg.deleted_at IS NULL
                FOR UPDATE OF fg`;
            if (!fg) throw new NotFoundError("Produk tidak ditemukan");
            // P13: the FG row first, then its paired RM, live or in Trash (P1).
            if (await lockPairForFg(tx, fg.id)) throw fgAlreadyPairedError();
            const outcome = await pairRmInTx(tx, fg, data, actorEmail, access);
            const saved = await tx.finishGood.findUniqueOrThrow({ where: { id: fg.id }, include: FG_INCLUDE });
            return { ...outcome, fg: mapFGResponse(saved), fg_code: fg.code };
        // The FG and RM row locks can wait for a recipe save, Prodev, or a PO approve (security F1).
        }, { maxWait: 5_000, timeout: 15_000 });
    } catch (err) {
        return throwPairRmError(err);
    }

    void enqueueRMSheetSync({ action: "upsert", rawMaterialId: result.rm_id });
    return result;
};
