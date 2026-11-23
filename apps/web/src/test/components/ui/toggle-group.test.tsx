/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

function SingleChoice() {
  const [value, setValue] = useState("");
  return (
    <ToggleGroup type="single" value={value} onValueChange={setValue} aria-label="Hasil hitung">
      <ToggleGroupItem value="sj">Sesuai SJ</ToggleGroupItem>
      <ToggleGroupItem value="different">Ada Selisih</ToggleGroupItem>
    </ToggleGroup>
  );
}

describe("ToggleGroup", () => {
  it("supports a deselectable single choice and arrow-key focus", async () => {
    render(<SingleChoice />);
    const sesuai = screen.getByRole("radio", { name: "Sesuai SJ" });
    const selisih = screen.getByRole("radio", { name: "Ada Selisih" });

    fireEvent.click(sesuai);
    expect(sesuai.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(selisih);
    expect(selisih.getAttribute("aria-checked")).toBe("true");
    expect(sesuai.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(selisih);
    expect(selisih.getAttribute("aria-checked")).toBe("false");

    sesuai.focus();
    act(() => fireEvent.keyDown(sesuai, { key: "ArrowRight" }));
    await waitFor(() => expect(document.activeElement).toBe(selisih));
    expect(sesuai.className).toContain("focus-visible:ring");
  });
});
