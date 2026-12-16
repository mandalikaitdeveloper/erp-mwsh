import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamQCIncomingDTO, QueryQCIncomingSamplingPlansDTO } from "./incoming.schema.js";
import * as incomingDecisionService from "./incoming.decision.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;

// sampling-standard-simplify BR12: the plans of one PUBLISHED version for the version choice of "Keputusan Kualitas".
export const samplingPlansHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const query = getValidated<QueryQCIncomingSamplingPlansDTO>(c, "query");
    return sendSuccess(c, await incomingDecisionService.samplingPlans(slug, query, c.get("user")), 200);
};

export const decisionHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<incomingDecisionService.DecideIncomingInput>(c, "json");
    const { incoming, replayed } = await incomingDecisionService.recordDecisions(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE", `Decided QC Incoming ${incoming.incoming_number} (${incoming.slug}): ${body.decision_items.length} lot`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};
