import type { ResponseForecastDiagnosticDTO, ResponseForecastGroupMemberDTO } from "@erp/shared/forecast/settings/group.schema";

type ForecastRole = ResponseForecastGroupMemberDTO["role"];

/**
 * One row for the suggestion. `key` names the row (the item id of an FG item; the FG slug for Prodev and the seed, which
 * stay on the old FG until S9). `code` is the SKU or the old FG code. `is_others` is `items.is_others` (BR10): when it is
 * given, it decides the Others rule; when it is absent, the category slug decides (old FG rows have no such flag).
 */
export type ForecastBootstrapMetadata = {
    key: string;
    code: string | null;
    name: string;
    is_others?: boolean;
    category_slug: string | null;
    category_name: string;
    size: number;
    distribution_percentage: number;
    reference_distribution_percentage: number | null;
    safety_percentage: number;
};

export type ForecastBootstrapMember = {
    key: string;
    code: string | null;
    name: string;
    role: ForecastRole;
    reference_distribution_percentage: number | null;
    distribution_percentage: number;
    safety_percentage: number;
};
export type ForecastBootstrapDiagnostic = Omit<ResponseForecastDiagnosticDTO, "item_id"> & { key?: string };
export type ForecastBootstrapSuggestion = {
    groups: Array<{ name: string; members: ForecastBootstrapMember[] }>;
    diagnostics: ForecastBootstrapDiagnostic[];
};
type ForecastBootstrapCandidate = ForecastBootstrapSuggestion["groups"][number];

export const OTHERS_CATEGORY_SLUGS = [
    "display",
    "kertas",
    "botol",
    "paper-bag",
    "kartu-garansi",
    "canvas-bag",
    "box-uk",
    "others",
] as const;
const FORECAST_CATEGORY_FAMILIES = new Set([
    "edp",
    "ext",
    "parfum",
    "parfume",
    "perfume",
    "perfume-intense",
    "parfume-intense",
]);
// FG code is the authoritative source for bottle roles when it follows the
// catalogue convention: PP/PW/PU + size + family letter (E/P) are Main Bottles,
// V + size + family letter are Vials. Category is only a fallback because some
// records are filed under the wrong category (e.g. V2P-MRF under EXT).
const MAIN_BOTTLE_CODE = /^(?:PP|PW|PU)(\d+)([A-Z])/i;
const VIAL_CODE = /^V(\d+)([A-Z])/i;
const ANCHOR_SIZES = new Set([100, 110, 120]);

const normalizeCategorySlug = (categorySlug: string | null): string =>
    categorySlug?.trim().toLowerCase() ?? "";

const categoryFamily = (categorySlug: string | null): string =>
    normalizeCategorySlug(categorySlug).replace(/^hampers-/, "");

const isHampersCategory = (categorySlug: string | null): boolean =>
    normalizeCategorySlug(categorySlug).startsWith("hampers-");

export const isOthersCategorySlug = (
    categorySlug: string | null,
): boolean | null => {
    if (categorySlug === null || categorySlug.trim() === "") return null;
    const normalized = normalizeCategorySlug(categorySlug);
    return OTHERS_CATEGORY_SLUGS.some((slug) => normalized.includes(slug));
};

const sortByCode = (
    left: ForecastBootstrapMetadata,
    right: ForecastBootstrapMetadata,
): number => {
    const codeComparison = (left.code ?? "").localeCompare(right.code ?? "");
    return codeComparison || left.key.localeCompare(right.key);
};

export function normalizeForecastGroupName(name: string): string {
    const normalized = name
        .trim()
        .toUpperCase()
        .replace(/^HAMPERS(?:\s+|$)/, "")
        .trim();
    return normalized.replace(/\s+(?:2|100|110|120)$/, "").trim();
}

const ambiguityDiagnostic = (
    item: ForecastBootstrapMetadata,
    field: string | undefined,
    details: string,
): ForecastBootstrapDiagnostic => ({
    code: "AMBIGUOUS_SUGGESTION",
    severity: "WARNING",
    key: item.key,
    ...(field ? { field } : {}),
    details,
});

type CodeBottle = { role: "MAIN_BOTTLE" | "VIAL"; family: string };

const codeBottle = (item: ForecastBootstrapMetadata): CodeBottle | null => {
    const code = (item.code ?? "").trim();
    const main = MAIN_BOTTLE_CODE.exec(code);
    if (main) return { role: "MAIN_BOTTLE", family: main[2]!.toUpperCase() };
    const vial = VIAL_CODE.exec(code);
    if (vial) return { role: "VIAL", family: vial[2]!.toUpperCase() };
    return null;
};

const hasMatchingAnchor = (
    item: ForecastBootstrapMetadata,
    groupMembers: ForecastBootstrapMetadata[],
    hampersOnly: boolean,
): boolean =>
    groupMembers.some(
        (member) =>
            member.key !== item.key &&
            categoryFamily(member.category_slug) ===
                categoryFamily(item.category_slug) &&
            ANCHOR_SIZES.has(member.size) &&
            (!hampersOnly || isHampersCategory(member.category_slug)),
    );

const resolveRole = (
    item: ForecastBootstrapMetadata,
    groupMembers: ForecastBootstrapMetadata[],
): {
    role: ForecastRole;
    diagnostic?: ForecastBootstrapDiagnostic;
} => {
    const normalizedCategory = normalizeCategorySlug(item.category_slug);
    const family = categoryFamily(normalizedCategory);

    // BR10: an FG item is Others by its own flag. A row with no flag (old FG) is Others by its category slug.
    const isOthers = item.is_others ?? isOthersCategorySlug(normalizedCategory) === true;
    if (isOthers) {
        return { role: "SINGLE" };
    }

    if (normalizedCategory === "atomizer") {
        return { role: "ATOMIZER" };
    }

    const bottle = codeBottle(item);
    if (bottle?.role === "MAIN_BOTTLE") {
        return { role: "MAIN_BOTTLE" };
    }
    if (bottle?.role === "VIAL") {
        return { role: "VIAL" };
    }

    if (
        FORECAST_CATEGORY_FAMILIES.has(family) &&
        !isHampersCategory(normalizedCategory) &&
        hasMatchingAnchor(item, groupMembers, true) &&
        (ANCHOR_SIZES.has(item.size) || item.size === 2)
    ) {
        return { role: "VIAL" };
    }

    if (FORECAST_CATEGORY_FAMILIES.has(family) && item.size === 2) {
        if (hasMatchingAnchor(item, groupMembers, false)) {
            return { role: "VIAL" };
        }
        return {
            role: "SINGLE",
            diagnostic: ambiguityDiagnostic(
                item,
                "size",
                "Ukuran 2 tidak punya anchor yang cocok",
            ),
        };
    }

    if (FORECAST_CATEGORY_FAMILIES.has(family) && ANCHOR_SIZES.has(item.size)) {
        return { role: "MAIN_BOTTLE" };
    }

    return {
        role: "SINGLE",
        diagnostic: ambiguityDiagnostic(
            item,
            undefined,
            "Metadata belum cukup untuk memberi peran yang lebih kuat",
        ),
    };
};

const buildMemberSuggestion = (
    item: ForecastBootstrapMetadata,
    groupMembers: ForecastBootstrapMetadata[],
): {
    member: ForecastBootstrapMember;
    diagnostic?: ForecastBootstrapDiagnostic;
} => {
    const resolved = resolveRole(item, groupMembers);
    return {
        member: {
            key: item.key,
            code: item.code,
            name: item.name,
            role: resolved.role,
            reference_distribution_percentage:
                item.reference_distribution_percentage ??
                item.distribution_percentage,
            distribution_percentage: item.distribution_percentage,
            safety_percentage: item.safety_percentage,
        },
        diagnostic: resolved.diagnostic,
    };
};

export function suggestForecastGroups(
    items: ForecastBootstrapMetadata[],
): ForecastBootstrapSuggestion {
    const groupsByName = new Map<string, ForecastBootstrapMetadata[]>();

    for (const item of items) {
        const name = normalizeForecastGroupName(item.name);
        const members = groupsByName.get(name) ?? [];
        members.push(item);
        groupsByName.set(name, members);
    }

    const diagnostics: ForecastBootstrapDiagnostic[] = [];
    const groups = Array.from(groupsByName.entries(), ([name, members]) => {
        const sortedMembers = [...members].sort(sortByCode);
        const candidate: ForecastBootstrapCandidate = {
            name,
            members: [],
        };

        for (const member of sortedMembers) {
            const suggestion = buildMemberSuggestion(member, sortedMembers);
            candidate.members.push(suggestion.member);
            if (suggestion.diagnostic) diagnostics.push(suggestion.diagnostic);
        }

        return candidate;
    });

    return { groups, diagnostics };
}
