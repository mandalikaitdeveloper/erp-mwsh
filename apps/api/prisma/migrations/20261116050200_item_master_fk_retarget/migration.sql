-- Item master FK retarget (data.md "FK graph", retarget order steps 2-5; plan N2 file 3 of 3).
-- Hand-written folder (L072). Runs after 20261116050100_item_master_backfill filled items, the role
-- tables, and item_legacy_refs (step 1). FK names and composite columns stay (K5).
-- The only DROP statements are the 25 child FKs and the 2 QC chain FKs, each added again below
-- on its new target (L014). No table or column is dropped or renamed (K1).

-- Step 2: drop every incoming FK of finish_goods and raw_materials that moves, then the QC chain.
ALTER TABLE "discontinue_anchors" DROP CONSTRAINT "discontinue_anchors_anchor_rm_id_fkey";
ALTER TABLE "discontinue_anchors" DROP CONSTRAINT "discontinue_anchors_fg_id_fkey";
ALTER TABLE "fg_recipe_items" DROP CONSTRAINT "fg_recipe_items_rm_id_fkey";
ALTER TABLE "fg_recipes" DROP CONSTRAINT "fg_recipes_fg_id_fkey";
ALTER TABLE "fg_safety_stocks" DROP CONSTRAINT "fg_safety_stocks_fg_id_fkey";
ALTER TABLE "finish_good_forecast_params" DROP CONSTRAINT "finish_good_forecast_params_fg_id_fkey";
ALTER TABLE "forecasts" DROP CONSTRAINT "forecasts_fg_id_fkey";
ALTER TABLE "prodev_projection_members" DROP CONSTRAINT "prodev_projection_members_fg_id_fkey";
ALTER TABLE "prodev_projection_members" DROP CONSTRAINT "prodev_projection_members_reference_fg_id_fkey";
ALTER TABLE "prodev_recommendation_corrections" DROP CONSTRAINT "prodev_recommendation_corrections_rm_id_fkey";
ALTER TABLE "purchase_approval_corrections" DROP CONSTRAINT "purchase_approval_corrections_anchor_rm_id_fkey";
ALTER TABLE "purchase_order_items" DROP CONSTRAINT "purchase_order_items_rm_id_fkey";
ALTER TABLE "qc_handover_items" DROP CONSTRAINT "qc_handover_items_fg_id_fkey";
ALTER TABLE "raw_material_forecast_params" DROP CONSTRAINT "raw_material_forecast_params_rm_id_fkey";
ALTER TABLE "rm_anchor_group_items" DROP CONSTRAINT "rm_anchor_group_items_rm_id_fkey";
ALTER TABLE "rm_forecasts" DROP CONSTRAINT "rm_forecasts_rm_id_fkey";
ALTER TABLE "rm_need_overrides" DROP CONSTRAINT "rm_need_overrides_rm_id_fkey";
ALTER TABLE "rm_planning_note_revisions" DROP CONSTRAINT "rm_planning_note_revisions_rm_id_fkey";
ALTER TABLE "rm_planning_notes" DROP CONSTRAINT "rm_planning_notes_rm_id_fkey";
ALTER TABLE "rm_planning_visibilities" DROP CONSTRAINT "rm_planning_visibilities_rm_id_fkey";
ALTER TABLE "rm_recommendation_corrections" DROP CONSTRAINT "rm_recommendation_corrections_rm_id_fkey";
ALTER TABLE "rm_safety_stocks" DROP CONSTRAINT "rm_safety_stocks_rm_id_fkey";
ALTER TABLE "rm_work_order_changes" DROP CONSTRAINT "rm_work_order_changes_rm_id_fkey";
ALTER TABLE "rm_work_orders" DROP CONSTRAINT "rm_work_orders_rm_id_fkey";
ALTER TABLE "supplier_materials" DROP CONSTRAINT "supplier_materials_raw_material_id_fkey";
ALTER TABLE "qc_lots" DROP CONSTRAINT "qc_lots_incoming_item_fkey";
ALTER TABLE "qc_incoming_items" DROP CONSTRAINT "qc_incoming_items_po_item_fkey";

-- Step 3: remap the RM id of each merged pair to its item id (the FG id) in every RM child,
-- chain columns included. item_legacy_refs is the one mapping (IM18); an unpaired RM keeps its id.
UPDATE "supplier_materials" t SET "raw_material_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."raw_material_id" = r."source_id";
UPDATE "raw_material_forecast_params" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_forecasts" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_safety_stocks" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_need_overrides" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_planning_visibilities" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "fg_recipe_items" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_work_orders" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_work_order_changes" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_recommendation_corrections" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_planning_notes" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_planning_note_revisions" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "prodev_recommendation_corrections" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "rm_anchor_group_items" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "discontinue_anchors" t SET "anchor_rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."anchor_rm_id" = r."source_id";
UPDATE "purchase_approval_corrections" t SET "anchor_rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."anchor_rm_id" = r."source_id";
UPDATE "purchase_order_items" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "qc_incoming_items" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";
UPDATE "qc_lots" t SET "rm_id" = r."item_id" FROM "item_legacy_refs" r WHERE r."source" = 'RM' AND r."item_id" <> r."source_id" AND t."rm_id" = r."source_id";

-- Step 4: add each FK on its new target with its new onDelete (data.md "FK graph"), then the chain.
-- Adding a FK validates every row, so step 5 (RC7: every child row joins its new target, a role row
-- or items) holds here.
ALTER TABLE "finish_good_forecast_params" ADD CONSTRAINT "finish_good_forecast_params_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_good_details"("item_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "forecasts" ADD CONSTRAINT "forecasts_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_good_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fg_safety_stocks" ADD CONSTRAINT "fg_safety_stocks_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_good_details"("item_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fg_recipes" ADD CONSTRAINT "fg_recipes_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_good_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fg_recipe_items" ADD CONSTRAINT "fg_recipe_items_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rm_recommendation_corrections" ADD CONSTRAINT "rm_recommendation_corrections_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rm_planning_notes" ADD CONSTRAINT "rm_planning_notes_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rm_planning_note_revisions" ADD CONSTRAINT "rm_planning_note_revisions_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_good_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "prodev_projection_members" ADD CONSTRAINT "prodev_projection_members_reference_fg_id_fkey" FOREIGN KEY ("reference_fg_id") REFERENCES "finish_good_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "prodev_recommendation_corrections" ADD CONSTRAINT "prodev_recommendation_corrections_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_good_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "discontinue_anchors" ADD CONSTRAINT "discontinue_anchors_anchor_rm_id_fkey" FOREIGN KEY ("anchor_rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rm_work_order_changes" ADD CONSTRAINT "rm_work_order_changes_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- A supplier price (IM26) and a PO line (IM15: RM, FG, or general item) reference the item itself.
ALTER TABLE "supplier_materials" ADD CONSTRAINT "supplier_materials_raw_material_id_fkey" FOREIGN KEY ("raw_material_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_approval_corrections" ADD CONSTRAINT "purchase_approval_corrections_anchor_rm_id_fkey" FOREIGN KEY ("anchor_rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "raw_material_forecast_params" ADD CONSTRAINT "raw_material_forecast_params_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rm_forecasts" ADD CONSTRAINT "rm_forecasts_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rm_safety_stocks" ADD CONSTRAINT "rm_safety_stocks_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rm_need_overrides" ADD CONSTRAINT "rm_need_overrides_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rm_planning_visibilities" ADD CONSTRAINT "rm_planning_visibilities_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rm_anchor_group_items" ADD CONSTRAINT "rm_anchor_group_items_rm_id_fkey" FOREIGN KEY ("rm_id") REFERENCES "raw_material_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "qc_handover_items" ADD CONSTRAINT "qc_handover_items_fg_id_fkey" FOREIGN KEY ("fg_id") REFERENCES "finish_good_details"("item_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The QC chain, unchanged definitions (20261019090000_qc_incoming), after its parent FK.
ALTER TABLE "qc_incoming_items" ADD CONSTRAINT "qc_incoming_items_po_item_fkey" FOREIGN KEY ("po_item_id", "po_id", "rm_id") REFERENCES "purchase_order_items"("id", "po_id", "rm_id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "qc_lots" ADD CONSTRAINT "qc_lots_incoming_item_fkey" FOREIGN KEY ("incoming_item_id", "incoming_id", "po_item_id", "rm_id") REFERENCES "qc_incoming_items"("id", "incoming_id", "po_item_id", "rm_id") ON DELETE RESTRICT ON UPDATE CASCADE;
