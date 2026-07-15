import { z } from "zod";

import {
    RequestUserSchema,
    type RequestUserDTO,
    ResponseUserSchema as SharedResponseUserSchema,
    QueryUserSchema as SharedQueryUserSchema,
} from "@erp/shared/user/user.schema";

export const USER_STATUS = ["PENDING", "ACTIVE", "SUSPENDED"] as const;
export const UserStatusSchema = z.enum(USER_STATUS);
export type UserStatusDTO = z.infer<typeof UserStatusSchema>;

export const STATUS_OPTIONS = USER_STATUS.map((s) => ({ value: s, label: s }));

// Request uses shared schema (email .transform shared wins).
// Re-export so consumers get the same import path.
export { RequestUserSchema };
export type { RequestUserDTO };

export const CreateUserSchema = RequestUserSchema.omit({ status: true });
export type CreateUserDTO = z.input<typeof CreateUserSchema>;

export const UpdateProfileSchema = RequestUserSchema.pick({
    first_name: true,
    last_name: true,
})
    .partial()
    .refine((d) => d.first_name !== undefined || d.last_name !== undefined, {
        message: "Minimal satu field harus diisi",
    });
export type UpdateProfileDTO = z.input<typeof UpdateProfileSchema>;

export const ChangePositionSchema = RequestUserSchema.pick({ position_id: true });
export type ChangePositionDTO = z.input<typeof ChangePositionSchema>;

export const ChangeStatusSchema = RequestUserSchema.pick({ status: true });
export type ChangeStatusDTO = z.input<typeof ChangeStatusSchema>;

// Response overrides status to use the local UserStatusSchema for consistency.
export const ResponseUserSchema = SharedResponseUserSchema.extend({
    status: UserStatusSchema,
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

export const ResponseUserListSchema = z.object({
    items: z.array(ResponseUserSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
});
export type ResponseUserListDTO = z.infer<typeof ResponseUserListSchema>;

export const QueryUserSchema = SharedQueryUserSchema.extend({
    status: UserStatusSchema.optional(),
    // Router search params arrive as real booleans (JSON-parsed), while the
    // shared schema's stringbool expects query-string "true"/"false".
    deleted: z.boolean().optional(),
});
export type QueryUserDTO = z.input<typeof QueryUserSchema>;
export type QueryUserOutputDTO = z.infer<typeof QueryUserSchema>;
