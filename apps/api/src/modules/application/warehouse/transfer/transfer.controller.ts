import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { withoutControlChars } from "../../../../lib/log-text.js";
import type { RequestUser } from "../../../../types/index.js";
import * as transferService from "./transfer.service.js";
import type {
    ParamStockTransferDTO,
    ParamStockTransferReceiptDTO,
    ParamStockTransferResolutionDTO,
    QueryStockTransferDTO,
    QueryStockTransferItemOptionDTO,
    QueryStockTransferOutletItemOptionDTO,
    QueryStockTransferOutletWarehouseOptionDTO,
    QueryStockTransferPrintDTO,
    QueryStockTransferWarehouseOptionDTO,
    RequestStockTransferActionDTO,
    RequestStockTransferOutletReceiptDTO,
    RequestStockTransferDTO,
    RequestStockTransferPrepareDTO,
    RequestStockTransferReceiptDTO,
    RequestStockTransferReservationReductionDTO,
    RequestStockTransferResolutionDTO,
    ResponseStockTransferDTO,
} from "./transfer.schema.js";

type TransferContext = Context<{ Variables: { user: RequestUser } }>;

// Reads ───────────────────────────────────────────────────────────────────────
export const listHandler = async (c: TransferContext) => sendSuccess(c, await transferService.list(getValidated<QueryStockTransferDTO>(c, "query"), c.get("user")), 200);
export const warehouseOptionsHandler = async (c: TransferContext) => sendSuccess(c, await transferService.warehouseOptions(getValidated<QueryStockTransferWarehouseOptionDTO>(c, "query"), c.get("user")), 200);
export const itemOptionsHandler = async (c: TransferContext) =>
    sendSuccess(c, await transferService.itemOptions(getValidated<QueryStockTransferItemOptionDTO>(c, "query"), c.get("user")), 200);
export const outletWarehouseOptionsHandler = async (c: TransferContext) =>
    sendSuccess(c, await transferService.outletWarehouseOptions(getValidated<QueryStockTransferOutletWarehouseOptionDTO>(c, "query"), c.get("user")), 200);
export const outletItemOptionsHandler = async (c: TransferContext) =>
    sendSuccess(c, await transferService.outletItemOptions(getValidated<QueryStockTransferOutletItemOptionDTO>(c, "query"), c.get("user")), 200);
export const detailHandler = async (c: TransferContext) => sendSuccess(c, await transferService.detail(getValidated<ParamStockTransferDTO>(c, "param").slug, c.get("user")), 200);
export const printHandler = async (c: TransferContext) => {
    const { slug } = getValidated<ParamStockTransferDTO>(c, "param");
    return sendSuccess(c, await transferService.printData(slug, getValidated<QueryStockTransferPrintDTO>(c, "query"), c.get("user")), 200);
};

// Writes ──────────────────────────────────────────────────────────────────────
// S02: the operational log follows a committed write, in each handler. A replay changed nothing and logs nothing.
const label = (text: string, data: ResponseStockTransferDTO): string => `${text} ${data.document_number}`.slice(0, 255);
const reply = (c: TransferContext, data: ResponseStockTransferDTO, created: "created" | "ok" = "ok") =>
    sendSuccess(c, data, created === "created" && !data.replayed ? 201 : 200);
const slugOf = (c: TransferContext): string => getValidated<ParamStockTransferDTO>(c, "param").slug;
const actionOf = (c: TransferContext): RequestStockTransferActionDTO => getValidated<RequestStockTransferActionDTO>(c, "json");

export const createHandler = async (c: TransferContext) => {
    const data = await transferService.create(getValidated<RequestStockTransferDTO>(c, "json"), c.get("user"));
    if (!data.replayed) await logActivity(c, "CREATE", label("Transfer stok dibuat:", data));
    return reply(c, data, "created");
};

export const editHandler = async (c: TransferContext) => {
    const data = await transferService.edit(slugOf(c), getValidated<RequestStockTransferDTO>(c, "json"), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Transfer stok diubah:", data));
    return reply(c, data);
};

export const submitHandler = async (c: TransferContext) => {
    const data = await transferService.submit(slugOf(c), actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Transfer stok diajukan:", data));
    return reply(c, data);
};

export const cancelHandler = async (c: TransferContext) => {
    const data = await transferService.cancel(slugOf(c), actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Transfer stok dibatalkan:", data));
    return reply(c, data);
};

// BR54: the log names the old and new values of each line, then the reason. The values come first because the log keeps 255 characters.
const reductionLabel = (data: ResponseStockTransferDTO, reason: string): string => {
    const event = [...(data.timeline ?? [])].reverse().find((entry) => entry.action === "RESERVATION_REDUCED");
    const values = (event?.details ?? []).map((detail) => `${detail.reserved_before}→${detail.reserved_after}`).join(", ");
    return `Reservasi transfer stok dikurangi ${data.document_number} (${values}). Alasan: ${withoutControlChars(reason)}`;
};

export const reduceReservationHandler = async (c: TransferContext) => {
    const input = getValidated<RequestStockTransferReservationReductionDTO>(c, "json");
    const data = await transferService.reduceReservation(slugOf(c), input, c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", reductionLabel(data, input.reason));
    return reply(c, data);
};

export const prepareHandler = async (c: TransferContext) => {
    const data = await transferService.prepare(slugOf(c), getValidated<RequestStockTransferPrepareDTO>(c, "json"), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Qty transfer stok disiapkan:", data));
    return reply(c, data);
};

export const requestSendHandler = async (c: TransferContext) => {
    const data = await transferService.requestSend(slugOf(c), getValidated<RequestStockTransferPrepareDTO>(c, "json"), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Transfer stok diajukan kirim:", data));
    return reply(c, data);
};

export const approveSendHandler = async (c: TransferContext) => {
    const data = await transferService.approveSend(slugOf(c), actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Persiapan transfer stok disetujui:", data));
    return reply(c, data);
};

export const rejectSendHandler = async (c: TransferContext) => {
    const data = await transferService.rejectSend(slugOf(c), actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Persiapan transfer stok ditolak:", data));
    return reply(c, data);
};

export const sendHandler = async (c: TransferContext) => {
    const data = await transferService.send(slugOf(c), actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Transfer stok dikirim:", data));
    return reply(c, data);
};

export const saveReceiptHandler = async (c: TransferContext) => {
    const data = await transferService.saveReceipt(slugOf(c), getValidated<RequestStockTransferReceiptDTO>(c, "json"), c.get("user"));
    if (!data.replayed) await logActivity(c, "CREATE", label("Pemeriksaan penerimaan dicatat:", data));
    return reply(c, data, "created");
};

export const outletReceiptHandler = async (c: TransferContext) => {
    const data = await transferService.outletReceipt(slugOf(c), getValidated<RequestStockTransferOutletReceiptDTO>(c, "json"), c.get("user"));
    if (!data.replayed) await logActivity(c, "CREATE", label("Penerimaan kiriman di outlet dicatat:", data));
    return reply(c, data, "created");
};

export const approveReceiptHandler = async (c: TransferContext) => {
    const { slug, receipt } = getValidated<ParamStockTransferReceiptDTO>(c, "param");
    const data = await transferService.approveReceipt(slug, receipt, actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Penerimaan transfer stok disetujui:", data));
    return reply(c, data);
};

export const rejectReceiptHandler = async (c: TransferContext) => {
    const { slug, receipt } = getValidated<ParamStockTransferReceiptDTO>(c, "param");
    const data = await transferService.rejectReceipt(slug, receipt, actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Penerimaan transfer stok ditolak:", data));
    return reply(c, data);
};

export const recordResolutionHandler = async (c: TransferContext) => {
    const data = await transferService.recordResolution(slugOf(c), getValidated<RequestStockTransferResolutionDTO>(c, "json"), c.get("user"));
    if (!data.replayed) await logActivity(c, "CREATE", label("Selisih transfer dicatat:", data));
    return reply(c, data, "created");
};

export const confirmReturnHandler = async (c: TransferContext) => {
    const { slug, id } = getValidated<ParamStockTransferResolutionDTO>(c, "param");
    const data = await transferService.confirmReturn(slug, id, actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Retur transfer stok dikonfirmasi:", data));
    return reply(c, data);
};

export const approveLossHandler = async (c: TransferContext) => {
    const { slug, id } = getValidated<ParamStockTransferResolutionDTO>(c, "param");
    const data = await transferService.approveLoss(slug, id, actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Kehilangan transfer stok disetujui:", data));
    return reply(c, data);
};

export const rejectLossHandler = async (c: TransferContext) => {
    const { slug, id } = getValidated<ParamStockTransferResolutionDTO>(c, "param");
    const data = await transferService.rejectLoss(slug, id, actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Kehilangan transfer stok ditolak:", data));
    return reply(c, data);
};

export const cancelResolutionHandler = async (c: TransferContext) => {
    const { slug, id } = getValidated<ParamStockTransferResolutionDTO>(c, "param");
    const data = await transferService.cancelResolution(slug, id, actionOf(c), c.get("user"));
    if (!data.replayed) await logActivity(c, "UPDATE", label("Selisih transfer stok dibatalkan:", data));
    return reply(c, data);
};
