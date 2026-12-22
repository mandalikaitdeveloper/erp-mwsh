import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    ParamQCSamplingStandardDTO,
    QueryQCSamplingStandardDeleteDTO,
    QueryQCSamplingStandardDTO,
    QueryQCSamplingStandardIsoMatrixDTO,
    RequestQCSamplingStandardArchiveDTO,
    RequestQCSamplingStandardCreateDTO,
    RequestQCSamplingStandardCreateLegacyDTO,
    RequestQCSamplingStandardPublishDTO,
    RequestQCSamplingStandardRestoreDTO,
    RequestQCSamplingStandardSaveDTO,
    RequestQCSamplingStandardSaveLegacyDTO,
    RequestQCSamplingStandardSetDefaultDTO,
    RequestQCSamplingStandardSetSpecialDefaultDTO,
} from "./sampling-standard.schema.js";
import * as samplingStandardService from "./sampling-standard.service.js";

// QC sampling standard (docs/modules/qc/sampling-standard/api.md, changed by docs/modules/qc/sampling-standard-simplify/
// api.md). Each write logs its activity only when the service accepted it: a refused write throws before the log, and a
// replay returns the first result without a second row (S02). The log text holds the server slug and numbers only,
// never a request text such as the name or "Catatan" (S03).
// api.md → Old request shape (BR20): the route accepts the create and save bodies from before plan 2026-12-09 as a
// second schema. Only the current shapes hold `name`, so its presence tells the two apart; an old shape never writes.

type QCContext = Context<{ Variables: { user: RequestUser } }>;

export const listHandler = async (c: QCContext) => {
    const query = getValidated<QueryQCSamplingStandardDTO>(c, "query");
    return sendSuccess(c, await samplingStandardService.list(query), 200);
};

export const detailHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    return sendSuccess(c, await samplingStandardService.detail(slug), 200);
};

export const isoMatrixHandler = (c: QCContext) => {
    const query = getValidated<QueryQCSamplingStandardIsoMatrixDTO>(c, "query");
    return sendSuccess(c, samplingStandardService.isoMatrix(query), 200);
};

export const createHandler = async (c: QCContext) => {
    const body = getValidated<RequestQCSamplingStandardCreateDTO | RequestQCSamplingStandardCreateLegacyDTO>(c, "json");
    if (!("name" in body)) return samplingStandardService.createLegacy(body, c.get("user"));
    const draft = await samplingStandardService.create(body, c.get("user"));
    if (draft.replayed) return sendSuccess(c, draft, 200);
    await logActivity(c, "CREATE", `Created QC sampling standard draft ${draft.slug}`);
    return sendSuccess(c, draft, 201);
};

export const saveHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    const body = getValidated<RequestQCSamplingStandardSaveDTO | RequestQCSamplingStandardSaveLegacyDTO>(c, "json");
    if (!("name" in body)) return samplingStandardService.saveLegacy(slug, body, c.get("user"));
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

export const setDefaultHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    const body = getValidated<RequestQCSamplingStandardSetDefaultDTO>(c, "json");
    const version = await samplingStandardService.setDefault(slug, body, c.get("user"));
    if (!version.replayed) await logActivity(c, "UPDATE", `Set QC sampling standard ${version.slug} (version ${version.version_number ?? "-"}) as the default`);
    return sendSuccess(c, version, 200);
};

// special-test BR6: "Jadikan Default Uji Khusus" logs as the default move does; a replay or a refusal logs nothing (S02).
export const setSpecialDefaultHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    const body = getValidated<RequestQCSamplingStandardSetSpecialDefaultDTO>(c, "json");
    const version = await samplingStandardService.setSpecialDefault(slug, body, c.get("user"));
    if (!version.replayed) await logActivity(c, "UPDATE", `Set QC sampling standard ${version.slug} (version ${version.version_number ?? "-"}) as the special test default`);
    return sendSuccess(c, version, 200);
};

export const archiveHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    const body = getValidated<RequestQCSamplingStandardArchiveDTO>(c, "json");
    const version = await samplingStandardService.archive(slug, body, c.get("user"));
    if (!version.replayed) await logActivity(c, "UPDATE", `Archived QC sampling standard ${version.slug} (version ${version.version_number ?? "-"})`);
    return sendSuccess(c, version, 200);
};

export const restoreHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCSamplingStandardDTO>(c, "param");
    const body = getValidated<RequestQCSamplingStandardRestoreDTO>(c, "json");
    const version = await samplingStandardService.restore(slug, body, c.get("user"));
    if (!version.replayed) await logActivity(c, "UPDATE", `Restored QC sampling standard ${version.slug} (version ${version.version_number ?? "-"})`);
    return sendSuccess(c, version, 200);
};
