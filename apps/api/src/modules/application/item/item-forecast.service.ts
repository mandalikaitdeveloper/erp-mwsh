import type { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import type { ForecastConfigSnapshotDTO } from "@erp/shared/forecast/settings/history.schema";
import { ForecastConfigSnapshotSchema } from "@erp/shared/forecast/settings/history.schema";
import {
    FORECAST_LEAD_TIME_DEFAULT,
    FORECAST_SAFETY_PERCENTAGE_DEFAULT,
    FORECAST_Z_VALUE_DEFAULT,
    type RequestItemForecastChangeDTO,
    type RequestItemForecastDTO,
    type ResponseItemDTO,
} from "@erp/shared/item/item.schema";
import { ConflictError, ValidationError } from "../../../lib/errors.js";
import { userHasPerm } from "../../../lib/validator.js";
import type { RequestUser } from "../../../types/index.js";

// S8 BR6, BR7, BR12: the Forecast Group and the forecast parameters of an FG item (flow.md → Forecast Group on the FG item).
// The group rules are the ones of the old FG master, keyed by `item_id`: the version fence is `updateMany where {id, version}`,
// an item in another group is a 409, and a history row names each changed group. Settings keeps its own copy of the
// group save (no cross-feature service import).

export const ITEM_FORECAST_INCLUDE = {
    forecast_params: { include: { forecast_group: { select: { id: true, name: true } } } },
} satisfies Prisma.ItemInclude;

type ForecastParamRow = Prisma.FinishGoodForecastParamGetPayload<{ include: { forecast_group: { select: { id: true; name: true } } } }>;

/** The `forecast` of an FG item response. An FG item without a parameter row shows the defaults a save would write. */
export const mapItemForecast = (rows: ForecastParamRow[]): NonNullable<ResponseItemDTO["forecast"]> => {
    const row = rows[0];
    return {
        group: row?.forecast_group ? { id: row.forecast_group.id, name: row.forecast_group.name, role: row.forecast_role } : null,
        z_value: row?.z_value == null ? FORECAST_Z_VALUE_DEFAULT : Number(row.z_value),
        lead_time: row?.lead_time ?? FORECAST_LEAD_TIME_DEFAULT,
        safety_percentage: row ? Number(row.safety_percentage) : FORECAST_SAFETY_PERCENTAGE_DEFAULT,
    };
};

/** BR12, AB1: the actor may set a group or a forecast parameter: `forecast:read` and `forecast:settings`, next to the route key. */
export const hasForecastAccess = (user: RequestUser | undefined): boolean =>
    userHasPerm(user, PERMISSIONS.forecast.read) && userHasPerm(user, PERMISSIONS.forecast.settingsManage);

/** True when a save body holds a forecast field. Such a save needs `forecast:read` and `forecast:settings` (BR12, AB1). */
export const createSetsForecast = (data: { forecast?: unknown }): boolean => data.forecast !== undefined;
export const updateSetsForecast = (
    data: { forecast_change?: unknown; z_value?: unknown; lead_time?: unknown; safety_percentage?: unknown },
): boolean =>
    data.forecast_change !== undefined || data.z_value !== undefined || data.lead_time !== undefined || data.safety_percentage !== undefined;

const groupError = (message: string, path: string[]): ValidationError =>
    new ValidationError("Validasi gagal", [{ code: "custom", path, message }]);
const GROUP_VERSION_MESSAGE = "Versi grup forecast sudah berubah. Muat ulang grup lalu coba lagi.";
const MEMBERSHIP_CHANGED_MESSAGE = "Keanggotaan grup item sudah berubah. Muat ulang item lalu coba lagi.";
const NOT_ELIGIBLE_MESSAGE = "Hanya item FG berstatus ACTIVE yang dapat menjadi anggota grup";

type GroupSnapshotSource = {
    name: string;
    version: number;
    members: Array<{
        item_id: string | null;
        forecast_role: ForecastParamRow["forecast_role"];
        reference_distribution_percentage: Prisma.Decimal | null;
        distribution_percentage: Prisma.Decimal;
        safety_percentage: Prisma.Decimal;
        item: { sku: string; name: string } | null;
    }>;
};

const SNAPSHOT_INCLUDE = {
    members: {
        where: { item_id: { not: null } },
        include: { item: { select: { sku: true, name: true } } },
        orderBy: { item: { sku: "asc" } },
    },
} satisfies Prisma.ForecastGroupInclude;

const toSnapshot = (group: GroupSnapshotSource, version = group.version): ForecastConfigSnapshotDTO =>
    ForecastConfigSnapshotSchema.parse({
        kind: "GROUP",
        name: group.name,
        version,
        members: group.members.map((member) => ({
            item_id: member.item_id ?? "",
            sku: member.item?.sku ?? "",
            name: member.item?.name ?? "",
            role: member.forecast_role,
            reference_distribution_percentage: member.reference_distribution_percentage === null ? null : Number(member.reference_distribution_percentage),
            distribution_percentage: Number(member.distribution_percentage),
            safety_percentage: Number(member.safety_percentage),
        })),
    });

/** Read one group as a history snapshot. `version` names the version the snapshot shows (the one before a bump). */
export const readGroupSnapshot = async (
    tx: Prisma.TransactionClient,
    groupId: string,
    version?: number,
): Promise<ForecastConfigSnapshotDTO> =>
    toSnapshot(await tx.forecastGroup.findUniqueOrThrow({ where: { id: groupId }, include: SNAPSHOT_INCLUDE }), version);

export const writeGroupHistory = (
    tx: Prisma.TransactionClient,
    groupId: string,
    actorEmail: string,
    before: ForecastConfigSnapshotDTO,
    after: ForecastConfigSnapshotDTO,
    reason: string,
) =>
    tx.forecastConfigHistory.create({
        data: { entity_type: "GROUP", entity_id: groupId, group_id: groupId, action: "UPDATE", actor_email: actorEmail, before, after, reason },
    });

/**
 * Version fence of one group: `updateMany where {id, version}` is the lock. A missing group is a field error, a
 * changed version is a 409 (BR7). Returns the snapshot of the group as the screen loaded it.
 */
const fenceGroup = async (
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    actorEmail: string,
    path: string[],
): Promise<ForecastConfigSnapshotDTO> => {
    const exists = await tx.forecastGroup.findUnique({ where: { id }, select: { id: true } });
    if (!exists) throw groupError("Grup forecast tidak ditemukan", path);
    const locked = await tx.forecastGroup.updateMany({
        where: { id, version },
        data: { version: { increment: 1 }, updated_by: actorEmail },
    });
    if (locked.count !== 1) throw new ConflictError(GROUP_VERSION_MESSAGE, "STALE_VERSION");
    return readGroupSnapshot(tx, id, version);
};

const scalarsOf = (source: { z_value?: number | undefined; lead_time?: number | undefined; safety_percentage?: number | undefined }) => ({
    ...(source.z_value !== undefined && { z_value: source.z_value }),
    ...(source.lead_time !== undefined && { lead_time: source.lead_time }),
    ...(source.safety_percentage !== undefined && { safety_percentage: source.safety_percentage }),
});

/** The group the change takes the item out of or puts it in, with the snapshots read before the writes (the old FG order). */
export type PreparedForecastChange = {
    expectedGroupId: string | null;
    next: NonNullable<RequestItemForecastChangeDTO["next"]> | null;
    before: Map<string, ForecastConfigSnapshotDTO>;
};

/**
 * Step 1 of an edit that sends `forecast_change`: it runs BEFORE the item row lock, like the group save of Settings, so the
 * two writers take the group first. Each group of the change is fenced once, in id order. An unchanged membership
 * (same group, same role) fences nothing; `applyForecastChange` still checks the stored group.
 */
export const prepareForecastChange = async (
    tx: Prisma.TransactionClient,
    change: RequestItemForecastChangeDTO,
    actorEmail: string,
): Promise<PreparedForecastChange> => {
    const versions = new Map<string, { version: number; path: string[] }>();
    if (change.current) versions.set(change.current.id, { version: change.current.version, path: ["forecast_change", "current", "id"] });
    if (change.next && !versions.has(change.next.id)) {
        versions.set(change.next.id, { version: change.next.version, path: ["forecast_change", "next", "id"] });
    }
    const before = new Map<string, ForecastConfigSnapshotDTO>();
    for (const id of [...versions.keys()].sort()) {
        const { version, path } = versions.get(id)!;
        before.set(id, await fenceGroup(tx, id, version, actorEmail, path));
    }
    return { expectedGroupId: change.current?.id ?? null, next: change.next ?? null, before };
};

type ItemForRow = { id: string; status: string };

const ensureForecastParam = (tx: Prisma.TransactionClient, itemId: string) =>
    tx.finishGoodForecastParam.upsert({
        where: { item_id: itemId },
        update: {},
        create: { item_id: itemId, item_type: "FG" },
    });

type StoredForecastParam = Pick<Prisma.FinishGoodForecastParamGetPayload<object>, "reference_distribution_percentage" | "distribution_percentage">;

const moveForecastMembership = (
    tx: Prisma.TransactionClient,
    itemId: string,
    expectedGroupId: string | null,
    next: PreparedForecastChange["next"],
    param: StoredForecastParam,
) =>
    tx.finishGoodForecastParam.updateMany({
        where: { item_id: itemId, forecast_group_id: expectedGroupId },
        data: {
            forecast_group_id: next?.id ?? null,
            forecast_role: next?.role ?? null,
            ...(next && { reference_distribution_percentage: param.reference_distribution_percentage ?? param.distribution_percentage }),
        },
    });

/**
 * Step 2, after the item row lock: check the stored group against `current`, check the item is eligible for a new group,
 * move the item, and write one history row per fenced group (BR7). A stored group that is not `current` is a 409.
 */
export const applyForecastChange = async (
    tx: Prisma.TransactionClient,
    item: ItemForRow,
    prepared: PreparedForecastChange,
    actorEmail: string,
): Promise<void> => {
    const { expectedGroupId, next, before } = prepared;
    const param = await ensureForecastParam(tx, item.id);
    if ((param.forecast_group_id ?? null) !== expectedGroupId) throw new ConflictError(MEMBERSHIP_CHANGED_MESSAGE, "CONFLICT");
    if (next && expectedGroupId !== next.id && item.status !== "ACTIVE") {
        throw groupError(NOT_ELIGIBLE_MESSAGE, ["forecast_change", "next", "id"]);
    }
    const moved = await moveForecastMembership(tx, item.id, expectedGroupId, next, param);
    if (moved.count !== 1) throw new ConflictError(MEMBERSHIP_CHANGED_MESSAGE, "CONFLICT");
    for (const [groupId, snapshot] of before) {
        await writeGroupHistory(tx, groupId, actorEmail, snapshot, await readGroupSnapshot(tx, groupId), "Grouping diubah melalui Edit item FG");
    }
};

/** The edit writes the parameter row for `z_value`, `lead_time`, and `safety_percentage` (BR6). Omitted fields keep the stored value. */
export const writeForecastScalars = async (
    tx: Prisma.TransactionClient,
    itemId: string,
    source: { z_value?: number | undefined; lead_time?: number | undefined; safety_percentage?: number | undefined },
): Promise<void> => {
    const scalars = scalarsOf(source);
    await tx.finishGoodForecastParam.upsert({
        where: { item_id: itemId },
        update: scalars,
        create: { item_id: itemId, item_type: "FG", ...scalars },
    });
};

const createForecastParam = (tx: Prisma.TransactionClient, itemId: string, forecast: RequestItemForecastDTO | undefined) =>
    tx.finishGoodForecastParam.create({
        data: {
            item_id: itemId,
            item_type: "FG",
            z_value: forecast?.z_value ?? FORECAST_Z_VALUE_DEFAULT,
            lead_time: forecast?.lead_time ?? FORECAST_LEAD_TIME_DEFAULT,
            safety_percentage: forecast?.safety_percentage ?? FORECAST_SAFETY_PERCENTAGE_DEFAULT,
        },
    });

const joinForecastGroup = (tx: Prisma.TransactionClient, itemId: string, group: NonNullable<RequestItemForecastDTO["group"]>) =>
    tx.finishGoodForecastParam.update({
        where: { item_id: itemId },
        data: { forecast_group_id: group.id, forecast_role: group.role, reference_distribution_percentage: 0 },
    });

/**
 * Create: the parameter row is always written, with the defaults when the body has no `forecast` (AC19b). A group in the
 * body is fenced by its version and the new item joins it, with one history row (AC16).
 */
export const writeForecastOnCreate = async (
    tx: Prisma.TransactionClient,
    item: ItemForRow,
    forecast: RequestItemForecastDTO | undefined,
    actorEmail: string,
): Promise<void> => {
    await createForecastParam(tx, item.id, forecast);
    const group = forecast?.group;
    if (!group) return;
    if (item.status !== "ACTIVE") throw groupError(NOT_ELIGIBLE_MESSAGE, ["forecast", "group", "id"]);
    const before = await fenceGroup(tx, group.id, group.version, actorEmail, ["forecast", "group", "id"]);
    await joinForecastGroup(tx, item.id, group);
    await writeGroupHistory(tx, group.id, actorEmail, before, await readGroupSnapshot(tx, group.id), "Item FG ditambahkan melalui Builder");
};

export const describeItemForecast = (
    sku: string,
    forecast: NonNullable<ResponseItemDTO["forecast"]>,
): string =>
    `Forecast ${JSON.stringify(sku)}: group ${forecast.group ? JSON.stringify(forecast.group.name) : "-"}, z ${forecast.z_value}, lead time ${forecast.lead_time}, safety ${forecast.safety_percentage}`;
