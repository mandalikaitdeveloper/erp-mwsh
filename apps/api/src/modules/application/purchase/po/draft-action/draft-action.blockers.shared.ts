import type { PoActionBlockerDTO } from "@erp/shared/purchase/po/po-action.schema";
import type {
    PurchaseOrderBlockerActionDTO,
    PurchaseOrderBlockerCauseDTO,
    PurchaseOrderBlockerOwnerDTO,
} from "@erp/shared/purchase/po/po.schema";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import { RECOMMENDATION_APPROVAL_ERROR_CODE } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { ConflictError, ValidationError } from "../../../../../lib/errors.js";
import { isPrismaUniqueViolationOn } from "../../../../../lib/prisma-errors.js";

// The cause rows of the three PU2 draft actions and the one 422 PO_ACTION_BLOCKED (plan N5, README BR20;
// docs/modules/purchase/draft-flexibility/api.md → Blockers). A cause maps to its owners and its action here, once. The previews
// list `blockers` and `warnings`; a write refuses with every refusing cause at once and keeps the warnings out (BR20).

type CauseRow = { refuses: boolean; owners: readonly PurchaseOrderBlockerOwnerDTO[]; action: PurchaseOrderBlockerActionDTO };

const STAFF = ["PURCHASE_STAFF"] as const;
const STAFF_AND_PPIC = ["PURCHASE_STAFF", "PPIC"] as const;

const CAUSE_ROWS = {
    SUPPLIER_INACTIVE: { refuses: true, owners: STAFF, action: "PICK_ACTIVE_SUPPLIER" },
    SUPPLIER_NOT_LINKED: { refuses: true, owners: STAFF, action: "ADD_SUPPLIER_LINK" },
    SUPPLIER_PRICE_MISSING: { refuses: false, owners: STAFF, action: "FILL_PRICE" },
    CURRENCY_ADJUSTMENT_NEEDED: { refuses: false, owners: STAFF, action: "FILL_PRICE_IN_DRAFT_CURRENCY" },
    IN_APPROVAL: { refuses: true, owners: ["PO_APPROVER"], action: "VIEW_APPROVAL" },
    INCOMPATIBLE_SUPPLIER: { refuses: true, owners: STAFF, action: "PICK_SAME_SUPPLIER" },
    CURRENCY_MISMATCH: { refuses: true, owners: STAFF, action: "PICK_SAME_CURRENCY" },
    PAID_TERM: { refuses: true, owners: STAFF, action: "REMOVE_DRAFT_FROM_SELECTION" },
    LEGACY_LINE: { refuses: true, owners: STAFF, action: "REMOVE_DRAFT_FROM_SELECTION" },
    RESULT_OVER_LIMIT: { refuses: true, owners: STAFF, action: "REDUCE_DRAFTS" },
    // BR22: Purchase cannot decide these; PPIC changes the Recommendation.
    SAME_ITEM_OTHER_MONTH_WO: { refuses: true, owners: STAFF_AND_PPIC, action: "PPIC_REVISION" },
    SAME_ITEM_OTHER_WO: { refuses: true, owners: STAFF_AND_PPIC, action: "SPLIT_PER_WO" },
    UNALLOCATED_QUANTITY: { refuses: true, owners: STAFF, action: "ALLOCATE_ALL_QUANTITY" },
    QUANTITY_MISMATCH: { refuses: true, owners: STAFF, action: "MATCH_ORIGINAL_QUANTITY" },
    NOT_MIXED_PRIORITY: { refuses: true, owners: STAFF, action: "USE_LINE_SPLIT" },
    ONE_ACTIVE_PO_PER_MONTH: { refuses: true, owners: STAFF, action: "MOVE_MANUAL_LINES" },
    // draft-move-panel BR7, BR9: the MOQ row warns only; a move of every full line to the current supplier refuses.
    BELOW_MIN_ORDER_QUANTITY: { refuses: false, owners: STAFF, action: "CHECK_MIN_ORDER_QUANTITY" },
    NOTHING_LEFT_IN_ORIGIN: { refuses: true, owners: STAFF, action: "KEEP_QUANTITY_IN_ORIGIN" },
} as const satisfies Partial<Record<PurchaseOrderBlockerCauseDTO, CauseRow>>;

export type PoActionBlockerCause = keyof typeof CAUSE_ROWS;

export const PO_ACTION_BLOCKER_CAUSES = Object.keys(CAUSE_ROWS) as PoActionBlockerCause[];

const REFUSED_MESSAGE = "Aksi draft PO tidak dapat dilakukan. Periksa daftar penyebab";
const ALLOCATION_LOCKED_MESSAGE = "Alokasi Rekomendasi pada draft PO tidak dapat diubah. Hapus draft dengan catatan untuk melepasnya";
const LINE_RECOMMENDATION_KEY = "po_work_order_allocations_line_recommendation_key";

/** One blocker row of the PU1 shape plus `details`. The owners and the action come from the cause (api.md → Blockers). */
export const poActionBlocker = (
    cause: PoActionBlockerCause,
    input: { itemSlugs?: readonly string[]; details?: PoActionBlockerDTO["details"] } = {},
): PoActionBlockerDTO => ({
    cause,
    owners: [...CAUSE_ROWS[cause].owners],
    action: CAUSE_ROWS[cause].action,
    item_slugs: [...(input.itemSlugs ?? [])],
    details: input.details ?? null,
});

const refuses = (blocker: PoActionBlockerDTO): boolean => (CAUSE_ROWS as Partial<Record<string, CauseRow>>)[blocker.cause]?.refuses ?? true;

/** Splits a list into the refusing rows (`blockers`) and the warnings, each in the given order. */
export const partitionBlockers = (rows: readonly PoActionBlockerDTO[]): { blockers: PoActionBlockerDTO[]; warnings: PoActionBlockerDTO[] } => ({
    blockers: rows.filter(refuses),
    warnings: rows.filter((row) => !refuses(row)),
});

/** The one 422 PO_ACTION_BLOCKED with every given row in `details.blockers`. */
export const poActionBlocked = (blockers: PoActionBlockerDTO[], message: string = REFUSED_MESSAGE): ValidationError =>
    new ValidationError(message, { blockers }, 422, PURCHASE_ORDER_ERROR_CODE.PO_ACTION_BLOCKED);

/** BR20: a write refuses with every refusing cause at once. A warning never refuses. Call it once, after all checks collected their rows. */
export const assertNoRefusingBlockers = (rows: readonly PoActionBlockerDTO[], message?: string): void => {
    const { blockers } = partitionBlockers(rows);
    if (blockers.length > 0) throw poActionBlocked(blockers, message);
};

/**
 * flow.md → Failure paths: a second Recommendation allocation on one line (P2002 on the partial unique index of the line) is a
 * legacy WO that meets a Recommendation allocation. It answers 409 RECOMMENDATION_ALLOCATION_LOCKED. Any other error stays as it is.
 * Use it in the `catch` of the allocation writes: `throw mapRecommendationAllocationConflict(error)`.
 */
export const mapRecommendationAllocationConflict = (error: unknown): unknown =>
    isPrismaUniqueViolationOn(error, LINE_RECOMMENDATION_KEY)
        ? new ConflictError(ALLOCATION_LOCKED_MESSAGE, RECOMMENDATION_APPROVAL_ERROR_CODE.RECOMMENDATION_ALLOCATION_LOCKED)
        : error;
