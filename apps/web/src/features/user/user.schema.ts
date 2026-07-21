import { STATUS } from "@erp/shared/enums";
import {
    RequestUserSchema,
    type RequestUserDTO,
    ResponseUserSchema,
    type ResponseUserDTO,
    QueryUserSchema,
    type QueryUserDTO,
} from "@erp/shared/user/user.schema";

export { RequestUserSchema, type RequestUserDTO };
export { ResponseUserSchema, type ResponseUserDTO };
export { QueryUserSchema, type QueryUserDTO };

export type QueryUserOutputDTO = import("zod").infer<typeof QueryUserSchema>;

export const STATUS_OPTIONS = STATUS.map((s) => ({ value: s, label: s }));
export { STATUS as USER_STATUS };
