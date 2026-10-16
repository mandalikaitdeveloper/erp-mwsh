import { Hono } from "hono";
import { READ_ANY } from "../rbac.shared.js";
import { listPermissionsHandler } from "./permission.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const permissionRoute = new Hono<{ Variables: { user: RequestUser } }>();

permissionRoute.get("/", READ_ANY, listPermissionsHandler);

export default permissionRoute;
