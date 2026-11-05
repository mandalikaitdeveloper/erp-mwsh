# Forecast Recipes (BOM)

## 0. Meta

Base: `/api/app/forecast/recipe`. Source: `apps/api/src/modules/application/forecast/recipe/`. Tests: `apps/api/src/test/forecast/recipe/`. Models: FGRecipe, FGRecipeItem. Import lifecycle state is Redis/BullMQ only; no import-specific Prisma model or migration.

Recipes attach an ordered list of RM ingredient rows to an existing FG. Duplicate ingredients remain separate rows. FG Others are eligible; deleted FG and deleted/Others RM are excluded.

Browsing list/detail, pagination totals, CSV and print reports exclude FG with
status `DISCONTINUE` or `NEW_LAUNCHING`; direct detail requests return404.
Stored recipes remain intact for later activation. Pending/Active/Favourite
composition browsing retains its existing behavior. Actual BOM calculations and
RM/Recommendation source allocation use the Forecast FG statuses `ACTIVE` and
`FAVOURITE` (`FORECAST_ELIGIBLE_FG_STATUSES`, since 2026-11-05). `NEW_LAUNCHING`
stays excluded until the planned Prodev module. Finalized Forecast membership
remains frozen. A FINALIZED RM period keeps its stored rows and its Work Order
lock; its FG_BOM Recommendation is read live from the current recipe and FG
status.

## 1. Scope and endpoints

| Method | Path (relative to base) | Permission | Success | Input |
| --- | --- | --- | --- | --- |
| GET | / | read | 200 | QueryFGRecipeSchema plus optional `start_month`/`start_year`/`horizon`; items carry an optional `calculation` projection |
| GET | /lookup/materials | write | 200 | QueryFGRecipeSchema |
| GET | /materials/:rm_slug | read | 200 | ParamRecipeMaterialSchema + QueryRecipeMaterialSchema; supplier/price also require `inventory:rm:read` |
| GET | /:fg_slug | read | 200 | ParamFGRecipeSchema |
| PUT | /:fg_slug | write | 200 | RequestFGRecipeSchema |
| DELETE | /:fg_slug | write | 200 | ParamFGRecipeSchema |
| GET | /export/csv | read | 200 CSV attachment | QueryFGRecipeExportSchema |
| GET | /export/print | read | 200 JSON report rows | QueryFGRecipeExportSchema |
| POST | /import/preview | write | 201 | multipart file (CSV) |
| GET | /import/preview/:import_id | write | 200 | UUID |
| POST | /import/execute | write | 202 | RequestFGRecipeImportSchema |
| GET | /import/status/:import_id | write | 200 | UUID |

Exports include every matching row rather than only the current page. `without_recipe` CSV is a three-column follow-up list, not an import template. PDF uses the browser print/save dialog; no PDF endpoint. The report signature identifies the active `/me` user by full name, position, and division. XLSX import is outside this feature.

### 1.1 BOM forecast calculations (implemented)

Read-only period-aware calculations sit on top of the recipe base. `GET /` accepts optional `start_month`, `start_year`, `horizon` (defaults: current UTC month, 4; input range 1–12, normalized to at least 4 months; validated against `isForecastPeriodRangeValid`) and enriches each paged item with an optional `calculation` (`ResponseFGRecipeBOMSchema`). Existing composition-only payloads stay valid because `calculation` is optional, and the `without_recipe` tab performs no Forecast/Safety/stock/issuance reads.

`GET /materials/:rm_slug` returns `ResponseRecipeMaterialSchema`, a discriminated union on `commercial_access`. It aggregates every eligible FG using the RM, uses RM stock from the exact selected month, clamped to zero, once, and returns `stock`, `total_requirement`, `stock_gap`, `complete`, `affected_fg_count`, per-FG `allocations`, and period `totals`. Supplier/price/currency metadata is omitted unless the actor holds `inventory:rm:read`. `commercial.price` remains the native supplier unit price; `commercial.currency` is IDR/USD/CNY/EUR/JPY, or null when no preferred supplier exists. No exchange-rate conversion is applied. RM identity, deletion check, supplier, allocations and stock share one RepeatableRead snapshot. Register `/materials/:rm_slug` before the dynamic `/:fg_slug` route.

Status codes: 200 standard `sendSuccess` envelope (empty allocations still 200); 401 unauthenticated/inactive; 403 missing `forecast:recipe:read`; 404 RM absent or deleted (`RM tidak ditemukan`); 422 invalid query/slug/period range. Validation messages are Bahasa Indonesia. Missing Forecast (`Belum ada Forecast`) is distinct from a stored zero; incomplete totals keep their known sums and set `complete=false`.

## 2. Architecture and flow

```mermaid
flowchart LR
  CSV --> Preview[Parse and resolve FG/RM]
  Preview --> Redis[Owned preview cache]
  Redis --> Execute[Explicit replace or append]
  Execute --> Queue[BullMQ job keyed by import UUID]
  Queue --> Worker[Separate worker process]
  Worker --> Tx[Atomic ingredient mutation]
  Tx --> Result[Redis result summary]
  Result --> Status[BullMQ job status]
```

Preview HTTP responses contain codes/barcodes and validation rows; internal FG/RM IDs exist only in the backend snapshot. Redis stores the owned snapshot compressed with gzip-base64; legacy uncompressed entries remain readable until expiry. Full rows are retained, with the existing file/row limits and TTL; compression does not guarantee a fixed total memory budget. Roll out API and worker together: updated workers can read legacy snapshots; older workers cannot read the new compressed encoding.

Preview expires after 300 seconds. Execute extends it to 3600 seconds; each chunk renews TTL. BullMQ owns lifecycle state and Redis stores the temporary result summary for active/retried jobs. Completed jobs retain for up to one hour or 100 jobs; failed jobs retain. Missing retained jobs return 404 for status. A new upload is required after queue eviction; no database fallback exists.

Limits: file 10 MiB; multipart 11 MiB; 50,000 nonempty data rows; CSV record 102,400 characters. Export cap 50,000 material rows (or FG rows for missing recipes), counted before materialization in a repeatable-read transaction. Queue: three attempts, exponential backoff starting at 5 seconds; one worker concurrency.

Import groups by exact trimmed FG CODE and resolves exact trimmed RM BARCODE. Quantity is positive, below 1 trillion, at most six decimals; CSV uses a dot. Flags are exactly TRUE/FALSE. Description must be consistent within a group. Any invalid row skips the whole FG group. Missing/overlong FG codes produce orphan row errors. Source row numbers refer to parsed CSV record positions (header is row 1).

Replace removes old ingredients only for valid uploaded groups and takes CSV description. Append preserves old ingredient order and appends CSV rows; populated recipes retain their description, while new/empty recipes take CSV description. Result outcome is created when the prior recipe had zero ingredient rows (including an empty header), otherwise replaced/appended according to mode. A new upload is a new operation and append will append again. Formula-like text is protected by the reversible shared `'ERP-TEXT:` marker; null barcode remains blank on export and fails import with a helpful message.

## 3. DTO/schema (canonical source)

The following blocks are verbatim from `packages/shared/src/forecast/recipe/recipe.schema.ts` and `import/import.schema.ts`, plus `materials/materials.schema.ts`. Backend re-exports and frontend directly imports these contracts.

```ts
import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "../forecast-period.js";

const RecipeItemInputSchema = z.object({
  rm_slug: z.string().trim().min(1, "RM tidak valid").max(255),
  quantity: z.number({ message: "Kuantitas wajib berupa angka" })
    .min(0.000001, "Kuantitas minimal 0.000001")
    .lt(1_000_000_000_000, "Kuantitas harus kurang dari 1 triliun")
    .refine((value) => Number(value.toFixed(6)) === value, "Kuantitas maksimal 6 angka desimal"),
  use_size_calc: z.boolean().optional().default(false),
});

export const RequestFGRecipeSchema = z.object({
  description: z.string().trim().max(500).nullable().optional(),
  items: z.array(RecipeItemInputSchema, { message: "Item resep tidak boleh kosong" })
    .min(1, "Resep minimal punya 1 bahan baku"),
});
export type RequestFGRecipeDTO = z.input<typeof RequestFGRecipeSchema>;

const bomPeriodFields = {
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)),
};

export const QueryFGRecipeBOMSchema = z.object(bomPeriodFields).transform(value => ({ ...value, horizon: Math.max(4, value.horizon) })).refine(
  (value) => isForecastPeriodRangeValid(value.start_year, value.start_month, value.horizon),
  { message: FORECAST_PERIOD_RANGE_ERROR },
);
export type QueryFGRecipeBOMDTO = z.infer<typeof QueryFGRecipeBOMSchema>;

const bomPeriodSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int(),
});

const bomAmountSchema = z.discriminatedUnion("available", [
  z.object({ available: z.literal(true), value: z.number().finite() }),
  z.object({ available: z.literal(false), value: z.null() }),
]);

const bomMonthlySchema = z.object({
  month: bomPeriodSchema.shape.month,
  year: bomPeriodSchema.shape.year,
  amount: bomAmountSchema,
});

export const ResponseFGRecipeBOMSchema = z.object({
  period: QueryFGRecipeBOMSchema,
  eligible: z.boolean(),
  history: z.array(bomMonthlySchema).length(4),
  forecast: z.array(bomMonthlySchema).min(1).max(12),
  safety_stock: bomAmountSchema,
  ingredients: z.array(z.object({
    line_index: z.number().int().nonnegative(),
    rm_slug: z.string(),
    valid: z.boolean(),
    monthly: z.array(bomMonthlySchema).min(1).max(12),
    safety_stock: bomAmountSchema,
  })),
});
export type ResponseFGRecipeBOMDTO = z.infer<typeof ResponseFGRecipeBOMSchema>;

export const ResponseFGRecipeSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_unit: z.string().nullable(),
  description: z.string().nullable(),
  items: z.array(z.object({
    rm_slug: z.string(),
    rm_name: z.string(),
    rm_barcode: z.string().nullable(),
    rm_unit: z.string().nullable(),
    quantity: z.number(),
    use_size_calc: z.boolean(),
  })),
  item_count: z.number().int(),
  updated_by: z.string().nullable(),
  updated_at: zDate,
  calculation: ResponseFGRecipeBOMSchema.optional(),
});
export type ResponseFGRecipeDTO = z.infer<typeof ResponseFGRecipeSchema>;

export const ResponseFGRecipeMaterialOptionSchema = z.object({
  slug: z.string(),
  name: z.string(),
  barcode: z.string().nullable(),
});
export type ResponseFGRecipeMaterialOptionDTO = z.infer<typeof ResponseFGRecipeMaterialOptionSchema>;

export const QueryFGRecipeSchema = z.object({
  search: z.string().optional(),
  category_slug: z.string().trim().min(1).max(100).optional(),
  size: zQueryNumber.pipe(z.number().int().positive()).optional(),
  recipe_state: z.enum(["all", "with_recipe", "without_recipe"]).default("all").optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25).optional(),
  sortBy: z.enum(["fg_name", "fg_code", "updated_at"]).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
  start_month: bomPeriodFields.start_month.optional(),
  start_year: bomPeriodFields.start_year.optional(),
  horizon: bomPeriodFields.horizon.optional(),
});
export type QueryFGRecipeDTO = z.infer<typeof QueryFGRecipeSchema>;

export const QueryFGRecipeExportSchema = z.object({
  recipe_state: z.enum(["with_recipe", "without_recipe"]),
  search: z.string().optional(),
  category_slug: z.string().trim().min(1).max(100).optional(),
  size: zQueryNumber.pipe(z.number().int().positive()).optional(),
  sortBy: z.enum(["fg_name", "fg_code", "updated_at"]).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryFGRecipeExportDTO = z.infer<typeof QueryFGRecipeExportSchema>;

export const ResponseFGRecipeReportSchema = z.object({
  fg_code: z.string(),
  fg_name: z.string(),
  fg_unit: z.string().nullable(),
  description: z.string().nullable(),
  rm_barcode: z.string().nullable(),
  rm_name: z.string().nullable(),
  rm_unit: z.string().nullable(),
  quantity: z.number().nullable(),
  use_size_calc: z.boolean().nullable(),
});
export type ResponseFGRecipeReportDTO = z.infer<typeof ResponseFGRecipeReportSchema>;

export const ParamFGRecipeSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150),
});
export type ParamFGRecipeDTO = z.infer<typeof ParamFGRecipeSchema>;

const recipePaginationFields = {
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryFGRecipeSchema,
};
export const ResponseFGRecipeListSchema = z.object({ ...recipePaginationFields, items: z.array(ResponseFGRecipeSchema) });
export type ResponseFGRecipeListDTO = z.infer<typeof ResponseFGRecipeListSchema>;
export const ResponseFGRecipeMaterialListSchema = z.object({ ...recipePaginationFields, items: z.array(ResponseFGRecipeMaterialOptionSchema) });
export type ResponseFGRecipeMaterialListDTO = z.infer<typeof ResponseFGRecipeMaterialListSchema>;
export const ResponseFGRecipeDeleteSchema = z.object({ message: z.string() });
export type ResponseFGRecipeDeleteDTO = z.infer<typeof ResponseFGRecipeDeleteSchema>;
```

```ts
import { z } from "zod";
import { RequestFGRecipeSchema } from "../recipe.schema.js";

export const RECIPE_CSV_TEXT_MARKER = "'ERP-TEXT:";

export const encodeRecipeCsvText = (value: string): string =>
  /^[\s]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) || value.startsWith(RECIPE_CSV_TEXT_MARKER)
    ? RECIPE_CSV_TEXT_MARKER + value
    : value;

export const decodeRecipeCsvText = (value: string): string =>
  value.startsWith(RECIPE_CSV_TEXT_MARKER) ? value.slice(RECIPE_CSV_TEXT_MARKER.length) : value;

export const FG_RECIPE_IMPORT_HEADERS = {
  fg_code: "FG CODE",
  fg_name: "FG NAME",
  fg_unit: "FG UNIT",
  description: "DESCRIPTION",
  rm_barcode: "RM BARCODE",
  rm_name: "RM NAME",
  rm_unit: "RM UNIT",
  quantity: "QUANTITY",
  use_size_calc: "USE SIZE CALC",
} as const;

export const FG_RECIPE_IMPORT_REQUIRED_HEADERS = [
  "FG CODE",
  "DESCRIPTION",
  "RM BARCODE",
  "QUANTITY",
  "USE SIZE CALC",
] as const;

export const RecipeImportModeSchema = z.enum(["replace", "append"]);
export type RecipeImportModeDTO = z.infer<typeof RecipeImportModeSchema>;

export const RecipeImportStateSchema = z.enum(["queued", "active", "completed", "failed"]);
export type RecipeImportStateDTO = z.infer<typeof RecipeImportStateSchema>;

const csvText = z.string().transform(decodeRecipeCsvText).pipe(z.string().trim());
const quantity = z.string().trim()
  .regex(/^\d+(?:\.\d{1,6})?$/, "Kuantitas harus berupa angka dengan maksimal 6 desimal")
  .transform(Number)
  .pipe(RequestFGRecipeSchema.shape.items.element.shape.quantity);

export const FGRecipeImportRowSchema = z.object({
  "FG CODE": csvText.pipe(z.string().min(1).max(255)),
  DESCRIPTION: csvText.pipe(z.string().max(500)).transform((value) => value || null),
  "RM BARCODE": csvText.pipe(z.string().min(1, "Barcode bahan baku belum tersedia. Lengkapi barcode pada master RM sebelum mengimpor resep ini.").max(50)),
  QUANTITY: quantity,
  "USE SIZE CALC": z.enum(["TRUE", "FALSE"]).transform((value) => value === "TRUE"),
});
export type FGRecipeImportRowDTO = z.infer<typeof FGRecipeImportRowSchema>;

export const RecipeImportIssueSchema = z.object({
  row_number: z.number().int().min(2),
  message: z.string(),
});
export type RecipeImportIssueDTO = z.infer<typeof RecipeImportIssueSchema>;

export const RecipeImportPreviewRowSchema = z.object({
  row_number: z.number().int().min(2),
  fg_code: z.string(),
  rm_barcode: z.string(),
  description: z.string().nullable(),
  quantity_text: z.string(),
  use_size_calc_text: z.string(),
  errors: z.array(RecipeImportIssueSchema),
});
export type RecipeImportPreviewRowDTO = z.infer<typeof RecipeImportPreviewRowSchema>;

export const RecipeImportGroupSchema = z.object({
  fg_code: z.string(),
  description: z.string().nullable(),
  row_numbers: z.array(z.number().int().min(2)),
  items: z.array(z.object({
    rm_barcode: z.string(),
    quantity: z.number(),
    use_size_calc: z.boolean(),
    row_number: z.number().int().min(2),
  })),
  errors: z.array(RecipeImportIssueSchema),
});
export type RecipeImportGroupDTO = z.infer<typeof RecipeImportGroupSchema>;

export const ResponseFGRecipeImportPreviewSchema = z.object({
  import_id: z.uuid(),
  payload_hash: z.string().length(64),
  total_fg: z.number().int().nonnegative(),
  total_rows: z.number().int().nonnegative(),
  valid_fg: z.number().int().nonnegative(),
  invalid_fg: z.number().int().nonnegative(),
  orphan_rows: z.number().int().nonnegative(),
  rows: z.array(RecipeImportPreviewRowSchema),
  groups: z.array(RecipeImportGroupSchema),
  orphan_errors: z.array(RecipeImportIssueSchema),
});
export type ResponseFGRecipeImportPreviewDTO = z.infer<typeof ResponseFGRecipeImportPreviewSchema>;

export const RequestFGRecipeImportSchema = z.object({
  import_id: z.uuid(),
  mode: RecipeImportModeSchema,
});
export type RequestFGRecipeImportDTO = z.input<typeof RequestFGRecipeImportSchema>;

export const ParamFGRecipeImportSchema = z.object({ import_id: z.uuid() });
export type ParamFGRecipeImportDTO = z.infer<typeof ParamFGRecipeImportSchema>;

export const ResponseEnqueueFGRecipeImportSchema = z.object({
  import_id: z.uuid(),
  state: RecipeImportStateSchema,
});
export type ResponseEnqueueFGRecipeImportDTO = z.infer<typeof ResponseEnqueueFGRecipeImportSchema>;

export const RecipeImportGroupResultSchema = z.object({
  fg_code: z.string(),
  outcome: z.enum(["created", "replaced", "appended", "skipped"]),
  row_count: z.number().int().positive(),
  reasons: z.array(RecipeImportIssueSchema),
});
export type RecipeImportGroupResultDTO = z.infer<typeof RecipeImportGroupResultSchema>;

export const ResponseFGRecipeImportResultSchema = z.object({
  import_id: z.uuid(),
  total_fg: z.number().int().nonnegative(),
  total_rows: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  replaced: z.number().int().nonnegative(),
  appended: z.number().int().nonnegative(),
  skipped_fg: z.number().int().nonnegative(),
  rows_applied: z.number().int().nonnegative(),
  rows_skipped: z.number().int().nonnegative(),
  groups: z.array(RecipeImportGroupResultSchema),
  orphan_errors: z.array(RecipeImportIssueSchema),
});
export type ResponseFGRecipeImportResultDTO = z.infer<typeof ResponseFGRecipeImportResultSchema>;

export const ResponseFGRecipeImportStatusSchema = z.object({
  import_id: z.uuid(),
  state: RecipeImportStateSchema,
  progress: z.number().min(0).max(100),
  attempts_made: z.number().int().nonnegative(),
  failed_reason: z.string().nullable(),
  result: ResponseFGRecipeImportResultSchema,
});
export type ResponseFGRecipeImportStatusDTO = z.infer<typeof ResponseFGRecipeImportStatusSchema>;
```

| Boundary | Fields |
| --- | --- |
| List query | recipe_state (all/with_recipe/without_recipe), search (FG code/name or recipe RM name/barcode, ILIKE), category_slug (FG category slug), size (FG size value), page, take (max500), sortBy, sortOrder |
| Export query | required with_recipe/without_recipe, search, category_slug, size, sortBy, sortOrder; no pagination |
| Execute | UUID import_id and required replace/append mode |
| Preview | UUID/hash, FG/row counts, source rows, groups, orphan errors |
| Status | state, progress, attempts_made, failed_reason, required result |
| Result | created/replaced/appended/skipped_fg, rows_applied/rows_skipped, group reasons/orphan errors |

### Material detail contract

Canonical source: `packages/shared/src/forecast/recipe/materials/materials.schema.ts`.

```ts
import { z } from "zod";
import { SupplierCurrency } from "../../../enums.js";
import {
  QueryFGRecipeBOMSchema,
  ResponseFGRecipeBOMSchema,
} from "../recipe.schema.js";

export const QueryRecipeMaterialSchema = QueryFGRecipeBOMSchema;
export type QueryRecipeMaterialDTO = z.infer<typeof QueryRecipeMaterialSchema>;

export const ParamRecipeMaterialSchema = z.object({
  rm_slug: z.string().trim().min(1).max(255),
});
export type ParamRecipeMaterialDTO = z.infer<typeof ParamRecipeMaterialSchema>;

const commercialSchema = z.object({
  supplier: z.string().nullable(),
  category: z.string().nullable(),
  source: z.string().nullable(),
  price: z.number().finite().nullable(),
  currency: z.enum(SupplierCurrency).nullable(),
});

const totalsEntrySchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int(),
  value: z.number().finite(),
  complete: z.boolean(),
});

const allocationSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  history: ResponseFGRecipeBOMSchema.shape.history,
  monthly: ResponseFGRecipeBOMSchema.shape.forecast,
  safety_stock: ResponseFGRecipeBOMSchema.shape.safety_stock,
});

const materialFields = {
  material: z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    unit: z.string().nullable(),
  }),
  period: QueryFGRecipeBOMSchema,
  stock: z.number().finite(),
  total_requirement: z.number().finite(),
  stock_gap: z.number().finite(),
  complete: z.boolean(),
  affected_fg_count: z.number().int().nonnegative(),
  allocations: z.array(allocationSchema),
  totals: z.object({
    history: z.array(totalsEntrySchema),
    monthly: z.array(totalsEntrySchema),
    safety_stock: z.object({ value: z.number().finite(), complete: z.boolean() }),
  }),
};

export const ResponseRecipeMaterialSchema = z.discriminatedUnion("commercial_access", [
  z.object({ ...materialFields, commercial_access: z.literal(false) }).strict(),
  z.object({ ...materialFields, commercial_access: z.literal(true), commercial: commercialSchema }).strict(),
]);
export type ResponseRecipeMaterialDTO = z.infer<typeof ResponseRecipeMaterialSchema>;
```

## 4. Routing

| Method | Path (relative to base) | Permission | Success | Input |
| --- | --- | --- | --- | --- |
| GET | / | read | 200 | QueryFGRecipeSchema; optional BOM anchor/horizon |
| GET | /lookup/materials | write | 200 | QueryFGRecipeSchema |
| GET | /materials/:rm_slug | read | 200 | ParamRecipeMaterialSchema + QueryRecipeMaterialSchema; commercial metadata additionally requires inventory:rm:read |
| GET | /:fg_slug | read | 200 | ParamFGRecipeSchema |
| PUT | /:fg_slug | write | 200 | RequestFGRecipeSchema |
| DELETE | /:fg_slug | write | 200 | ParamFGRecipeSchema |
| GET | /export/csv | read | 200 CSV attachment | QueryFGRecipeExportSchema |
| GET | /export/print | read | 200 JSON report rows | QueryFGRecipeExportSchema |
| POST | /import/preview | write | 201 | multipart file (CSV) |
| GET | /import/preview/:import_id | write | 200 | UUID |
| POST | /import/execute | write | 202 | RequestFGRecipeImportSchema |
| GET | /import/status/:import_id | write | 200 | UUID |

Each permission above is prefixed `forecast:recipe:`. Import reads require write permission, including owner checks by actor email. Auth/active-account middleware is inherited from application routing. JSON/query/UUID validation returns 422. Missing/foreign sessions return 404 without owner details. Preview/execute log audit activity; status reads do not. PUT logs CREATE for a previously empty/missing BOM and UPDATE for a populated BOM; outcome is decided under the FG lock. Completed status reads the validated BullMQ returnvalue; active status reads the Redis result summary.

## 5. Database and indexes

```prisma
model FGRecipe {
  fg_id       String   @id
  description String?
  updated_by  String?
  created_at  DateTime @default(now())
  updated_at  DateTime @updatedAt

  fg    FinishGood     @relation(fields: [fg_id], references: [id], onDelete: Cascade)
  items FGRecipeItem[]

  @@index([updated_at])
  @@map("fg_recipes")
}

model FGRecipeItem {
  id            Int      @id @default(autoincrement())
  fg_id         String
  rm_id         String
  quantity      Decimal  @db.Decimal(18, 6)
  use_size_calc Boolean  @default(false)
  created_at    DateTime @default(now())
  updated_at    DateTime @updatedAt

  recipe FGRecipe    @relation(fields: [fg_id], references: [fg_id], onDelete: Cascade)
  rm     RawMaterial @relation(fields: [rm_id], references: [id], onDelete: Restrict)

  @@index([fg_id, rm_id])
  @@index([rm_id])
  @@map("fg_recipe_items")
}

```

No import-specific migration is required. Ingredient mutation remains transactional; the advisory import lock serializes concurrent work and Redis/BullMQ retain temporary lifecycle/result state.

## 6. Error catalog

Messages below are copied from implemented service/parser errors; source identifies the trigger location. Global auth, validation and upload errors are defined in the linked conventions.

| Status | Message | Source |
| --- | --- | --- |
| 404 | RM tidak ditemukan | `materials.service.ts`: missing/deleted RM |
| 400 | Hasil perhitungan BOM melebihi batas angka yang didukung | `recipe-bom.utils.ts`: non-finite or unsafe magnitude |
| 404 | FG tidak ditemukan | `recipe.service.ts` |
| 404 | FG tidak ditemukan | `recipe.service.ts` |
| 400 | Satu atau lebih bahan baku tidak ditemukan atau tidak valid | `recipe.service.ts` |
| 400 | Bahan baku tidak valid | `recipe.service.ts` |
| 404 | FG tidak ditemukan | `recipe.service.ts` |
| 400 | Satu atau lebih bahan baku tidak ditemukan atau tidak valid | `recipe.service.ts` |
| 404 | FG tidak ditemukan | `recipe.service.ts` |
| 404 | Resep belum ada utk FG ini | `recipe.service.ts` |
| 400 | Data terlalu besar. Persempit pencarian; maksimal 50.000 baris. | `recipe-export.service.ts` |
| 404 | Sesi import tidak ditemukan atau sudah kedaluwarsa | `import.service.ts` |
| 404 | Sesi import tidak ditemukan | `import.service.ts` |
| 409 | Hasil import belum lengkap; periksa status kembali | `import.service.ts` |
| 409 | Mode import berbeda dari permintaan sebelumnya | `import.service.ts` |
| 404 | Sesi import tidak ditemukan | `import.service.ts` |
| 400 | Import gagal dan tidak dapat dijalankan ulang; unggah file baru | `import.service.ts` |
| 409 | Import sedang diproses oleh permintaan lain | `import.service.ts` |
| 409 | Sesi import telah berakhir; gunakan file baru untuk operasi baru | `import.service.ts` |
| 400 | Tidak ada grup FG valid untuk diimpor | `import.service.ts` |
| 409 | Permintaan import sebelumnya tidak valid | `import.service.ts` |
| 409 | Permintaan import berbeda dari permintaan sebelumnya | `import.service.ts` |
| 404 | Sesi import tidak ditemukan | `import.service.ts` |
| 404 | Sesi import tidak ditemukan | `import.service.ts` |
| 404 | Sesi import tidak ditemukan | `import.service.ts` |
| 413 | Ukuran file maksimal 10 MiB | `import-parse.shared.ts` |
| 400 | Format CSV tidak valid | `import-parse.shared.ts` |
| 400 | Format CSV tidak valid | `import-parse.shared.ts` |
| 400 | File kosong atau hanya berisi header | `import-parse.shared.ts` |
| 400 | Header CSV duplikat | `import-parse.shared.ts` |
| 400 | File kosong atau hanya berisi header | `import-parse.shared.ts` |

## 7. Testing

Run from `apps/api`: `NODE_ENV=test bun test --serial src/test/forecast/recipe/`. Bun uses the existing `.env.test`; do not provision a separate DB or override its URL. Suites cover reads, exports, preview, lifecycle, bulk atomicity/retry, workers, and HTTP shared-schema parsing. Migration suite is separate: `bun run test:migration`.

## 8. Change checklist

Update shared contract, scoped logic tests, migration/index evidence, docs and Postman. Run API gate, frontend check/logic/UI suites, then fixed security and quality reviews. Browser/Excel evidence is recorded independently.

## 9. References

- [Conventions](../../../CONVENTIONS.md)
- [Errors](../../../ERROR_HANDLING.md)
- [Auth](../../../AUTH.md)
- [Database](../../../DATABASE.md)
- [Frontend integration](frontend-integration.md)
- [Forecast RM](../rm/README.md)

### Legacy BOM calculation correction (2026-10-06)

BOM uses ACTIVE and FAVOURITE FG. Canonical gross Forecast (MODEL/percentage mapper semantics) is reduced by opening FG stock once, chronologically, then rounded with `Math.round`. Missing Forecast contributes zero. Each ingredient requirement is `floor(round(net Forecast) × quantity × size factor)`; flagged missing/zero size has factor zero. Duplicate lines are floored separately before aggregation. Historical material usage floors actual issuance directly without rounding actual first.

Safety target uses actual issuance from the last three months (missing months = 0): `round(sum(actual)/3 × percentage)`. Positive configured safety percentage takes precedence; Others defaults to 25%, other FG to 0%. Persisted Forecast Safety Stock is not used. Safety material conversion also floors per ingredient. Total requirement excludes the separate Safety target. Stock gap is `floor(max(0, exact-month RM stock) - total requirement)`.

Legacy RELEASED production bookings cannot be deducted because Flamboyan has no corresponding reservation model. This remains an explicit parity gap. Global Forecast engine behavior is unchanged; legacy stock allocation is scoped to BOM. Existing authentication, commercial permission and native supplier currency remain enforced.


## Outlet Safety Stock and combined reserve (2026-10-09)

BOM calculation exposes `safety_stock` (existing base), `safety_stock_outlet`
(M−1 Sales, fixed 80%) and `total_safety_stock` in FG units. Ingredients expose
those same amounts converted to RM units with recipe quantity and optional FG
size. Base and Outlet quantities are each floored per ingredient using Decimal,
then added, so Total SS equals the displayed converted component sum. This does
not change the Outlet `ROUND(SD × Z)` calculation.

Material allocation detail includes the three converted components per FG and
in its totals. `total_requirement` now equals monthly material requirements plus
Total SS; `stock_gap` subtracts that requirement from physical stock. Missing or
ineligible projections preserve the existing unavailable/incomplete semantics.
New response fields are optional in the shared wire contract for old payloads,
but current calculation builders always return them.

Table reports accept `bom-safety-stock`, `bom-safety-stock-outlet` and
`bom-total-safety-stock` in FG units. Period-aware UI CSV/PDF and single-row print
use these server values and selected-period filters. Computed columns are report
fields, not recipe import fields; the no-period CSV import-template contract is
preserved. Sales replacement invalidates Recipe, material-detail and RM caches.
