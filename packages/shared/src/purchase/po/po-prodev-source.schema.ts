import { z } from "zod";

// "Termasuk Prodev" label of a PO line (BR11). A separate endpoint, not a field of the strict PO item (L034).
const MAX_PO_ITEM_SLUGS = 100;
const MAX_PO_ITEM_SLUG_LENGTH = 255;

const poItemSlug = z.string().trim().min(1, "Slug baris PO tidak valid").max(MAX_PO_ITEM_SLUG_LENGTH, "Slug baris PO maksimal 255 karakter");

export const QueryPurchaseOrderProdevSourceSchema = z.object({
  // Comma-separated `items[].slug` or `line.slug` values; the output is the list.
  po_item_slugs: z.string("Slug baris PO wajib diisi")
    .max(MAX_PO_ITEM_SLUGS * (MAX_PO_ITEM_SLUG_LENGTH + 1), "Daftar slug baris PO terlalu panjang")
    .transform((value) => value.split(","))
    .pipe(z.array(poItemSlug).min(1).max(MAX_PO_ITEM_SLUGS, "Maksimal 100 baris PO sekali cek")),
}).strict();
export type QueryPurchaseOrderProdevSourceDTO = z.infer<typeof QueryPurchaseOrderProdevSourceSchema>;

export const ResponsePurchaseOrderProdevSourceSchema = z.object({
  // Lines the actor cannot read are left out. A line without a Prodev allocation has an empty list.
  items: z.array(z.object({
    po_item_slug: z.string(),
    projections: z.array(z.object({
      projection_id: z.guid(), name: z.string(), finished: z.boolean(),
    }).strict()),
  }).strict()),
}).strict();
export type ResponsePurchaseOrderProdevSourceDTO = z.infer<typeof ResponsePurchaseOrderProdevSourceSchema>;
