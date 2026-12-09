import type { ApiClientError } from "@/lib/api";
import type { StockOpnameCountRowDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { parseCountInput } from "@/features/warehouse/stock-opname/stock-opname.schema";
import type { CountDraftMap } from "./item-columns";

export function extractUncountedMessages(error: ApiClientError): string[] {
    const body = error.body;
    if (typeof body !== "object" || body === null || !("details" in body) || !Array.isArray(body.details)) {
        return [];
    }
    return body.details
        .map((entry: unknown) => {
            if (typeof entry === "string") return entry;
            if (
                typeof entry === "object" &&
                entry !== null &&
                "message" in entry &&
                typeof entry.message === "string"
            ) {
                return entry.message;
            }
            return null;
        })
        .filter((item): item is string => item !== null);
}

export function buildValidatedCountRows(drafts: CountDraftMap): {
    validRows: StockOpnameCountRowDTO[];
    errors: Record<string, string>;
} {
    const errors: Record<string, string> = {};
    const validRows: StockOpnameCountRowDTO[] = [];

    for (const [itemId, draft] of Object.entries(drafts)) {
        const parsed = parseCountInput(draft.raw, draft.entity_type);
        if (!parsed.ok) {
            errors[itemId] = parsed.message;
            continue;
        }
        validRows.push(draft.itemLine
            ? { line_id: itemId, counted_qty: parsed.value }
            : { item_id: itemId, entity_type: draft.entity_type, counted_qty: parsed.value });
    }

    return { validRows, errors };
}

export function mapCountRowServerErrors(
    error: ApiClientError,
    submittedRows: readonly StockOpnameCountRowDTO[],
): Record<string, string> {
    const body = error.body;
    if (
        error.status !== 422 ||
        typeof body !== "object" ||
        body === null ||
        !("details" in body) ||
        !Array.isArray(body.details)
    ) {
        return {};
    }
    const mapped: Record<string, string> = {};
    for (const issue of body.details) {
        if (
            typeof issue !== "object" ||
            issue === null ||
            !("path" in issue) ||
            !("message" in issue) ||
            typeof issue.message !== "string"
        ) {
            continue;
        }
        const path = Array.isArray(issue.path) ? issue.path.join(".") : String(issue.path);
        const match = /^items\.(\d+)/.exec(path);
        if (!match) continue;
        const row = submittedRows[Number(match[1])];
        if (row) mapped["line_id" in row ? row.line_id : row.item_id] = issue.message;
    }
    return mapped;
}
