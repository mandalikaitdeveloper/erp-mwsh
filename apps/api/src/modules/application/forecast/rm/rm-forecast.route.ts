import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { bodyLimit } from "hono/body-limit";
import { RequestForecastRmPrintReportSchema, RequestForecastRmReportSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { reportPrintHandler, reportCsvHandler } from "./rm-forecast.controller.js";
import { Hono } from "hono";
import { ParamRmWorkOrderHistorySchema, QueryRmWorkOrderHistorySchema, RequestRmWorkOrderSaveSchema, QueryRmWorkOrderResetSchema } from "@erp/shared/forecast/rm/work-order.schema";
import { listHistoryHandler } from "./history/history.controller.js";
import { listModelHistoryHandler } from "./model-history/model-history.controller.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import {
    RequestPurchaseRmCandidateApproveSchema,
    RequestPurchaseRmCandidateCorrectionDeleteSchema,
    RequestPurchaseRmCandidateCorrectionSchema,
} from "@erp/shared/purchase/po/candidates/candidates.schema";
import { validate } from "../../../../lib/validator.js";
import {
    RequestForecastRmSchema,
    QueryForecastRmSchema,
    QueryForecastRmFieldsSchema,
    ParamForecastRmSchema,
    ForecastRmWorkOrderQuerySchema,
    ParamForecastRmOpenPoSchema,
    QueryForecastRmOpenPoSchema,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import {
    RequestRmPlanningSchema,
    ParamRmPlanningSchema,
    QueryRmPlanningSchema,
} from "@erp/shared/forecast/rm/rm-planning.schema";
import {
    listHandler,
    exportCsvHandler,
    detailHandler,
    manualUpdateHandler,
    safetyRatioHandler,
    finalizeHandler,
    unfinalizeHandler,
    deleteByPeriodHandler,
    resetHandler,
    bulkResetHandler,
    totalNeedHorizonHandler,
    safetyPercentageHandler,
    saveWorkOrderHandler,
    resetWorkOrderHandler,
    approveWorkOrderHandler,
    saveCorrectionHandler,
    deleteCorrectionHandler,
    listWorkOrdersHandler,
    listOpenPoHandler,
    planningHorizonHandler,
    planningOverrideHandler,
    planningOverrideResetHandler,
    planningVisibilityHandler,
    planningReportHandler,
} from "./rm-forecast.controller.js";
import type { RequestUser } from "../../../../types/index.js";
import runRmRoute from "./run/run.route.js";
import recommendationSettingsRoute from "./recommendation-settings/recommendation-settings.route.js";
import anchorGroupRoute from "./anchor-group/anchor-group.route.js";
import bufferRoute from "./buffer/buffer.route.js";
import noteRoute from "./note/note.route.js";
import signOffRoute from "./sign-off/sign-off.route.js";

const rmForecastRoute = new Hono<{ Variables: { user: RequestUser } }>();

rmForecastRoute.post("/report/print", requirePerm("forecast:rm:read"), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestForecastRmPrintReportSchema), reportPrintHandler);
rmForecastRoute.post("/report/csv", requirePerm("forecast:rm:read"), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestForecastRmReportSchema), reportCsvHandler);

// Static paths — MUST come before /:item_id
rmForecastRoute.route("/run", runRmRoute);
rmForecastRoute.route("/settings", recommendationSettingsRoute);
rmForecastRoute.route("/anchor-groups", anchorGroupRoute);
rmForecastRoute.route("/buffers", bufferRoute);
rmForecastRoute.route("/notes", noteRoute);
rmForecastRoute.route("/sign-off", signOffRoute);
rmForecastRoute.patch(
    "/manual-update",
    requirePerm("forecast:rm:adjust"),
    validate(
        "json",
        RequestForecastRmSchema
            .pick({ item_id: true, month: true, year: true, final_forecast: true, additional_ratio: true })
            .required({ item_id: true, month: true, year: true })
            .refine(
                (body) => (body.final_forecast === undefined) !== (body.additional_ratio === undefined),
                { message: "Isi tepat satu dari final_forecast atau additional_ratio" },
            ),
    ),
    manualUpdateHandler,
);

rmForecastRoute.put(
    "/workorder",
    requirePerm("forecast:rm:workorder-write"),
    validate("json", RequestRmWorkOrderSaveSchema, 400),
    saveWorkOrderHandler,
);
rmForecastRoute.delete(
    "/workorder/:item_id",
    requirePerm("forecast:rm:workorder-write"),
    validate("param", ParamForecastRmSchema),
    validate(
        "query",
        QueryRmWorkOrderResetSchema,
    ),
    resetWorkOrderHandler,
);
// Approve and correction of an item Work Order from the Recommendation (user, 2026-12-09). The route admits any of the three
// bucket keys; the service requires the key of the item's purchase bucket. Approve refuses act-as (wo-signature BR12).
const candidateApproveKeys = [PERMISSIONS.purchase.fragranceCandidateApprove, PERMISSIONS.purchase.localCandidateApprove, PERMISSIONS.purchase.importCandidateApprove] as const;
const candidateCorrectionKeys = [PERMISSIONS.purchase.fragranceCandidateCorrection, PERMISSIONS.purchase.localCandidateCorrection, PERMISSIONS.purchase.importCandidateCorrection] as const;
rmForecastRoute.post(
    "/workorder/:item_id/approve",
    requireAnyPerm(...candidateApproveKeys),
    forbidActAs,
    validate("param", ParamForecastRmSchema),
    validate("json", RequestPurchaseRmCandidateApproveSchema),
    approveWorkOrderHandler,
);
rmForecastRoute.put(
    "/workorder/:item_id/correction",
    requireAnyPerm(...candidateCorrectionKeys),
    validate("param", ParamForecastRmSchema),
    validate("json", RequestPurchaseRmCandidateCorrectionSchema),
    saveCorrectionHandler,
);
rmForecastRoute.delete(
    "/workorder/:item_id/correction",
    requireAnyPerm(...candidateCorrectionKeys),
    validate("param", ParamForecastRmSchema),
    validate("json", RequestPurchaseRmCandidateCorrectionDeleteSchema),
    deleteCorrectionHandler,
);
rmForecastRoute.patch(
    "/safety-ratio",
    requirePerm("forecast:rm:adjust"),
    validate(
        "json",
        RequestForecastRmSchema
            .pick({ item_id: true, month: true, year: true, add_ss_ratio: true })
            .required({ item_id: true, month: true, year: true, add_ss_ratio: true }),
    ),
    safetyRatioHandler,
);
rmForecastRoute.patch(
    "/finalize",
    requirePerm("forecast:rm:finalize"),
    validate(
        "json",
        RequestForecastRmSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    finalizeHandler,
);
rmForecastRoute.patch(
    "/unfinalize",
    requirePerm("forecast:rm:unfinalize"),
    validate(
        "json",
        RequestForecastRmSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    unfinalizeHandler,
);
rmForecastRoute.delete(
    "/period",
    requirePerm("forecast:rm:finalize"),
    validate(
        "query",
        QueryForecastRmFieldsSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    deleteByPeriodHandler,
);
rmForecastRoute.patch(
    "/bulk-reset",
    requirePerm("forecast:rm:adjust"),
    validate(
        "json",
        RequestForecastRmSchema
            .pick({ item_ids: true, month: true, year: true })
            .required({ item_ids: true, month: true, year: true }),
    ),
    bulkResetHandler,
);
rmForecastRoute.delete(
    "/reset/:item_id",
    requirePerm("forecast:rm:adjust"),
    validate("param", ParamForecastRmSchema),
    validate(
        "query",
        QueryForecastRmFieldsSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    resetHandler,
);

rmForecastRoute.patch(
    "/total-need-horizon",
    requirePerm("forecast:rm:adjust"),
    validate(
        "json",
        RequestForecastRmSchema
            .pick({ item_id: true, total_need_horizon: true })
            .required({ item_id: true, total_need_horizon: true }),
    ),
    totalNeedHorizonHandler,
);

rmForecastRoute.patch(
    "/safety-percentage",
    requirePerm("forecast:rm:adjust"),
    validate(
        "json",
        RequestForecastRmSchema
            .pick({ item_id: true, safety_percentage: true })
            .required({ item_id: true, safety_percentage: true }),
    ),
    safetyPercentageHandler,
);

// Planning overlay routes — static, must precede /:item_id.
rmForecastRoute.patch(
    "/planning/horizon",
    requirePerm("forecast:rm:adjust"),
    validate(
        "json",
        RequestRmPlanningSchema.pick({ item_ids: true, total_need_horizon: true }).required(),
        400,
    ),
    planningHorizonHandler,
);
rmForecastRoute.put(
    "/planning/override",
    requirePerm("forecast:rm:adjust"),
    validate(
        "json",
        RequestRmPlanningSchema.pick({ item_id: true, month: true, year: true, quantity: true }).required(),
        400,
    ),
    planningOverrideHandler,
);
rmForecastRoute.delete(
    "/planning/override/:item_id",
    requirePerm("forecast:rm:adjust"),
    validate("param", ParamRmPlanningSchema, 400),
    validate("query", QueryRmPlanningSchema.pick({ month: true, year: true }).required(), 400),
    planningOverrideResetHandler,
);
rmForecastRoute.patch(
    "/planning/visibility",
    requirePerm("forecast:rm:adjust"),
    validate(
        "json",
        RequestRmPlanningSchema.pick({ item_ids: true, month: true, year: true, hidden: true }).required(),
        400,
    ),
    planningVisibilityHandler,
);
rmForecastRoute.get(
    "/planning/report",
    requirePerm("forecast:rm:read"),
    validate("query", QueryForecastRmSchema, 400),
    planningReportHandler,
);

rmForecastRoute.get("/", requirePerm("forecast:rm:read"), validate("query", QueryForecastRmSchema, 400), listHandler);
rmForecastRoute.get("/export", requirePerm("forecast:rm:read"), validate("query", QueryForecastRmSchema, 400), exportCsvHandler);

rmForecastRoute.get(
    "/workorders",
    requirePerm("forecast:rm:read"),
    validate("query", ForecastRmWorkOrderQuerySchema, 400),
    listWorkOrdersHandler,
);

rmForecastRoute.get(
    "/workorder/:item_id/history",
    requirePerm("forecast:rm:read"),
    validate("param", ParamRmWorkOrderHistorySchema, 400),
    validate("query", QueryRmWorkOrderHistorySchema, 400),
    listHistoryHandler,
);

rmForecastRoute.get(
    "/:item_id/model-history",
    requirePerm("forecast:rm:read"),
    validate("param", ParamForecastRmSchema),
    listModelHistoryHandler,
);

rmForecastRoute.get(
    "/:item_id/open-po",
    requirePerm("forecast:rm:read"),
    validate("param", ParamForecastRmOpenPoSchema, 400),
    validate("query", QueryForecastRmOpenPoSchema, 400),
    listOpenPoHandler,
);

// Parameterized routes last
rmForecastRoute.get(
    "/:item_id",
    requirePerm("forecast:rm:read"),
    validate("param", ParamForecastRmSchema),
    validate(
        "query",
        QueryForecastRmFieldsSchema.pick({ month: true, year: true, horizon: true, temporary_view: true }).required({ month: true, year: true }),
    ),
    detailHandler,
);

export default rmForecastRoute;
