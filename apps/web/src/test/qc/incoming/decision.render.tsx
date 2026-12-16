import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Provider } from "jotai";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { IncomingDecisionDialog } from "@/features/qc/incoming/components/incoming-decision-dialog";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { useIncomingDecide } from "@/features/qc/incoming/use.incoming-decide";
import { useQCSession } from "@/features/qc/use.qc-session";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { WithBaUpload } from "./ba-upload.render";

// "Keputusan Kualitas" with the page state around it. Each test file mocks the decision service, the photo copy, and the router.
export const DECIDE_GRANTS = ["qc:incoming:read", "qc:incoming:decide", "purchase:po:local:read"];
const reload = vi.fn(async () => true);

function Page({ incoming, open, onOpenChange }: { incoming: ResponseQCIncomingDTO; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { command, saved } = useIncomingDecide(incoming.slug);
  const [planChanged, setPlanChanged] = useState(false);
  useQuery({ queryKey: qcIncomingKeys.scopedDetail(incoming.slug, useQCSession().scope), queryFn: () => null });
  return <WithBaUpload slug={incoming.slug}><IncomingDecisionDialog open={open} onOpenChange={onOpenChange} incoming={incoming} command={command} saved={saved} planChanged={planChanged} detailRead="ready"
    onPlanChanged={() => { setPlanChanged(true); return reload(); }} onRefused={reload} onAccept={() => setPlanChanged(false)} reload={reload} /></WithBaUpload>;
}

export function openDecision(incoming: ResponseQCIncomingDTO, grants = DECIDE_GRANTS) {
  const { wrapper, client } = setupQueryClient();
  const store = signInWith(grants);
  const onOpenChange = vi.fn();
  const ui = (next: ResponseQCIncomingDTO) => <Provider store={store}><Page incoming={next} open onOpenChange={onOpenChange} /></Provider>;
  const { rerender } = render(ui(incoming), { wrapper });
  return { client, onOpenChange, update: (next: ResponseQCIncomingDTO) => rerender(ui(next)) };
}

export const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
export const field = (name: string | RegExp, scope = within(document.body)) => scope.getByRole<HTMLInputElement>("textbox", { name });
export const type = (name: string | RegExp, value: string, scope = within(document.body)) => fireEvent.change(field(name, scope), { target: { value } });
export const image = (name = "foto.jpg") => new File(["x"], name, { type: "image/jpeg" });

/** Adds a baris cacat with one photo and waits for its copy. `title`: "cacat sampel", "cacat", or "cacat sortir". */
export async function addDefect(title: string, position: number, qty: string, reason: string, photo = `foto-${position}.jpg`) {
  click(title === "cacat sortir" ? "Tambah Cacat Sortir" : "Tambah Cacat");
  const line = within(screen.getByRole("group", { name: new RegExp(`^${title} ${position}$`, "i") }));
  type("Jumlah", qty, line);
  type("Alasan", reason, line);
  fireEvent.change(line.getByLabelText(`File foto ${title} ${position}`), { target: { files: [image(photo)] } });
  await line.findByRole("button", { name: `Lihat Foto 1: ${reason}` });
  return line;
}
