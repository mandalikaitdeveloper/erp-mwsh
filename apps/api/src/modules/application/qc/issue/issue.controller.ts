import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamQCIssueDTO, QueryQCIssueDTO } from "./issue.schema.js";
import * as issueService from "./issue.service.js";

type QCContext = Context<{ Variables: { user: RequestUser } }>;
type EventParam = Required<Pick<ParamQCIssueDTO, "slug" | "event_slug">>;

export const listHandler = async (c: QCContext) => {
    const query = getValidated<QueryQCIssueDTO>(c, "query");
    return sendSuccess(c, await issueService.list(query, c.get("user")), 200);
};

export const detailHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIssueDTO>(c, "param");
    return sendSuccess(c, await issueService.detail(slug, c.get("user")), 200);
};

// An identical retry returns the first result with 200 and without a second activity log.
const replayed = (c: QCContext, result: issueService.IssueResult) => sendSuccess(c, { ...result.issue, replayed: true }, 200);
const created = (c: QCContext, result: issueService.IssueResult) => sendSuccess(c, { ...result.issue, replayed: false }, 201);

export const createHandler = async (c: QCContext) => {
    const body = getValidated<issueService.CreateIssueInput>(c, "json");
    const result = await issueService.create(body, c.get("user"));
    if (result.replayed) return replayed(c, result);
    await logActivity(c, "CREATE", `Posted QC Goods Issue ${result.issue.issue_number} (${result.issue.slug}) ${body.type} ${body.purpose} to ${body.recipient_name}`);
    return created(c, result);
};

export const returnHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIssueDTO>(c, "param");
    const body = getValidated<issueService.ReturnIssueInput>(c, "json");
    const result = await issueService.recordReturns(slug, body, c.get("user"));
    if (result.replayed) return replayed(c, result);
    await logActivity(c, "CREATE", `Recorded QC loan return on ${result.issue.issue_number} (${result.issue.slug})`);
    return created(c, result);
};

export const settlementHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIssueDTO>(c, "param");
    const body = getValidated<issueService.SettleIssueInput>(c, "json");
    const result = await issueService.recordSettlements(slug, body, c.get("user"));
    if (result.replayed) return replayed(c, result);
    await logActivity(c, "CREATE", `Settled QC loan on ${result.issue.issue_number} (${result.issue.slug}): ${body.reason}`);
    return created(c, result);
};

export const reverseHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIssueDTO>(c, "param");
    const body = getValidated<issueService.ReverseIssueInput>(c, "json");
    const result = await issueService.reverse(slug, body, c.get("user"));
    if (result.replayed) return replayed(c, result);
    await logActivity(c, "CREATE", `Reversed QC Goods Issue ${result.issue.issue_number} (${result.issue.slug}): ${body.reason}`);
    return created(c, result);
};

export const reverseReturnHandler = async (c: QCContext) => {
    const { slug, event_slug } = getValidated<EventParam>(c, "param");
    const body = getValidated<issueService.ReverseIssueInput>(c, "json");
    const result = await issueService.reverseReturn(slug, event_slug, body, c.get("user"));
    if (result.replayed) return replayed(c, result);
    await logActivity(c, "CREATE", `Reversed QC loan return ${event_slug} on ${result.issue.issue_number}: ${body.reason}`);
    return created(c, result);
};

export const releaseHandler = async (c: QCContext) => {
    const { slug } = getValidated<ParamQCIssueDTO>(c, "param");
    const body = getValidated<issueService.ReleaseIssueInput>(c, "json");
    const result = await issueService.release(slug, body, c.get("user"));
    if (result.replayed) return replayed(c, result);
    await logActivity(c, "CREATE", `Released ${body.qty} to GOOD on QC Goods Issue ${result.issue.issue_number} (${result.issue.slug}): ${body.reason}`);
    return created(c, result);
};

export const reverseReleaseHandler = async (c: QCContext) => {
    const { slug, event_slug } = getValidated<EventParam>(c, "param");
    const body = getValidated<issueService.ReverseIssueInput>(c, "json");
    const result = await issueService.reverseRelease(slug, event_slug, body, c.get("user"));
    if (result.replayed) return replayed(c, result);
    await logActivity(c, "CREATE", `Reversed QC release ${event_slug} on ${result.issue.issue_number} (${result.issue.slug}): ${body.reason}`);
    return created(c, result);
};

export const reverseSettlementHandler = async (c: QCContext) => {
    const { slug, event_slug } = getValidated<EventParam>(c, "param");
    const body = getValidated<issueService.ReverseIssueInput>(c, "json");
    const result = await issueService.reverseSettlement(slug, event_slug, body, c.get("user"));
    if (result.replayed) return replayed(c, result);
    await logActivity(c, "CREATE", `Reversed QC loan settlement ${event_slug} on ${result.issue.issue_number}: ${body.reason}`);
    return created(c, result);
};
