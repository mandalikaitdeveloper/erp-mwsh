import { useNavigate } from "@tanstack/react-router";
import type { ItemIssuanceType } from "../issuance.service";
import type { IssuancePeriod } from "./issuance-labels";

/** Opens the Catat page of one item and period (ui.md: "Catat" in the row menu). */
export function useOpenIssuanceCatat(type: ItemIssuanceType) {
  const navigate = useNavigate();
  return (itemId: string, period: IssuancePeriod) => {
    const search = { item_id: itemId, year: period.year, month: period.month };
    if (type === "fg") void navigate({ to: "/item/issuance/fg/catat", search });
    else void navigate({ to: "/item/issuance/rm/catat", search });
  };
}
