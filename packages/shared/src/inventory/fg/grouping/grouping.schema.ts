import { z } from "zod";
import { RequestForecastGroupAssignmentSchema } from "../../../forecast/settings/group.schema.js";

export const RequestFGGroupingChangeSchema = z.object({
  current: z.object({
    id: z.guid({ message: "Grup awal tidak valid" }),
    version: z.number({ message: "Versi grup wajib berupa angka" })
      .int("Versi grup harus bilangan bulat")
      .positive("Versi grup harus lebih dari 0"),
  }, { message: "Grup awal tidak valid; isi objek grup atau null" }).strict().nullable(),
  next: RequestForecastGroupAssignmentSchema.nullable(),
}, { message: "Perubahan grup tidak valid" }).strict().refine((value) => !value.current || !value.next
  || value.current.id !== value.next.id
  || value.current.version === value.next.version, {
  message: "Versi grup yang sama harus konsisten",
  path: ["next", "version"],
});
export type RequestFGGroupingChangeDTO = z.input<typeof RequestFGGroupingChangeSchema>;
