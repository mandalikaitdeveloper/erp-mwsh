import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
  QueryUserSchema,
  RequestUserSchema,
  ParamUserSchema,
} from "./user.schema.js";
import {
  listUsersHandler,
  listPositionOptionsHandler,
  getUserHandler,
  createUserHandler,
  updateUserProfileHandler,
  changeUserPositionHandler,
  changeUserStatusHandler,
  resetUserPasswordHandler,
  hardDeleteUserHandler,
} from "./user.controller.js";
import type { RequestUser } from "../../../types/index.js";

const userRoute = new Hono<{ Variables: { user: RequestUser } }>();

userRoute.get(    "/",
  requirePerm("user:read"),
  validate("query", QueryUserSchema),
  listUsersHandler);

userRoute.get(    "/position-options",
  requirePerm("user:read"),
  listPositionOptionsHandler);

userRoute.get(    "/:id",
  requirePerm("user:read"),
  validate("param", ParamUserSchema),
  getUserHandler);

userRoute.post(   "/",
  requirePerm("user:create"),
  validate("json",  RequestUserSchema.omit({ status: true })),
  createUserHandler);

userRoute.patch(  "/:id/profile",
  requirePerm("user:update"),
  validate("param", ParamUserSchema),
  validate("json",  RequestUserSchema.pick({ first_name: true, last_name: true }).partial()
    .refine((d) => Object.keys(d).some((k) => d[k as keyof typeof d] !== undefined), { message: 'Minimal satu field harus diisi' })),
  updateUserProfileHandler);

userRoute.patch(  "/:id/position",
  requirePerm("user:update"),
  validate("param", ParamUserSchema),
  validate("json",  RequestUserSchema.pick({ position_id: true })),
  changeUserPositionHandler);

userRoute.patch(  "/:id/status",
  requirePerm("user:update"),
  validate("param", ParamUserSchema),
  validate("json",  RequestUserSchema.pick({ status: true })),
  changeUserStatusHandler);

userRoute.post(   "/:id/reset-password",
  requirePerm("user:update"),
  validate("param", ParamUserSchema),
  validate("json",  RequestUserSchema.pick({ password: true })),
  resetUserPasswordHandler);

userRoute.delete( "/:id/hard",
  requirePerm("user:delete"),
  validate("param", ParamUserSchema),
  hardDeleteUserHandler);

export default userRoute;
