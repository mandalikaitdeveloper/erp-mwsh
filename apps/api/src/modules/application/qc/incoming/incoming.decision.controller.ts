import type { Context } from "hono";
import type { z } from "zod";
import {
    QC_DECISION_MAX_PAYLOAD_BYTES,
    QC_DECISION_PAYLOAD_FIELD,
    QC_DECISION_PHOTOS_FIELD,
    RequestQCIncomingDecisionSchema,
    type ParamQCDecisionPhotosDTO,
    type ParamQCDefectPhotoDTO,
    type RequestQCIncomingFinalDecisionSchema,
} from "@erp/shared/qc/incoming/incoming-decision.schema";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamQCIncomingDTO, QueryQCIncomingSamplingPlansDTO } from "./incoming.schema.js";
import * as incomingDecisionService from "./incoming.decision.service.js";
import * as incomingFinalDecisionService from "./incoming.final-decision.service.js";
import { filesOf, readMultipartPayload } from "./internal/incoming-multipart.shared.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;

// sampling-standard-simplify BR12: the plans of one PUBLISHED version for the version choice of "Cek Kualitas".
export const samplingPlansHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const query = getValidated<QueryQCIncomingSamplingPlansDTO>(c, "query");
    return sendSuccess(c, await incomingDecisionService.samplingPlans(slug, query, c.get("user")), 200);
};

/** lot-inspection api.md: the link of one photo of a baris cacat. */
export const defectPhotoHandler = async (c: QCContext) => {
    const { slug, photoSlug } = getValidated<ParamQCDefectPhotoDTO>(c, "param");
    return sendSuccess(c, await incomingDecisionService.defectPhotoLink(slug, photoSlug, c.get("user")), 200);
};

/** final-decision BR52: the links of every photo of one decision, for the BA print. */
export const decisionPhotosHandler = async (c: QCContext) => {
    const { slug, decisionSlug } = getValidated<ParamQCDecisionPhotosDTO>(c, "param");
    return sendSuccess(c, await incomingDecisionService.decisionPhotoLinks(slug, decisionSlug, c.get("user")), 200);
};

// The decision is multipart (lot-inspection api.md → Decision request): the part `payload` holds the JSON, `photos` the new files.
export const decisionHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const { payload, parts } = await readMultipartPayload(c, {
        payloadField: QC_DECISION_PAYLOAD_FIELD,
        knownParts: [QC_DECISION_PHOTOS_FIELD],
        schema: RequestQCIncomingDecisionSchema,
        invalidMessage: "Data keputusan tidak valid",
        payloadMaxBytes: QC_DECISION_MAX_PAYLOAD_BYTES,
    });
    const photos = filesOf(parts[QC_DECISION_PHOTOS_FIELD], QC_DECISION_PHOTOS_FIELD);
    const { incoming, replayed } = await incomingDecisionService.recordDecisions(slug, { ...payload, photos }, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE", `Checked quality of QC Incoming ${incoming.incoming_number} (${incoming.slug}): lot ${payload.decision_items[0]!.lot_slug}`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};

/** final-decision api.md: the samples, the stock, and the Penyerahan of one released lot in one save. */
export const finalDecisionHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIncomingDTO>(c, "param");
    const body = getValidated<z.output<typeof RequestQCIncomingFinalDecisionSchema>>(c, "json");
    const { incoming, replayed } = await incomingFinalDecisionService.recordFinalDecision(slug, body, c.get("user"));
    if (replayed) return sendSuccess(c, { ...incoming, replayed }, 200);
    await logActivity(c, "CREATE", `Decided QC Incoming ${incoming.incoming_number} (${incoming.slug}): lot ${body.lot_slug}`);
    return sendSuccess(c, { ...incoming, replayed }, 201);
};
