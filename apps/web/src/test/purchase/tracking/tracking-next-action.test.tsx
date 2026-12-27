// @vitest-environment jsdom
import { describe, test, expect, vi, afterEach } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { ResponsePurchaseTrackingRowSchema } from "@erp/shared/purchase/tracking/tracking.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { row } from "./fixtures";
import { render, signInWith } from "./render-with-store";

vi.mock("@tanstack/react-router", () => ({
    Link: ({ children, to }: { children: ReactNode; to?: string }) => <a href="#" data-to={to}>{children}</a>,
}));

import { TrackingNextAction } from "@/features/purchase/tracking/components/tracking-next-action";

const rowWith = (next_action: string, category = "IMPORT") => ResponsePurchaseTrackingRowSchema.parse(row({ next_action, category }));
const TRACKING_ONLY = [PERMISSIONS.purchase.trackingRead];
const WITH_IMPORT = [PERMISSIONS.purchase.trackingRead, PERMISSIONS.purchase.importRead];

afterEach(cleanup);

describe("TrackingNextAction permission gate (FS01, UX only)", () => {
    test.each([
        ["DECIDE_REJECT_FOLLOWUP", "Putuskan REJECT"],
    ])("%s opens the PO screen: hidden without the category read key, shown with it", (action, label) => {
        render(<TrackingNextAction row={rowWith(action)} search={{ tab: "open" }} />, { store: signInWith(TRACKING_ONLY) });
        expect(screen.queryByRole("link", { name: label })).toBeNull();
        cleanup();
        render(<TrackingNextAction row={rowWith(action)} search={{ tab: "open" }} />, { store: signInWith(WITH_IMPORT) });
        expect(screen.getByRole("link", { name: label })).toBeTruthy();
    });

    test("the PO screen key is the one of the row category", () => {
        render(<TrackingNextAction row={rowWith("DECIDE_REJECT_FOLLOWUP", "LOCAL")} search={{ tab: "open" }} />, { store: signInWith(WITH_IMPORT) });
        expect(screen.queryByRole("link", { name: "Putuskan REJECT" })).toBeNull();
    });

    test.each([
        ["COMPLETE_PACKING_LIST", "Lengkapi PL"],
        ["CREATE_DELIVERY", "Buat Pengiriman"],
        ["FOLLOW_UP_SUPPLIER", "Follow-up Supplier"],
        ["MONITOR_QC", "Pantau QC"],
        ["MONITOR", "Lihat"],
    ])("%s opens a tracking page: hidden without the tracking read key, shown with it", (action, label) => {
        render(<TrackingNextAction row={rowWith(action)} search={{ tab: "open" }} />, { store: signInWith([PERMISSIONS.purchase.importRead]) });
        expect(screen.queryByRole("link", { name: label })).toBeNull();
        cleanup();
        render(<TrackingNextAction row={rowWith(action)} search={{ tab: "open" }} />, { store: signInWith(WITH_IMPORT) });
        expect(screen.getByRole("link", { name: label })).toBeTruthy();
    });

    test("a system account sees every action", () => {
        render(<TrackingNextAction row={rowWith("DECIDE_REJECT_FOLLOWUP")} search={{ tab: "open" }} />, { store: signInWith([], { is_system: true }) });
        expect(screen.getByRole("link", { name: "Putuskan REJECT" })).toBeTruthy();
    });
});
