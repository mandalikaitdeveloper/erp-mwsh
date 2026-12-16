import { expect, it } from "vitest";
import { ITEM_STATUS } from "@erp/shared/enums";
import { ITEM_STATUS_LABEL } from "@/features/item/components/item-labels";
import { STATUS_LABEL, STATUS_OPTIONS, STATUS_TONE, isMutedStatus } from "@/features/outlet/safety-stock/format";

it("the status options are the three item statuses with the item labels (BR5, AC7)", () => {
    expect(STATUS_OPTIONS).toEqual([...ITEM_STATUS]);
    expect(STATUS_OPTIONS.map((status) => STATUS_LABEL[status])).toEqual(["Active", "New Launching", "Discontinue"]);
    expect(STATUS_LABEL).toEqual(ITEM_STATUS_LABEL);
});

it("the pill tones follow ui.md: ACTIVE success, NEW_LAUNCHING primary, DISCONTINUE destructive", () => {
    expect(STATUS_TONE.ACTIVE).toContain("text-success");
    expect(STATUS_TONE.NEW_LAUNCHING).toContain("text-primary");
    expect(STATUS_TONE.DISCONTINUE).toContain("text-destructive");
});

it("only DISCONTINUE rows are muted", () => {
    expect(STATUS_OPTIONS.filter(isMutedStatus)).toEqual(["DISCONTINUE"]);
});
