import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    ParamQCSamplingStandardDTO,
    QueryQCSamplingStandardDeleteDTO,
    QueryQCSamplingStandardDTO,
    RequestQCSamplingStandardCreateDTO,
    RequestQCSamplingStandardPublishDTO,
    RequestQCSamplingStandardSaveDTO,
} from "./sampling-standard.schema.js";
import * as samplingStandardService from "./sampling-standard.service.js";

// QC sampling standard (docs/modules/qc/sampling-standard/api.md). Each write logs its activity only when the service
// accepted it: a refused write throws before the log, and a replay returns the first result without a second row (S02).
// The log text holds the server slug and numbers only, never a request text such as "Catatan" (S03).

type QCContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: QCContext) => {
    const query = getValidated<QueryQCSamplingStandardDTO>(c, "query");
    return sendSuccess(c, await samplingStandardService.list(query), 200);
};

export const detailHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    return sendSuccess(c, await samplingStandardService.detail(slug), 200);
};

export const createHandler = async (c: QCContext) => {
    const body = getValidated<RequestQCSamplingStandardCreateDTO>(c, "json");
    const draft = await samplingStandardService.create(body, c.get("user"));
    if (draft.replayed) return sendSuccess(c, draft, 200);
    await logActivity(c, "CREATE", `Created QC sampling standard draft ${draft.slug}`);
    return sendSuccess(c, draft, 201);
};

export const saveHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    const body = getValidated<RequestQCSamplingStandardSaveDTO>(c, "json");
    const draft = await samplingStandardService.save(slug, body, c.get("user"));
    if (!draft.replayed) await logActivity(c, "UPDATE", `Saved QC sampling standard draft ${draft.slug} (row version ${draft.version})`);
    return sendSuccess(c, draft, 200);
};

export const publishHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    const body = getValidated<RequestQCSamplingStandardPublishDTO>(c, "json");
    const version = await samplingStandardService.publish(slug, body, c.get("user"));
    if (!version.replayed) await logActivity(c, "UPDATE", `Published QC sampling standard ${version.slug} as version ${version.version_number ?? "-"}`);
    return sendSuccess(c, version, 200);
};

export const deleteHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    const query = getValidated<QueryQCSamplingStandardDeleteDTO>(c, "query");
    const draft = await samplingStandardService.remove(slug, query, c.get("user"));
    if (!draft.replayed) await logActivity(c, "DELETE", `Deleted QC sampling standard draft ${draft.slug}`);
    return sendSuccess(c, draft, 200);
};
