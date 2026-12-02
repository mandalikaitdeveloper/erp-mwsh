/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { UploadSection } from "@/features/forecast/recipe/import/components/sections/upload-section";
it("shows CSV rules before file selection", () => {
    render(<UploadSection file={null} pending={false} onFile={vi.fn()} onUpload={vi.fn()} />);
    expect(getComputedStyle(screen.getByText("Aturan file CSV")).visibility).toBe("visible");
});
