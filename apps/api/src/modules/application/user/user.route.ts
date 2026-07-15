import { Hono } from "hono";
import { requireSystem } from "../../../middleware/system.js";
import { validate } from "../../../lib/validator.js";
import {
  QueryUserSchema,
  RequestUserSchema,
  RequestResetPasswordSchema,
  ParamUserSchema,
} from "./user.schema.js";
import {
  listUsersHandler,
  getUserHandler,
  createUserHandler,
  updateUserProfileHandler,
  changeUserPositionHandler,
  changeUserStatusHandler,
  resetUserPasswordHandler,
  suspendUserHandler,
  unsuspendUserHandler,
  hardDeleteUserHandler,
} from "./user.controller.js";
import type { RequestUser } from "../../../types/index.js";

const userRoute = new Hono<{ Variables: { user: RequestUser } }>();

userRoute.use(requireSystem);

userRoute.get(    "/",
  validate("query", QueryUserSchema),
  listUsersHandler);

userRoute.get(    "/:id",
  validate("param", ParamUserSchema),
  getUserHandler);

userRoute.post(   "/",
  validate("json",  RequestUserSchema.omit({ status: true })),
  createUserHandler);

userRoute.patch(  "/:id/profile",
  validate("param", ParamUserSchema),
  validate("json",  RequestUserSchema.pick({ first_name: true, last_name: true }).partial()
    .refine((d) => Object.keys(d).some((k) => d[k as keyof typeof d] !== undefined), { message: 'Minimal satu field harus diisi' })),
  updateUserProfileHandler);

userRoute.patch(  "/:id/position",
  validate("param", ParamUserSchema),
  validate("json",  RequestUserSchema.pick({ position_id: true })),
  changeUserPositionHandler);

userRoute.patch(  "/:id/status",
  validate("param", ParamUserSchema),
  validate("json",  RequestUserSchema.pick({ status: true })),
  changeUserStatusHandler);

userRoute.post(   "/:id/reset-password",
  validate("param", ParamUserSchema),
  validate("json",  RequestResetPasswordSchema),
  resetUserPasswordHandler);

userRoute.patch(  "/:id/suspend",
  validate("param", ParamUserSchema),
  suspendUserHandler);

userRoute.patch(  "/:id/unsuspend",
  validate("param", ParamUserSchema),
  unsuspendUserHandler);

userRoute.delete( "/:id/hard",
  validate("param", ParamUserSchema),
  hardDeleteUserHandler);

export default userRoute;
