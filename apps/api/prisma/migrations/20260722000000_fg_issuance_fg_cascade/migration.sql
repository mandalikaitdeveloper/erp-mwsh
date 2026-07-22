-- Replace the FG foreign key with ownership semantics: hard-deleting an FG
-- permanently removes its issuance rows. Channel deletion remains restricted.
ALTER TABLE "fg_issuances"
DROP CONSTRAINT "fg_issuances_fg_id_fkey";

ALTER TABLE "fg_issuances"
ADD CONSTRAINT "fg_issuances_fg_id_fkey"
FOREIGN KEY ("fg_id") REFERENCES "finish_goods"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

-- Remove the retired per-row issuance delete permission from persisted roles.
UPDATE "positions"
SET "permissions" = array_remove("permissions", 'inventory:fg-issuance:delete')
WHERE "permissions" @> ARRAY['inventory:fg-issuance:delete']::text[];
