import prisma from "../../../../config/prisma.js";
import type { RequestUser } from "../../../../types/index.js";
import { myTasksWhere } from "../transfer/internal/transfer-next-steps.shared.js";
import { scopeOfActor, transferScopeWhere } from "../transfer/internal/transfer.shared.js";
import { jakartaToday, opnameMyTasksWhere } from "../stock-opname/stock-opname.shared.js";
import { resolveWarehouseScope } from "../warehouse.shared.js";
import type { ResponseWarehouseMyTasksCountDTO } from "./my-tasks.schema.js";

// Badge count of "Perlu Tindakan Saya" (BR17, AB3; api.md C8). Each count is the total of the same actor's tab:
// it reads the same `where` as the list filter (N3), so the two cannot drift apart.

/** Which counts the actor may see: a key of the feature (transfer or opname read), or a system position. */
export type MyTasksInclude = { transfer: boolean; opname: boolean };

/** Transfers: the base scope of the list (BR31) combined with the `status_group=my_tasks` filter. */
const transferCount = async (actor: RequestUser): Promise<number> => {
    const myTasks = await myTasksWhere(prisma, actor);
    return prisma.stockTransfer.count({ where: { AND: [transferScopeWhere(scopeOfActor(actor)), myTasks] } });
};

/** Stock opname: the Warehouse scope and the `view=my_tasks` filter, which already holds the scope. */
const opnameCount = (actor: RequestUser): Promise<number> => {
    const { today } = jakartaToday();
    return prisma.stockOpname.count({ where: opnameMyTasksWhere(actor, resolveWarehouseScope(actor), today) });
};

/** The counts the actor may see. A count the actor may not see is left out of the body, not set to 0. */
export const myTasksCount = async (actor: RequestUser, include: MyTasksInclude): Promise<ResponseWarehouseMyTasksCountDTO> => {
    const [transfer, opname] = await Promise.all([
        include.transfer ? transferCount(actor) : undefined,
        include.opname ? opnameCount(actor) : undefined,
    ]);
    return {
        ...(transfer !== undefined && { transfer }),
        ...(opname !== undefined && { opname }),
    };
};
