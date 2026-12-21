/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Provider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/lib/utils/print-host", () => ({ printHtmlInHost: vi.fn() }));
vi.mock("@/features/qc/penyerahan/penyerahan.service", () => ({ receive: vi.fn(), reverse: vi.fn(), detail: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children }: { children: ReactNode }) => <a>{children}</a> }));

import { PenyerahanDetailPage } from "@/features/qc/penyerahan/components/penyerahan-detail";
import * as penyerahanService from "@/features/qc/penyerahan/penyerahan.service";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { documentOf, wireSent } from "./penyerahan.fixtures";

// N6, AC3: the key decides "Terima", even when the server sends `can_receive` true (the API 403 stays the authority).
const detail = vi.mocked(penyerahanService.detail);
beforeEach(() => { vi.resetAllMocks(); });
afterEach(() => { vi.resetAllMocks(); });

async function show(grants: string[]) {
  const setup = setupQueryClient();
  detail.mockResolvedValue(documentOf(wireSent({ can_receive: true })));
  render(<Provider store={signInWith(grants)}><PenyerahanDetailPage slug="qch-1" /></Provider>, { wrapper: setup.wrapper });
  await screen.findByRole("button", { name: "Cetak" });
}

it("N6 a session without qc:penyerahan:receive sees no Terima although can_receive is true", async () => {
  await show(["qc:penyerahan:read", "warehouse:read:wh-rm"]);
  expect(screen.queryByRole("button", { name: "Terima" })).toBeNull();
});

it("N6 a session with qc:penyerahan:receive sees Terima when can_receive is true", async () => {
  await show(["qc:penyerahan:read", "qc:penyerahan:receive", "warehouse:read:wh-rm"]);
  expect(screen.getByRole("button", { name: "Terima" })).toBeTruthy();
});
