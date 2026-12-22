/** @vitest-environment jsdom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InternalBatchNumber, InternalBatchText } from "@/features/qc/incoming/components/internal-batch-number";

// CODE review of qc-receive-form-layout r1 F3: Terima Fisik and Ubah Terima Fisik share these parts, and only Terima Fisik has the
// compact layout. jsdom has no layout, so the classes are the check.
const suggestion = { number: "SJ-2612-IMP-001", isSuccess: true, isError: false, isLoading: false, retry: () => undefined };
const classesOf = (container: HTMLElement) => [...container.querySelectorAll("*")].flatMap((element) => (element.getAttribute("class") ?? "").split(" "));

afterEach(cleanup);

describe("Nomor tanpa batch: the compact layout", () => {
  it("stays one column with the hint below the field without compact (Ubah Terima Fisik)", () => {
    const { container } = render(<><InternalBatchNumber suggestion={suggestion} field={<input />} /><InternalBatchText number="" /></>);
    const classes = classesOf(container);
    expect(classes).not.toContain("md:flex-row");
    expect(classes).not.toContain("md:max-w-xs");
    expect(classes).not.toContain("min-h-9");
  });

  it("puts the hint beside the field from md and gives the text the height of an input with compact (Terima Fisik)", () => {
    const { container } = render(<><InternalBatchNumber compact suggestion={suggestion} field={<input />} /><InternalBatchText compact number="" /></>);
    expect(classesOf(container)).toEqual(expect.arrayContaining(["md:flex-row", "md:max-w-xs", "min-h-9"]));
  });
});
