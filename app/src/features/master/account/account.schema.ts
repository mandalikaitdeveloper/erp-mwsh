import { z } from "zod";

export const ACCOUNT_STATUS = ["PENDING", "ACTIVE", "SUSPENDED"] as const;
export const AccountStatusSchema = z.enum(ACCOUNT_STATUS);
export type AccountStatusDTO = z.infer<typeof AccountStatusSchema>;

export const ACCOUNT_SORT_KEYS = ["created_at", "updated_at", "email", "first_name"] as const;

export const QueryAccountSchema = z.object({
    page: z.number().int().positive().default(1).optional(),
    take: z.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    role: z.string().trim().min(1).optional(),
    exclude_role: z.string().trim().min(1).optional(),
    status: AccountStatusSchema.optional(),
    sortBy: z.enum(ACCOUNT_SORT_KEYS).default("created_at").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryAccountDTO = z.infer<typeof QueryAccountSchema>;

export const InlineRoleSchema = z.object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
});

export const ResponseAccountListItemSchema = z.object({
    id: z.string(),
    email: z.string(),
    first_name: z.string(),
    last_name: z.string().nullable(),
    photo: z.string().nullable(),
    status: AccountStatusSchema,
    role: InlineRoleSchema,
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseAccountListItemDTO = z.infer<typeof ResponseAccountListItemSchema>;
