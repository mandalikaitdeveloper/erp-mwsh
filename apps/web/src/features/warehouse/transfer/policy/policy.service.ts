import { apiFetch } from "@/lib/api";
import type { RequestStockTransferPolicyDTO, ResponseStockTransferPolicyDTO } from "@erp/shared/warehouse/transfer/policy/policy.schema";

const PATH = "/warehouse/transfer/settings/approval-policy";
export const getPolicy = (): Promise<ResponseStockTransferPolicyDTO> => apiFetch<ResponseStockTransferPolicyDTO>(PATH);
export const updatePolicy = (body: RequestStockTransferPolicyDTO): Promise<ResponseStockTransferPolicyDTO> => apiFetch<ResponseStockTransferPolicyDTO>(PATH, { method: "PUT", json: body });
