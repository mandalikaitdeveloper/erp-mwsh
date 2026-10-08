import { z } from "zod";
import { createReportRequestSchema, ResponseTableReportSchema } from "../report/report.schema.js";

import { zDate, zQueryNumber } from "../lib/boundary.js";
import { STATUS } from "../enums.js";

export const RequestUserSchema = z.object({
  email: z
    .string({ message: "Email harus berupa teks" })
    .email("Format email tidak valid")
    .max(100, "Email maksimal 100 karakter")
    .transform((v) => v.toLowerCase()),
  password: z
    .string({ message: "Password harus berupa teks" })
    .min(8, "Password minimal 8 karakter")
    .max(128, "Password maksimal 128 karakter")
    .regex(/[A-Z]/, "Password harus memiliki setidaknya satu huruf besar")
    .regex(/[a-z]/, "Password harus memiliki setidaknya satu huruf kecil")
    .regex(/[0-9]/, "Password harus memiliki setidaknya satu angka")
    .regex(
      /[^A-Za-z0-9]/,
      "Password harus memiliki setidaknya satu karakter spesial",
    ),
  position_id: z
    .string({ message: "Position ID harus berupa teks" })
    .guid("ID posisi tidak valid"),
  first_name: z
    .string({ message: "Nama depan harus berupa teks" })
    .trim()
    .min(1, "Nama depan tidak boleh kosong")
    .max(100, "Nama depan maksimal 100 karakter"),
  last_name: z
    .string({ message: "Nama belakang harus berupa teks" })
    .trim()
    .max(100, "Nama belakang maksimal 100 karakter")
    .transform((value) => value === "" ? null : value)
    .nullable()
    .optional(),
  status: z.enum(STATUS, {
    message: "Status tidak valid",
  }),
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;

export const ResponseUserSchema = z.object({
  id: z.string({ message: "ID harus berupa teks" }).guid(),
  email: z.string({ message: "Email harus berupa teks" }),
  status: z.enum(STATUS, {
    message: "Status tidak valid",
  }),
  is_restricted: z.boolean({ message: "is_restricted harus berupa boolean" }),
  position: z.object({
    id: z.string().guid(),
    name: z.string(),
    slug: z.string(),
    is_system: z.boolean(),
  }),
  profile: z.object({
    first_name: z.string(),
    last_name: z.string().nullable(),
    photo: z.string().nullable(),
    phone: z.string().nullable(),
    whatsapp: z.string().nullable(),
  }),
  created_at: zDate,
  updated_at: zDate,
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

export const QueryUserSchema = z.object({
  search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
  position_id: z
    .string({ message: "Position ID harus berupa teks" })
    .guid("ID posisi tidak valid")
    .optional(),
  status: z
    .enum(STATUS, { message: "Status tidak valid" })
    .optional(),
  page: zQueryNumber
    .pipe(z.number().int().min(1))
    .default(1)
    .optional(),
  take: zQueryNumber
    .pipe(z.number().int().min(1).max(500))
    .default(20)
    .optional(),
});
export type QueryUserDTO = z.infer<typeof QueryUserSchema>;

export const ParamUserSchema = z.object({
  id: z.guid({ message: "ID harus berupa teks" }),
});
export type ParamUserDTO = z.infer<typeof ParamUserSchema>;

const userReportColumns = z.enum(["email", "name", "first_name", "last_name", "position", "status", "created_at", "updated_at"]);
const userReportQuery = z.object({ search: QueryUserSchema.shape.search, position_id: QueryUserSchema.shape.position_id, status: QueryUserSchema.shape.status, }).strict();
export const RequestUserReportSchema = createReportRequestSchema(z.guid(), userReportQuery, userReportColumns);
export type RequestUserReportDTO = z.input<typeof RequestUserReportSchema>;
export const ResponseUserReportSchema = ResponseTableReportSchema.superRefine((report, context) => {
    report.columns.forEach((column, index) => {
        if (!userReportColumns.safeParse(column.key).success) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown User report column" });
    });
});
export type ResponseUserReportDTO = z.infer<typeof ResponseUserReportSchema>;
