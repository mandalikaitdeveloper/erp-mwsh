import type { Prisma } from "@prisma/client";
import type { RequestForecastGroupAssignmentDTO } from "@erp/shared/forecast/settings/group.schema";
import { ForecastConfigSnapshotSchema } from "@erp/shared/forecast/settings/history.schema";
import { ConflictError, ValidationError } from "../../../../lib/errors.js";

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
