import type { Prisma, PurchaseOrderRevision } from "@prisma/client";
import type {
    PurchaseOrderRevisionChangeDTO,
    ResponsePurchaseOrderRevisionDTO,
    ResponsePurchaseOrderRevisionDetailDTO,
    ResponsePurchaseOrderRevisionListDTO,
} from "@erp/shared/purchase/po/revision/revision.schema";
import { PURCHASE_ORDER_REVISION_MAX } from "@erp/shared/purchase/po/revision/revision.schema";
import { NotFoundError } from "../../../../../lib/errors.js";
import type { RequestUser } from "../../../../../types/index.js";
import { revisionViewerFlags } from "../../internal/purchase-order-revision.shared.js";
import { assertPurchaseOrderPermission } from "../../internal/purchase-order.shared.js";
import type { StoredSplitRequest } from "./revision.classify.shared.js";
import { buildRevisionChanges, viewOfSnapshot, type PurchaseOrderView } from "./revision.compare.shared.js";
import { applyAmendFields, applyCancelFields, planSplitProposal, printModelOf, type CategoryNames, type ProposalLookups } from "./revision.proposed.shared.js";
import type { PurchaseOrderSnapshot } from "./revision.snapshot.shared.js";

// The revision reads (transaction-control api.md → Revision read; README BR19, BR21, BR25, BR28). Both reads are pure reads: a waiting
// row is applied in memory and nothing is written. Each read sends a fixed set of queries that does not grow with the rows (D09).
// The category read key of the PO is the first check after the 404 (S05).

type Db = Prisma.TransactionClient;
type Rec = Record<string, unknown>;
const asRec = (value: unknown): Rec => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Rec) : {});
const asRows = (value: unknown): Rec[] => (Array.isArray(value) ? value.map(asRec) : []);
const iso = (value: Date | null): string | null => value?.toISOString().slice(0, 10) ?? null;

const poInclude = {
    supplier: { select: { name: true, source: true, is_fragrance: true } },
    items: { orderBy: { id: "asc" } },
    charges: { orderBy: { sort_order: "asc" } },
    payment_terms: { orderBy: { sort_order: "asc" } },
} satisfies Prisma.PurchaseOrderInclude;
type LoadedPo = Prisma.PurchaseOrderGetPayload<{ include: typeof poInclude }>;

/** The PO with its lines, charges, and terms, or 404; then the category read key (S05). */
const loadReadablePo = async (db: Db, slug: string, actor: RequestUser): Promise<LoadedPo> => {
    const po = await db.purchaseOrder.findUnique({ where: { slug }, include: poInclude });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "read");
    return po;
};

/** The current rows of the PO as a compare view. */
const viewOfPo = (po: LoadedPo): PurchaseOrderView => ({
    header: {
        po_number: po.po_number,
        po_date: iso(po.po_date),
        expected_delivery_date: iso(po.expected_delivery_date),
        currency: po.currency,
        exchange_rate: po.exchange_rate.toNumber(),
        vat_exempt: po.vat_exempt,
        no_additional_charges: po.no_additional_charges,
        notes: po.notes,
        subtotal_amount: po.subtotal_amount.toNumber(),
        total_amount: po.total_amount.toNumber(),
        supplier_payable_amount: po.supplier_payable_amount.toNumber(),
    },
    lines: po.items.map((line) => ({
        id: line.id, slug: line.slug, item_name: line.rm_name_snapshot ?? "", unit: line.rm_uom_snapshot ?? "",
        ordered_qty: line.ordered_qty.toNumber(), cancelled_qty: line.cancelled_qty.toNumber(), unit_price: line.unit_price.toNumber(),
    })),
    charges: po.charges.map((charge) => ({
        id: charge.id, label: charge.label, charge_type: charge.charge_type, percent_value: charge.percent_value?.toNumber() ?? null, amount: charge.amount.toNumber(),
        category: { id: charge.category_id, treatment: charge.treatment, billed_by: charge.billed_by },
    })),
    terms: po.payment_terms.map((term) => ({ id: term.id, percent_of_total: term.percent_of_total.toNumber(), due_date: iso(term.due_date) ?? "", amount: term.amount.toNumber() })),
    supplier_name: po.supplier.name,
});

/** The display names of the accounts (one read for any number of emails, D09); an email without a user has no name. */
const namesByEmail = async (db: Db, emails: ReadonlyArray<string | null>): Promise<Map<string, string>> => {
    const wanted = [...new Set(emails.filter((email): email is string => email !== null))];
    const names = new Map<string, string>();
    if (wanted.length === 0) return names;
    const accounts = await db.account.findMany({ where: { email: { in: wanted } }, select: { email: true, user: { select: { first_name: true, last_name: true } } } });
    for (const account of accounts) if (account.user) names.set(account.email, `${account.user.first_name} ${account.user.last_name ?? ""}`.trim());
    return names;
};

type RevisionWithChild = PurchaseOrderRevision & { child_po: { slug: string; po_number: string | null } | null };

const listRowOf = (row: RevisionWithChild, names: ReadonlyMap<string, string>): ResponsePurchaseOrderRevisionDTO => ({
    slug: row.slug,
    type: row.type,
    status: row.status,
    revision_no: row.revision_no,
    reason: row.reason,
    requested_by: row.requested_by,
    requested_by_name: names.get(row.requested_by) ?? null,
    requested_at: row.requested_at,
    decided_by: row.decided_by,
    decided_by_name: row.decided_by === null ? null : names.get(row.decided_by) ?? null,
    decided_at: row.decided_at,
    close_reason: row.close_reason,
    child_po: row.child_po === null || row.child_po.po_number === null ? null : { slug: row.child_po.slug, po_number: row.child_po.po_number },
});

/** `GET /:slug/revisions`: at most 100 rows of the PO, newest first, with the names and `child_po`; no paging. */
export const listPurchaseOrderRevisions = async (db: Db, poSlug: string, actor: RequestUser): Promise<ResponsePurchaseOrderRevisionListDTO> => {
    const po = await db.purchaseOrder.findUnique({ where: { slug: poSlug }, select: { id: true, supplier: { select: { source: true, is_fragrance: true } } } });
    if (!po) throw new NotFoundError("Purchase Order tidak ditemukan");
    assertPurchaseOrderPermission(actor, po.supplier, "read");
    const rows = await db.purchaseOrderRevision.findMany({
        where: { po_id: po.id },
        orderBy: [{ requested_at: "desc" }, { id: "desc" }],
        take: PURCHASE_ORDER_REVISION_MAX,
        include: { child_po: { select: { slug: true, po_number: true } } },
    });
    const names = await namesByEmail(db, rows.flatMap((row) => [row.requested_by, row.decided_by]));
    return { items: rows.map((row) => listRowOf(row, names)) };
};

/** The lookups that the in-memory apply of an `AMEND` needs: unit names, and charge categories by slug and by id. One query each. */
const loadLookups = async (db: Db, request: Rec): Promise<ProposalLookups> => {
    const sides = [asRec(request.after), asRec(request.before)];
    const unitIds = [...new Set(sides.flatMap((side) => asRows(side.items).flatMap((row) => (typeof row.unit_id === "number" ? [row.unit_id] : []))))];
    const slugs = [...new Set(sides.flatMap((side) => asRows(side.charges).flatMap((row) => (typeof row.category_slug === "string" ? [row.category_slug] : []))))];
    const ids = [...new Set(sides.flatMap((side) => asRows(side.charges).flatMap((row) => (typeof row.category_id === "number" ? [row.category_id] : []))))];
    const units = unitIds.length === 0 ? [] : await db.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true, name: true } });
    const categories = slugs.length + ids.length === 0 ? [] : await db.purchaseChargeCategory.findMany({
        where: { OR: [{ slug: { in: slugs } }, { id: { in: ids } }] }, select: { id: true, slug: true, treatment: true, billed_by: true },
    });
    const category = (row: (typeof categories)[number]) => ({ id: row.id, treatment: row.treatment, billed_by: row.billed_by });
    return {
        unitNames: new Map(units.map((row) => [row.id, row.name])),
        categoriesBySlug: new Map(categories.map((row) => [row.slug, category(row)])),
        categoriesById: new Map(categories.map((row) => [row.id, category(row)])),
    };
};

/** The slug and the name of every charge category that the given states use. One query. */
const loadCategoryNames = async (db: Db, views: readonly PurchaseOrderView[]): Promise<CategoryNames> => {
    const ids = [...new Set(views.flatMap((view) => view.charges.map((charge) => charge.category.id)))];
    if (ids.length === 0) return new Map();
    const rows = await db.purchaseChargeCategory.findMany({ where: { id: { in: ids } }, select: { id: true, slug: true, name: true } });
    return new Map(rows.map((row) => [row.id, { slug: row.slug, name: row.name }] as const));
};

type Compared = {
    changes: PurchaseOrderRevisionChangeDTO[];
    proposed: ResponsePurchaseOrderRevisionDetailDTO["proposed"];
    split: ResponsePurchaseOrderRevisionDetailDTO["split"];
};

const snapshotViews = (revision: PurchaseOrderRevision, slugById: ReadonlyMap<string, string>): { before: PurchaseOrderView; after: PurchaseOrderView } | null => {
    if (revision.before_snapshot === null || revision.after_snapshot === null) return null;
    return {
        before: viewOfSnapshot(revision.before_snapshot as PurchaseOrderSnapshot, slugById),
        after: viewOfSnapshot(revision.after_snapshot as PurchaseOrderSnapshot, slugById),
    };
};

/**
 * The compare of one row (flow.md → Compare view): an `APPLIED` row compares its two snapshots; a waiting row compares the current PO
 * with the request applied in memory and returns that state as `proposed`; a returned or withdrawn row compares the stored `before`
 * values with the request values.
 */
const compareRevision = async (db: Db, po: LoadedPo, revision: PurchaseOrderRevision, child: { po_number: string | null } | null): Promise<Compared> => {
    const current = viewOfPo(po);
    const slugById = new Map(po.items.map((line) => [line.id, line.slug] as const));
    const request = asRec(revision.request);
    const waiting = revision.status === "PENDING";
    const snapshots = revision.status === "APPLIED" ? snapshotViews(revision, slugById) : null;

    if (revision.type === "SPLIT") {
        const stored = revision.request as unknown as StoredSplitRequest;
        const base = snapshots?.before ?? current;
        const rows = await db.purchaseOrderCharge.findMany({ where: { id: { in: base.charges.map((charge) => charge.id) } }, select: { id: true, slug: true } });
        const firstSplit = po.split_base_number === null;
        const numberA = snapshots?.after.header.po_number ?? (firstSplit && current.header.po_number !== null ? `${current.header.po_number}-A` : current.header.po_number);
        // A waiting split shows the terms that the approve writes: the stored terms and payable of PO A are the inputs of that rule (QA BB22).
        const currentTermsA = waiting
            ? { rows: po.payment_terms, payable: po.supplier_payable_amount, payableIdr: po.supplier_payable_amount_idr }
            : undefined;
        const proposal = planSplitProposal(base, stored, new Map(rows.map((row) => [row.id, row.slug] as const)), { a: numberA, b: child?.po_number ?? null }, currentTermsA);
        const names = await loadCategoryNames(db, [proposal.a, proposal.b]);
        return {
            changes: snapshots === null ? buildRevisionChanges(current, proposal.a) : buildRevisionChanges(snapshots.before, snapshots.after),
            proposed: waiting ? printModelOf(proposal.a, names) : null,
            split: { ...proposal.read, proposed_b: printModelOf(proposal.b, names) },
        };
    }

    if (snapshots !== null) return { changes: buildRevisionChanges(snapshots.before, snapshots.after), proposed: null, split: null };
    if (revision.type === "CANCEL_REMAINDER") {
        const after = applyCancelFields(current, request.cancellations);
        return { changes: buildRevisionChanges(current, after), proposed: null, split: null };
    }
    const lookups = await loadLookups(db, request);
    const after = applyAmendFields(current, asRec(request.after), lookups);
    if (waiting) return { changes: buildRevisionChanges(current, after), proposed: printModelOf(after, await loadCategoryNames(db, [after])), split: null };
    return { changes: buildRevisionChanges(applyAmendFields(current, asRec(request.before), lookups), after), proposed: null, split: null };
};

/** `GET /:slug/revisions/:revision_slug`: the list row plus `changes[]`, `proposed`, `split`, and the viewer flags. */
export const readPurchaseOrderRevision = async (db: Db, poSlug: string, revisionSlug: string, actor: RequestUser): Promise<ResponsePurchaseOrderRevisionDetailDTO> => {
    const po = await loadReadablePo(db, poSlug, actor);
    const revision = await db.purchaseOrderRevision.findFirst({
        where: { slug: revisionSlug, po_id: po.id },
        include: { child_po: { select: { slug: true, po_number: true } } },
    });
    if (!revision) throw new NotFoundError("Revisi tidak ditemukan");
    // Sequential on purpose: the caller may pass a transaction client, which runs one statement at a time.
    const names = await namesByEmail(db, [revision.requested_by, revision.decided_by]);
    const compared = await compareRevision(db, po, revision, revision.child_po);
    const flags = revision.status === "PENDING"
        ? revisionViewerFlags(actor, {
            type: revision.type, requested_by: revision.requested_by, po_created_by: po.created_by,
            supplier_source: po.supplier.source, supplier_is_fragrance: po.supplier.is_fragrance,
        })
        : { viewer_can_decide: false, viewer_can_withdraw: false };
    return { ...listRowOf(revision, names), ...compared, ...flags };
};
