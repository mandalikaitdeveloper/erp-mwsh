import type { ResponseForecastBootstrapDTO } from "@erp/shared/forecast/settings/bootstrap.schema";
import type {
    ResponseForecastDiagnosticDTO,
    ResponseForecastGroupMemberDTO,
} from "@erp/shared/forecast/settings/group.schema";

type ForecastBootstrapMetadata = {
    fg_slug: string;
    fg_code: string | null;
    fg_name: string;
    category_slug: string | null;
    category_name: string;
    size: number;
    distribution_percentage: number;
    reference_distribution_percentage: number | null;
    safety_percentage: number;
};

type ForecastBootstrapCandidate =
    ResponseForecastBootstrapDTO["groups"][number];
type ForecastRole = ResponseForecastGroupMemberDTO["role"];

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
const MIRROR_SIZE_PRIORITY = new Map([
    [100, 0],
    [110, 1],
    [120, 2],
]);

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
    const codeComparison = (left.fg_code ?? "").localeCompare(
        right.fg_code ?? "",
    );
    return codeComparison || left.fg_slug.localeCompare(right.fg_slug);
};

const sortMirrorSources = (
    left: ForecastBootstrapMetadata,
    right: ForecastBootstrapMetadata,
): number => {
    const sizeComparison =
        (MIRROR_SIZE_PRIORITY.get(left.size) ?? Number.MAX_SAFE_INTEGER) -
        (MIRROR_SIZE_PRIORITY.get(right.size) ?? Number.MAX_SAFE_INTEGER);
    return sizeComparison || sortByCode(left, right);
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
): ResponseForecastDiagnosticDTO => ({
    code: "AMBIGUOUS_SUGGESTION",
    severity: "WARNING",
    fg_slug: item.fg_slug,
    ...(field ? { field } : {}),
    details,
});

type CodeBottle = { role: "MAIN_BOTTLE" | "VIAL"; family: string };

const codeBottle = (item: ForecastBootstrapMetadata): CodeBottle | null => {
    const code = (item.fg_code ?? "").trim();
    const main = MAIN_BOTTLE_CODE.exec(code);
    if (main) return { role: "MAIN_BOTTLE", family: main[2]!.toUpperCase() };
    const vial = VIAL_CODE.exec(code);
    if (vial) return { role: "VIAL", family: vial[2]!.toUpperCase() };
    return null;
};

const codeMainBottles = (
    item: ForecastBootstrapMetadata,
    groupMembers: ForecastBootstrapMetadata[],
    family: string,
): ForecastBootstrapMetadata[] =>
    groupMembers
        .filter((member) => {
            if (member.fg_slug === item.fg_slug) return false;
            const bottle = codeBottle(member);
            return bottle?.role === "MAIN_BOTTLE" && bottle.family === family;
        })
        .sort(sortMirrorSources);

const matchingAnchors = (
    item: ForecastBootstrapMetadata,
    groupMembers: ForecastBootstrapMetadata[],
    hampersOnly: boolean,
): ForecastBootstrapMetadata[] =>
    groupMembers
        .filter(
            (member) =>
                member.fg_slug !== item.fg_slug &&
                categoryFamily(member.category_slug) ===
                    categoryFamily(item.category_slug) &&
                ANCHOR_SIZES.has(member.size) &&
                (!hampersOnly || isHampersCategory(member.category_slug)),
        )
        .sort(sortMirrorSources);

const resolveRole = (
    item: ForecastBootstrapMetadata,
    groupMembers: ForecastBootstrapMetadata[],
): {
    role: ForecastRole;
    mirrorSourceFgSlug: string | null;
    diagnostic?: ResponseForecastDiagnosticDTO;
} => {
    const normalizedCategory = normalizeCategorySlug(item.category_slug);
    const family = categoryFamily(normalizedCategory);

    if (isOthersCategorySlug(normalizedCategory) === true) {
        return {
            role: "SINGLE",
            mirrorSourceFgSlug: null,
        };
    }

    if (normalizedCategory === "atomizer") {
        return { role: "ATOMIZER", mirrorSourceFgSlug: null };
    }

    const bottle = codeBottle(item);
    if (bottle?.role === "MAIN_BOTTLE") {
        return { role: "MAIN_BOTTLE", mirrorSourceFgSlug: null };
    }
    if (bottle?.role === "VIAL") {
        const mains = codeMainBottles(item, groupMembers, bottle.family);
        if (mains.length > 0) {
            return { role: "VIAL", mirrorSourceFgSlug: mains[0]!.fg_slug };
        }
        return {
            role: "VIAL",
            mirrorSourceFgSlug: null,
            diagnostic: ambiguityDiagnostic(
                item,
                "mirror_source_fg_slug",
                "Vial tidak punya Main Bottle dengan huruf keluarga yang sama",
            ),
        };
    }

    if (
        FORECAST_CATEGORY_FAMILIES.has(family) &&
        !isHampersCategory(normalizedCategory)
    ) {
        const hampersAnchors = matchingAnchors(item, groupMembers, true);
        if (
            hampersAnchors.length > 0 &&
            (ANCHOR_SIZES.has(item.size) || item.size === 2)
        ) {
            return {
                role: "VIAL",
                mirrorSourceFgSlug: hampersAnchors[0]!.fg_slug,
            };
        }
    }

    if (FORECAST_CATEGORY_FAMILIES.has(family) && item.size === 2) {
        const anchors = matchingAnchors(item, groupMembers, false);
        if (anchors.length > 0) {
            return {
                role: "VIAL",
                mirrorSourceFgSlug: anchors[0]!.fg_slug,
            };
        }
        return {
            role: "SINGLE",
            mirrorSourceFgSlug: null,
            diagnostic: ambiguityDiagnostic(
                item,
                "size",
                "Ukuran 2 tidak punya anchor yang cocok",
            ),
        };
    }

    if (FORECAST_CATEGORY_FAMILIES.has(family) && ANCHOR_SIZES.has(item.size)) {
        return { role: "MAIN_BOTTLE", mirrorSourceFgSlug: null };
    }

    return {
        role: "SINGLE",
        mirrorSourceFgSlug: null,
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
    member: ForecastBootstrapCandidate["members"][number];
    diagnostic?: ResponseForecastDiagnosticDTO;
} => {
    const resolved = resolveRole(item, groupMembers);
    return {
        member: {
            fg_slug: item.fg_slug,
            fg_code: item.fg_code,
            fg_name: item.fg_name,
            role: resolved.role,
            mirror_source_fg_slug: resolved.mirrorSourceFgSlug,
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
): ResponseForecastBootstrapDTO {
    const groupsByName = new Map<string, ForecastBootstrapMetadata[]>();

    for (const item of items) {
        const name = normalizeForecastGroupName(item.fg_name);
        const members = groupsByName.get(name) ?? [];
        members.push(item);
        groupsByName.set(name, members);
    }

    const diagnostics: ResponseForecastDiagnosticDTO[] = [];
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
