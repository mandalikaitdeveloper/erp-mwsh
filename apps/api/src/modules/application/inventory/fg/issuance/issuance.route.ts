import { Hono } from "hono";
import type { RequestUser } from "../../../../../types/index.js";

const issuanceRoute = new Hono<{ Variables: { user: RequestUser } }>();

export default issuanceRoute;
