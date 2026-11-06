-- Prodev quantity rules in the database (D13). General Work Orders (prodev_projection_id IS NULL) stay unconstrained.
ALTER TABLE "rm_work_orders" ADD CONSTRAINT "rm_work_orders_prodev_quantity_positive"
  CHECK ("prodev_projection_id" IS NULL OR "quantity" > 0);

ALTER TABLE "prodev_recommendation_corrections" ADD CONSTRAINT "prodev_recommendation_corrections_quantity_nonnegative"
  CHECK ("quantity" IS NULL OR "quantity" >= 0);
