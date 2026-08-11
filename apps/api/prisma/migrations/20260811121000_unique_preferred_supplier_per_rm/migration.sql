WITH ranked AS (
    SELECT id,
           ROW_NUMBER() OVER (PARTITION BY raw_material_id ORDER BY id ASC) AS position
    FROM supplier_materials
    WHERE is_preferred = TRUE
)
UPDATE supplier_materials
SET is_preferred = FALSE
WHERE id IN (SELECT id FROM ranked WHERE position > 1);

CREATE UNIQUE INDEX "supplier_materials_one_preferred_per_rm"
ON supplier_materials (raw_material_id)
WHERE is_preferred = TRUE;
