import type {
    ResponseForecastDiagnosticDTO,
    ResponseForecastGroupDTO,
    ResponseForecastGroupMemberDTO,
} from "@erp/shared/forecast/settings/group.schema";

type ForecastGroupMember = ResponseForecastGroupMemberDTO & {
    category_slug: string | null;
};
type ForecastDiagnosticGroup = Pick<
    ResponseForecastGroupDTO,
    "name"
> & { members: ForecastGroupMember[] };

// Sum in integer basis points so valid Decimal(5,2) values like
// 43.7 + 28.1 + 28.2 compare as exactly 100% instead of 100.00000000000001.
const sumPercentage = (
    members: ForecastGroupMember[],
    key: "distribution_percentage" | "reference_distribution_percentage",
): number =>
    members.reduce(
        (total, member) => total + Math.round(Number(member[key] ?? 0) * 100),
        0,
    );

// EDAR splits a pool among bottles of the same kind, so each of these roles
// must add up to 100% on its own. A group totalling 200% is therefore correct
// when its Main Bottles and its Vials each reach 100%. Atomizer and Single
// carry no share of a pool. Members that are not forecast-eligible are ignored:
// they receive no forecast, so a leftover EDAR on them must not count.
const EDAR_SPLIT_ROLES = [
    { role: "MAIN_BOTTLE", label: "Main Bottle" },
    { role: "VIAL", label: "Vial" },
] as const;

const findMirrorCycle = (members: ForecastGroupMember[]): string | null => {
    const memberBySlug = new Map(
        members.map((member) => [member.fg_slug, member]),
    );
    const visited = new Set<string>();
    const visiting = new Set<string>();

    const visit = (slug: string): string | null => {
        if (visiting.has(slug)) return slug;
        if (visited.has(slug)) return null;

        visiting.add(slug);
        const sourceSlug = memberBySlug.get(slug)?.mirror_source_fg_slug;
        if (sourceSlug && memberBySlug.has(sourceSlug)) {
            const cycleSlug = visit(sourceSlug);
            if (cycleSlug) return cycleSlug;
        }
        visiting.delete(slug);
        visited.add(slug);
        return null;
    };

    for (const member of members) {
        const cycleSlug = visit(member.fg_slug);
        if (cycleSlug) return cycleSlug;
    }
    return null;
};

export function diagnoseForecastGroup(
    group: ForecastDiagnosticGroup,
): ResponseForecastDiagnosticDTO[] {
    const diagnostics: ResponseForecastDiagnosticDTO[] = [];
    const memberSlugs = new Set(group.members.map((member) => member.fg_slug));

    for (const member of group.members) {
        if (!member.role) {
            diagnostics.push({
                code: "MISSING_ROLE",
                severity: "WARNING",
                fg_slug: member.fg_slug,
                field: "role",
                details: "Peran member belum diisi",
            });
        }

        if (member.role === "VIAL" && !member.mirror_source_fg_slug) {
            diagnostics.push({
                code: "MISSING_MIRROR_SOURCE",
                severity: "WARNING",
                fg_slug: member.fg_slug,
                field: "mirror_source_fg_slug",
                details: "Vial belum punya source",
            });
        }

        if (
            member.mirror_source_fg_slug &&
            (member.mirror_source_fg_slug === member.fg_slug ||
                !memberSlugs.has(member.mirror_source_fg_slug))
        ) {
            diagnostics.push({
                code: "INVALID_MIRROR_SOURCE",
                severity: "WARNING",
                fg_slug: member.fg_slug,
                field: "mirror_source_fg_slug",
                details:
                    "Mirror source tidak valid atau tidak berada di group yang sama",
            });
        }

        if (!member.is_forecast_eligible) {
            diagnostics.push({
                code: "FG_NOT_ELIGIBLE",
                severity: "WARNING",
                fg_slug: member.fg_slug,
                details: "FG tidak eligible",
            });
        }
    }

    if (!group.members.some((member) => member.role === "MAIN_BOTTLE")) {
        diagnostics.push({
            code: "NO_ANCHOR",
            severity: "WARNING",
            details: "Group tidak memiliki Main Bottle",
        });
    }

    for (const { role, label } of EDAR_SPLIT_ROLES) {
        const eligible = group.members.filter(
            (member) => member.role === role && member.is_forecast_eligible,
        );
        if (eligible.length === 0) continue;
        if (sumPercentage(eligible, "distribution_percentage") !== 10000) {
            diagnostics.push({
                code: "EDAR_TOTAL_NOT_100",
                severity: "WARNING",
                field: "distribution_percentage",
                details: `Total EDAR ${label} tidak sama dengan 100%`,
            });
        }
        // ACUAN is checked on the same per-role basis so a valid group (where
        // each role reallocates its own 100%) is not flagged by a whole-group sum.
        if (sumPercentage(eligible, "reference_distribution_percentage") !== 10000) {
            diagnostics.push({
                code: "ACUAN_TOTAL_NOT_100",
                severity: "WARNING",
                field: "reference_distribution_percentage",
                details: `Total ACUAN ${label} tidak sama dengan 100%`,
            });
        }
    }

    const cycleSlug = findMirrorCycle(group.members);
    if (cycleSlug) {
        diagnostics.push({
            code: "INVALID_MIRROR_SOURCE",
            severity: "WARNING",
            fg_slug: cycleSlug,
            field: "mirror_source_fg_slug",
            details: "Mirror cycle terdeteksi",
        });
    }

    return diagnostics;
}
