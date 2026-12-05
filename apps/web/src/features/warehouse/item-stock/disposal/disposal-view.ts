import { formatQuantity } from "@/lib/utils";

export const DISPOSAL_SAVED_MESSAGE = "Pemusnahan disimpan, menunggu persetujuan";

/** The approval confirmation (ui.md S7e, Elements: Pemusnahan): the approval takes the quantity out of Gudang Reject. */
export function disposalApproveText(documentNumber: string, totalQty: number): string {
    return `Setujui pemusnahan ${documentNumber}? Stok Gudang Reject berkurang ${formatQuantity(totalQty)}.`;
}
