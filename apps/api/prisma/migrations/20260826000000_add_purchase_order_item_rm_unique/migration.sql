-- Each raw material may appear only once in a purchase order.
-- Do not merge duplicate rows automatically: allocations, receipts, and the
-- purchase-order audit trail are row-linked and cannot be combined safely
-- without business-specific decisions. Fail before ALTER with enough data for
-- an operator to resolve the duplicates and retry the deployment.
DO $$
DECLARE
    duplicate_summary text;
BEGIN
    SELECT string_agg(
        format('po_id=%s rm_id=%s row_ids=%s', po_id, rm_id, row_ids),
        '; ' ORDER BY po_id, rm_id
    )
    INTO duplicate_summary
    FROM (
        SELECT po_id, rm_id, string_agg(id::text, ',' ORDER BY id) AS row_ids
        FROM "purchase_order_items"
        GROUP BY po_id, rm_id
        HAVING count(*) > 1
    ) duplicates;

    IF duplicate_summary IS NOT NULL THEN
        RAISE EXCEPTION USING
            ERRCODE = '23514',
            MESSAGE = 'Cannot add purchase_order_items(po_id, rm_id) unique constraint: duplicate rows exist',
            DETAIL = duplicate_summary,
            HINT = 'Resolve each listed duplicate PO/RM group while preserving allocations, receipts, and audit history, then rerun this migration.';
    END IF;
END $$;

ALTER TABLE "purchase_order_items"
ADD CONSTRAINT "purchase_order_items_po_id_rm_id_key" UNIQUE ("po_id", "rm_id");
