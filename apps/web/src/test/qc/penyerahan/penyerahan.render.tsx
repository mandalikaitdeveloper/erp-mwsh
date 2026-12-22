import { Provider } from "jotai";
import { render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { vi } from "vitest";
import { PenyerahanPage } from "@/features/qc/penyerahan/components";
import { parsePenyerahanSearch, type PenyerahanSearch } from "@/features/qc/penyerahan/penyerahan-search";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";

// The page with its URL. Each test file mocks the service and the router.
export const READER = ["qc:penyerahan:read", "qc:incoming:read", "purchase:po:local:read"];
export const QC_STAFF = [...READER, "qc:incoming:decide", "qc:penyerahan:submit"];
export const onSearch = vi.fn<(search: PenyerahanSearch) => void>();

function Page({ start }: { start: PenyerahanSearch }) {
  const [search, setSearch] = useState(start);
  return <PenyerahanPage search={search} onSearch={(next) => { onSearch(next); setSearch(next); }} />;
}

export function openPage(grants: string[], search: Record<string, unknown> = {}) {
  const { wrapper } = setupQueryClient();
  const store = signInWith(grants);
  render(<Provider store={store}><Page start={parsePenyerahanSearch(search)} /></Provider>, { wrapper });
  return store;
}

const text = (element: HTMLElement) => element.textContent?.replace(/\s+/g, " ").trim() ?? "";

/**
 * The values of one table row by column header. It waits on the text first: a role query by name
 * computes the name of every row on each poll, and under CI load one poll used the whole wait (L027).
 */
export async function tableRow(name: RegExp): Promise<{ row: HTMLElement; values: Record<string, string> }> {
  await screen.findAllByText(name);
  const row = await screen.findByRole("row", { name });
  const headers = screen.getAllByRole("columnheader").map(text);
  return { row, values: Object.fromEntries(within(row).getAllByRole("cell").map((cell, index) => [headers[index]!, text(cell)])) };
}

/** The values of one narrow block by label. */
export function block(list: string, name: RegExp): { row: HTMLElement; values: Record<string, string> } {
  const row = within(screen.getByRole("list", { name: list })).getAllByRole("listitem").find((entry) => name.test(text(entry)))!;
  return { row, values: Object.fromEntries(within(row).getAllByRole("term").map((term) => [text(term), text(term.nextElementSibling as HTMLElement)])) };
}
