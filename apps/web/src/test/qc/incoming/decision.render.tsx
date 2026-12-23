import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Provider } from "jotai";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { vi } from "vitest";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { IncomingDecisionDialog } from "@/features/qc/incoming/components/incoming-decision-dialog";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
import { IncomingFinalDialog } from "@/features/qc/incoming/components/incoming-final-dialog";
import type { DecisionRecovery, DecisionView } from "@/features/qc/incoming/use.incoming-decision-recovery";
import { useIncomingDecide } from "@/features/qc/incoming/use.incoming-decide";
import { useQCSession } from "@/features/qc/use.qc-session";
import { signInWith } from "../../purchase/tracking/render-with-store";
import { setupQueryClient } from "../qc.render";
import { draftRead } from "../draft-read";
import { WithBaUpload } from "./ba-upload.render";

// "Cek Kualitas" and "Keputusan Akhir" with the page state around them. Each test file mocks the decision service, the photo copy, and the router.
export const DECIDE_GRANTS = ["qc:incoming:read", "qc:incoming:decide", "qc:category:local:read"];
/** Kepala QC: releases a lot and decides a held one (final-decision BR36). */
export const RELEASE_GRANTS = [...DECIDE_GRANTS, "qc:incoming:release"];
/** The reload of the page detail: `onRefused` and `reload` of the recovery. */
export const reload = vi.fn(async () => true);
/** Each new Incoming of a test stands for a new successful detail read of the page (`readAt`). */
let reads = 0;

type PageProps = { view: DecisionView; incoming: ResponseQCIncomingDTO; open: boolean; onOpenChange: (open: boolean) => void; onFinal: () => void };

function Page({ view, incoming, open, onOpenChange, onFinal }: PageProps) {
  const { command, saved } = useIncomingDecide(incoming.slug);
  const [planChanged, setPlanChanged] = useState(false);
  useQuery({ queryKey: qcIncomingKeys.scopedDetail(incoming.slug, useQCSession().scope), queryFn: () => null });
  const readAt = useMemo(() => ++reads, [incoming]);
  const recovery: DecisionRecovery = {
    command, saved, planChanged, detailRead: "ready", readAt, onPlanChanged: () => { setPlanChanged(true); return reload(); }, onRefused: reload, onAccept: () => setPlanChanged(false), reload,
  };
  return (
    <WithBaUpload slug={incoming.slug}>
      {view === "FINAL" ? <IncomingFinalDialog open={open} incoming={incoming} recovery={recovery} onClose={() => onOpenChange(false)} />
        : <IncomingDecisionDialog {...recovery} open={open} onOpenChange={onOpenChange} onFinal={onFinal} incoming={incoming} />}
    </WithBaUpload>
  );
}

async function openView(view: DecisionView, incoming: ResponseQCIncomingDTO, grants: string[]) {
  const { wrapper, client } = setupQueryClient();
  const store = signInWith(grants);
  const onOpenChange = vi.fn();
  const onFinal = vi.fn();
  const ui = (next: ResponseQCIncomingDTO, open: boolean) => <Provider store={store}><Page {...{ view, open, onOpenChange, onFinal }} incoming={next} /></Provider>;
  const { rerender, unmount } = render(ui(incoming, true), { wrapper });
  await draftRead();
  return { client, onOpenChange, onFinal, unmount, update: (next: ResponseQCIncomingDTO, open = true) => rerender(ui(next, open)) };
}
export const openDecision = (incoming: ResponseQCIncomingDTO, grants = RELEASE_GRANTS) => openView("QUALITY", incoming, grants);
/** "Keputusan Akhir". A sample is a Goods Issue, so it needs the key of that screen too. */
export const openFinal = (incoming: ResponseQCIncomingDTO, grants = [...RELEASE_GRANTS, "qc:issue:write"]) => openView("FINAL", incoming, grants);

export const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
export const field = (name: string | RegExp, scope = within(document.body)) => scope.getByRole<HTMLInputElement>("textbox", { name });
export const type = (name: string | RegExp, value: string, scope = within(document.body)) => fireEvent.change(field(name, scope), { target: { value } });
export const image = (name = "foto.jpg") => new File(["x"], name, { type: "image/jpeg" });

const named = (name: string) => (found: string) => found.replace(/\s*\*$/, "") === name;
export const total = () => screen.getByRole<HTMLInputElement>("textbox", { name: /^Total Issue/ });
export const typeTotal = (value: string) => fireEvent.change(total(), { target: { value } });
export const line = (position: number) => within(screen.getByRole("group", { name: `Issue ${position}` }));
export const pick = (name: string | RegExp) => fireEvent.click(screen.getByRole("radio", { name }));

/** Fills a baris issue. The first one opens with the Total Issue; another one is added first. A photo waits for its copy. */
export async function fillDefect(position: number, qty: string, reason: string, photo?: string) {
  if (!screen.queryByRole("group", { name: `Issue ${position}` })) click("Tambah Keterangan");
  const entry = line(position);
  fireEvent.change(entry.getByRole("textbox", { name: named("Jumlah") }), { target: { value: qty } });
  fireEvent.change(entry.getByRole("textbox", { name: named("Keterangan") }), { target: { value: reason } });
  if (!photo) return entry;
  fireEvent.change(entry.getByLabelText(`File foto issue ${position}`), { target: { files: [image(photo)] } });
  await entry.findByRole("button", { name: `Lihat Foto 1: ${reason}` });
  return entry;
}
