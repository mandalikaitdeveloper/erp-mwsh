/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ImportUploadSection } from "@/features/item/issuance/import/components/import-upload-section";
import { useActionItemIssuanceImport } from "@/features/item/issuance/import/use.import";

// T17: the Unduh Template menu of the import step calls the template action with the mode of each item (BR13).
vi.mock("@/features/item/issuance/import/use.import", () => ({ useActionItemIssuanceImport: vi.fn() }));

const templateMutate = vi.fn();
const CHANNELS = [{ code: "ONLINE", name: "Online" }, { code: "OFFLINE", name: "Offline" }];

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  vi.mocked(useActionItemIssuanceImport).mockReturnValue({
    template: { mutate: templateMutate, isPending: false },
  } as unknown as ReturnType<typeof useActionItemIssuanceImport>);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderSection(channels: ReadonlyArray<{ code: string; name: string }> = CHANNELS) {
  return render(
    <ImportUploadSection
      type="fg"
      period={{ year: 2026, month: 10 }}
      onPeriodChange={() => undefined}
      channel=""
      onChannelChange={() => undefined}
      channels={channels}
      pending={false}
      onFile={() => undefined}
    />,
  );
}

async function openTemplateMenu() {
  fireEvent.keyDown(screen.getByRole("button", { name: "Unduh Template" }), { key: "Enter" });
  return screen.findAllByRole("menuitem");
}

describe("Unduh Template menu (BR13)", () => {
  it("offers both templates and downloads the single-channel one with mode single", async () => {
    renderSection();

    const items = await openTemplateMenu();
    expect(items.map((item) => item.textContent)).toEqual(["Template Satu Channel", "Template Semua Channel"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Template Satu Channel" }));

    expect(templateMutate.mock.calls).toEqual([["single"]]);
  });

  it("downloads the all-channel template with mode multi", async () => {
    renderSection();

    await openTemplateMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Template Semua Channel" }));

    expect(templateMutate.mock.calls).toEqual([["multi"]]);
  });

  it("does not download the all-channel template when no channel is active", async () => {
    renderSection([]);

    await openTemplateMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Template Semua Channel" }));

    expect(templateMutate).not.toHaveBeenCalled();
  });
});
