import type { Prisma } from "@prisma/client";
import type { RequestForecastGroupAssignmentDTO } from "@erp/shared/forecast/settings/group.schema";
import { ForecastConfigSnapshotSchema } from "@erp/shared/forecast/settings/history.schema";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import { ConflictError, ValidationError, NotFoundError } from "../../../../lib/errors.js";

const include = { members: { include: { fg: true } } } satisfies Prisma.ForecastGroupInclude;
type Group = Prisma.ForecastGroupGetPayload<{ include: typeof include }>;

const snapshot = (group: Group, version = group.version) => {
    const slugs = new Map(group.members.map((member) => [member.fg_id, member.fg.slug]));
    return ForecastConfigSnapshotSchema.parse({
        kind: "GROUP", name: group.name, version,
        members: group.members.map((member) => ({
            fg_slug: member.fg.slug,
            fg_code: member.fg.code,
            fg_name: member.fg.name,
            role: member.forecast_role,
            mirror_source_fg_slug: member.mirror_source_fg_id ? slugs.get(member.mirror_source_fg_id) ?? null : null,
            reference_distribution_percentage: member.reference_distribution_percentage === null ? null : Number(member.reference_distribution_percentage),
            distribution_percentage: Number(member.distribution_percentage),
            safety_percentage: Number(member.safety_percentage),
        })),
    });
};

export async function assignForecastGroup(
    tx: Prisma.TransactionClient,
    fgId: string,
    assignment: RequestForecastGroupAssignmentDTO,
    actorEmail: string,
    path: string[] = ["forecast_group"],
): Promise<void> {
    const fail = (message: string, field = "id"): never => {
        throw new ValidationError(message, [{ path: [...path, field], message }], 400);
    };
    const group = await tx.forecastGroup.findUnique({ where: { id: assignment.id } });
    if (!group) fail("Grup forecast tidak ditemukan");
    // Acquire the aggregate write lock before reading member snapshots. This
    // shares the version fence used by Forecast Settings aggregate saves.
    const updated = await tx.forecastGroup.updateMany({
        where: { id: assignment.id, version: assignment.version },
        data: { version: { increment: 1 }, updated_by: actorEmail },
    });
    if (updated.count !== 1) throw new ConflictError("Forecast group version sudah berubah. Muat ulang grup lalu coba lagi.");
    const before = await tx.forecastGroup.findUniqueOrThrow({ where: { id: assignment.id }, include });
    const param = await tx.finishGoodForecastParam.findUniqueOrThrow({ where: { fg_id: fgId }, include: { fg: true } });
    if (param.fg.deleted_at !== null || !["ACTIVE", "FAVOURITE"].includes(param.fg.status)) fail("Finish Good tidak eligible untuk group");
    const source = assignment.mirror_source_fg_slug
        ? before.members.find((member) => member.fg.slug === assignment.mirror_source_fg_slug)
        : undefined;
    if (assignment.mirror_source_fg_slug && (!source || source.fg_id === fgId || assignment.role !== "MIRROR")) {
        fail("Mirror source harus anggota group yang sama", "mirror_source_fg_slug");
    }
    await tx.finishGoodForecastParam.update({
        where: { fg_id: fgId },
        data: {
            forecast_group_id: assignment.id,
            forecast_role: assignment.role,
            mirror_source_fg_id: source?.fg_id ?? null,
            reference_distribution_percentage: param.reference_distribution_percentage ?? param.distribution_percentage,
        },
    });
    const after = await tx.forecastGroup.findUniqueOrThrow({ where: { id: assignment.id }, include });
    await tx.forecastConfigHistory.create({ data: {
        entity_type: "GROUP", entity_id: assignment.id, group_id: assignment.id,
        action: "UPDATE", actor_email: actorEmail,
        before: snapshot(before, assignment.version), after: snapshot(after),
        reason: "FG ditambahkan melalui Create FG",
    } });
}

// Edit FG uses the same aggregate version fence as Settings. The prepared
// snapshots must precede product writes, so history retains the old FG labels.
type PreparedGroupingChange = {
    fgId: string;
    expectedGroupId: string | null;
    before: Group[];
    next: RequestFGGroupingChangeDTO["next"];
};

export async function prepareForecastGroupChange(
    tx: Prisma.TransactionClient,
    slug: string,
    change: RequestFGGroupingChangeDTO,
    actorEmail: string,
): Promise<PreparedGroupingChange> {
    const fg = await tx.finishGood.findUnique({ where: { slug }, include: { forecast_param: true } });
    if (!fg) throw new NotFoundError("Finish Good tidak ditemukan");
    const expectedGroupId = change.current?.id ?? null;
    if ((fg.forecast_param?.forecast_group_id ?? null) !== expectedGroupId) {
        throw new ConflictError("Keanggotaan FG sudah berubah. Muat ulang FG lalu coba lagi.");
    }
    const versions = new Map<string, number>();
    if (change.current) versions.set(change.current.id, change.current.version);
    if (change.next) {
        if (versions.has(change.next.id) && versions.get(change.next.id) !== change.next.version) {
            throw new ConflictError("Forecast group version tidak konsisten. Muat ulang grup lalu coba lagi.");
        }
        versions.set(change.next.id, change.next.version);
    }
    const before: Group[] = [];
    for (const id of [...versions.keys()].sort()) {
        const originalVersion = versions.get(id)!;
        const exists = await tx.forecastGroup.findUnique({ where: { id }, select: { id: true } });
        if (!exists) groupingValidation("Grup forecast tidak ditemukan", [change.next?.id === id ? "next" : "current", "id"]);
        const locked = await tx.forecastGroup.updateMany({
            where: { id, version: originalVersion },
            data: { version: { increment: 1 }, updated_by: actorEmail },
        });
        if (locked.count !== 1) throw new ConflictError("Forecast group version sudah berubah. Muat ulang grup lalu coba lagi.");
        const group = await tx.forecastGroup.findUniqueOrThrow({ where: { id }, include });
        before.push({ ...group, version: originalVersion });
    }
    return { fgId: fg.id, expectedGroupId, before, next: change.next };
}

const groupingValidation = (message: string, path: string[]): never => {
    throw new ValidationError(message, [{ path: ["forecast_group_change", ...path], message }], 400);
};

export async function applyForecastGroupChange(
    tx: Prisma.TransactionClient,
    prepared: PreparedGroupingChange,
    actorEmail: string,
): Promise<void> {
    const { fgId, expectedGroupId, before, next } = prepared;
    if (expectedGroupId !== (next?.id ?? null)) {
        const current = before.find(group => group.id === expectedGroupId);
        if (current?.members.some(member => member.fg_id !== fgId && member.mirror_source_fg_id === fgId)) {
            groupingValidation("FG masih digunakan sebagai mirror source anggota lain", ["current", "id"]);
        }
    }
    let sourceId: string | null = null;
    if (next) {
        const fg = await tx.finishGood.findUniqueOrThrow({ where: { id: fgId } });
        if (expectedGroupId !== next.id && (fg.deleted_at !== null || !["ACTIVE", "FAVOURITE"].includes(fg.status))) {
            groupingValidation("Finish Good tidak eligible untuk group", ["next", "id"]);
        }
        const target = before.find(group => group.id === next.id)!;
        const source = next.mirror_source_fg_slug
            ? target.members.find(member => member.fg.slug === next.mirror_source_fg_slug)
            : undefined;
        if (next.mirror_source_fg_slug && (!source || source.fg_id === fgId || next.role !== "MIRROR")) {
            groupingValidation("Mirror source harus anggota group yang sama dan bukan FG sendiri", ["next", "mirror_source_fg_slug"]);
        }
        sourceId = source?.fg_id ?? null;
        const edges = new Map(target.members.filter(member => member.fg_id !== fgId).map(member => [member.fg_id, member.mirror_source_fg_id]));
        edges.set(fgId, sourceId);
        for (const start of edges.keys()) {
            const seen = new Set<string>();
            let node: string | null = start;
            while (node !== null && edges.has(node)) {
                if (seen.has(node)) groupingValidation("Mirror cycle terdeteksi", ["next", "mirror_source_fg_slug"]);
                seen.add(node);
                node = edges.get(node) ?? null;
            }
        }
    }
    // A missing param is initialized without ever overwriting a concurrent
    // winner's membership. The conditional update below fences null->group too.
    const param = await tx.finishGoodForecastParam.upsert({
        where: { fg_id: fgId }, update: {}, create: { fg_id: fgId },
    });
    const result = await tx.finishGoodForecastParam.updateMany({
        where: { fg_id: fgId, forecast_group_id: expectedGroupId },
        data: {
            forecast_group_id: next?.id ?? null,
            forecast_role: next?.role ?? null,
            mirror_source_fg_id: sourceId,
            ...(next && { reference_distribution_percentage: param.reference_distribution_percentage ?? param.distribution_percentage }),
        },
    });
    if (result.count !== 1) throw new ConflictError("Keanggotaan FG sudah berubah. Muat ulang FG lalu coba lagi.");
    for (const group of before) {
        const after = await tx.forecastGroup.findUniqueOrThrow({ where: { id: group.id }, include });
        await tx.forecastConfigHistory.create({ data: {
            entity_type: "GROUP", entity_id: group.id, group_id: group.id,
            action: "UPDATE", actor_email: actorEmail,
            before: snapshot(group), after: snapshot(after),
            reason: "Grouping diubah melalui Edit FG",
        } });
    }
}
