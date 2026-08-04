import type {
    ResponseForecastDiagnosticDTO,
    ResponseForecastGroupDTO,
    ResponseForecastGroupMemberDTO,
} from "@erp/shared/forecast/settings/group.schema";

type ForecastDiagnosticGroup = Pick<
    ResponseForecastGroupDTO,
    "name" | "is_others" | "members"
>;
type ForecastGroupMember = ResponseForecastGroupMemberDTO;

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

const OTHERS_KEYWORDS = [
    "DISPLAY",
    "KERTAS",
    "BOTOL",
    "PAPER BAG",
    "PAPER-BAG",
    "KARTU GARANSI",
    "CANVAS BAG",
    "BOX UK",
    "OTHERS",
];

const REGULAR_KEYWORDS = [" EDP", "PARFUM", "PERFUME"];

const normalizedText = (value: string): string =>
    value.toUpperCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

const hasKeyword = (value: string, keywords: string[]): boolean => {
    const normalized = normalizedText(value);
    return keywords.some((keyword) => normalized.includes(keyword));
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

        if (member.role === "MIRROR" && !member.mirror_source_fg_slug) {
            diagnostics.push({
                code: "MISSING_MIRROR_SOURCE",
                severity: "WARNING",
                fg_slug: member.fg_slug,
                field: "mirror_source_fg_slug",
                details: "Mirror belum punya source",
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

        const metadata = `${group.name} ${member.fg_code ?? ""} ${member.fg_name}`;
        if (
            (group.is_others && hasKeyword(metadata, REGULAR_KEYWORDS)) ||
            (!group.is_others && hasKeyword(metadata, OTHERS_KEYWORDS))
        ) {
            diagnostics.push({
                code: "AMBIGUOUS_SUGGESTION",
                severity: "WARNING",
                fg_slug: member.fg_slug,
                field: "is_others",
                details: "Klasifikasi OTHERS tidak cocok dengan metadata FG",
            });
        }
    }

    if (!group.members.some((member) => member.role === "ANCHOR")) {
        diagnostics.push({
            code: "NO_ANCHOR",
            severity: "WARNING",
            details: "Group tidak memiliki anchor",
        });
    }

    if (sumPercentage(group.members, "distribution_percentage") !== 10000) {
        diagnostics.push({
            code: "EDAR_TOTAL_NOT_100",
            severity: "WARNING",
            details: "Total EDAR tidak sama dengan 100%",
        });
    }

    if (
        sumPercentage(group.members, "reference_distribution_percentage") !==
        10000
    ) {
        diagnostics.push({
            code: "ACUAN_TOTAL_NOT_100",
            severity: "WARNING",
            details: "Total ACUAN tidak sama dengan 100%",
        });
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
