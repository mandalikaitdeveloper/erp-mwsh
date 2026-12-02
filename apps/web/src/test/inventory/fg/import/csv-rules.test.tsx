/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { UploadSection } from "@/features/inventory/fg/import/components/sections/upload-section";
it("shows CSV rules before file selection", () => {
    render(<UploadSection isDragging={false} isPending={false} onUpload={vi.fn()} onDragOver={vi.fn()} onDragLeave={vi.fn()} onDrop={vi.fn()} />);
    expect(getComputedStyle(screen.getByText("Aturan file CSV")).visibility).toBe("visible");
});
