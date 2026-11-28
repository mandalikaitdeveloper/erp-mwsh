import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { zPaginated } from "../../lib/paginated.js";

// RM note per month ("Catatan"): docs/modules/forecast/rm-notes/. The wire name of the note text
// is `text`; the DB column is `note`. The bound mirrors VarChar(2000) of rm_planning_notes.
export const RM_NOTE_MAX_LENGTH = 2000;

const month = z.number("Bulan harus berupa angka").int("Bulan tidak valid").min(1, "Bulan tidak valid").max(12, "Bulan tidak valid");
const year = z.number("Tahun harus berupa angka").int("Tahun tidak valid").min(2000, "Tahun tidak valid").max(2100, "Tahun tidak valid");

// BR2: the request text is 0–2000 characters and keeps line breaks. The service trims it; an
// empty text after trim clears the note (BR3). BR5: `version` is the version the client read, 0 = no note.
export const RequestRmNoteSaveSchema = z.object({
  month,
  year,
  text: z.string("Catatan harus berupa teks").max(RM_NOTE_MAX_LENGTH, "Catatan maksimal 2000 karakter"),
  version: z.number("Versi harus berupa angka").int("Versi tidak valid").min(0, "Versi tidak valid"),
}).strict();
export type RequestRmNoteSaveDTO = z.infer<typeof RequestRmNoteSaveSchema>;

export const ParamRmNoteSchema = z.object({ rm_slug: z.string().trim().min(1, "RM wajib diisi").max(150) });
export type ParamRmNoteDTO = z.infer<typeof ParamRmNoteSchema>;

// One period (month and year together) or all months. The service applies `take ?? 20`, so the window counts 20.
export const QueryRmNoteHistorySchema = withListWindow(z.object({
  page: zQueryNumber.pipe(z.number().int().min(1)).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).optional(),
  month: zQueryNumber.pipe(month).optional(),
  year: zQueryNumber.pipe(year).optional(),
}).strict().refine(
  (query) => (query.month === undefined) === (query.year === undefined),
  { message: "Bulan dan tahun harus diisi bersama", path: ["month"] },
), { defaultTake: 20 });
export type QueryRmNoteHistoryDTO = z.infer<typeof QueryRmNoteHistorySchema>;

// The current note of one RM and month, on the RM list row and the Discontinue material row.
export const ResponseRmNoteSchema = z.object({
  text: z.string(),
  version: z.number().int().positive(),
  updated_by: z.string(),
  updated_at: zDate,
});
export type ResponseRmNoteDTO = z.infer<typeof ResponseRmNoteSchema>;

// One revision: text_before null = created, text_after null = cleared, else changed.
export const ResponseRmNoteHistorySchema = z.object({
  id: z.string(),
  month: z.number().int(),
  year: z.number().int(),
  text_before: z.string().nullable(),
  text_after: z.string().nullable(),
  version_after: z.number().int().nonnegative(),
  changed_by: z.string(),
  changed_at: zDate,
});
export type ResponseRmNoteHistoryDTO = z.infer<typeof ResponseRmNoteHistorySchema>;

export const ResponseRmNoteHistoryListSchema = zPaginated(ResponseRmNoteHistorySchema, QueryRmNoteHistorySchema);
export type ResponseRmNoteHistoryListDTO = z.infer<typeof ResponseRmNoteHistoryListSchema>;
// Temporary alias until #537 T12.
export const ResponseRmNoteListHistorySchema = ResponseRmNoteHistoryListSchema;
export type ResponseRmNoteListHistoryDTO = ResponseRmNoteHistoryListDTO;

// Save response: the current note after the save, or null after a clear.
export const ResponseRmNoteSaveSchema = ResponseRmNoteSchema.nullable();
export type ResponseRmNoteSaveDTO = z.infer<typeof ResponseRmNoteSaveSchema>;
