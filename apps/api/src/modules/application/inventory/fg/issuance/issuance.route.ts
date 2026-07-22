import { Hono } from "hono";
import type { RequestUser } from "../../../../../types/index.js";
import channelRoute from "./channel/channel.route.js";

const issuanceRoute = new Hono<{ Variables: { user: RequestUser } }>();

issuanceRoute.route("/channel", channelRoute);

export default issuanceRoute;
