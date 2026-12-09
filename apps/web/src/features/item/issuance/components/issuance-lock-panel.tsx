import { useRef, useState } from "react";
import type { RequestItemIssuanceLockDTO } from "@erp/shared/item/issuance/issuance.schema";
import { MutationOutcomeNotice } from "@/components/ui/mutation-outcome-notice";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { UNCERTAIN_MESSAGE, UNCERTAIN_TITLE } from "@/features/item/item-messages";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { useActionItemIssuance, useItemIssuanceAllChannels } from "../use.issuance";
import type { ItemIssuanceType } from "../issuance.service";
import { IssuanceItemPicker, type IssuanceItemChoice } from "./issuance-item-picker";
import {
  ALL_CHANNELS_OPTION, channelOptionCode, channelOptionLabel, channelOptionValue, type IssuancePeriod,
} from "./issuance-labels";

/** What opens the panel. A row presets the item (read-only); "Lainnya" leaves it empty (combobox, needs `:write`). */
export interface IssuanceLockTarget {
  item: IssuanceItemChoice | null;
  period: IssuancePeriod;
  channelCode?: string;
}

interface IssuanceLockPanelProps {
  type: ItemIssuanceType;
  /** Null means closed. */
  target: IssuanceLockTarget | null;
  onClose: () => void;
}

/** Side panel of Kunci and Buka Kunci (DS-F04, DS-O02): item, period, channel, action. The footer repeats the action. */
export function IssuanceLockPanel({ type, target, onClose }: IssuanceLockPanelProps) {
  if (target === null) return null;
  return <LockPanel type={type} target={target} onClose={onClose} />;
}

function LockPanel({ type, target, onClose }: IssuanceLockPanelProps & { target: IssuanceLockTarget }) {
  const { lock } = useActionItemIssuance(type);
  const { channels } = useItemIssuanceAllChannels();
  const [item, setItem] = useState<IssuanceItemChoice | null>(target.item);
  const [period, setPeriod] = useState<IssuancePeriod>(target.period);
  const [channel, setChannel] = useState(channelOptionValue(target.channelCode));
  const [action, setAction] = useState<"lock" | "unlock">("lock");
  const [failure, setFailure] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const attemptRef = useRef<RequestItemIssuanceLockDTO | null>(null);
  const actionLabel = action === "lock" ? "Kunci" : "Buka Kunci";

  // A double click sends one request. The pending flag of the mutation updates too late to block a second click.
  // A resend sends the body of the first attempt (DS-M07); lock and unlock are absolute, so a repeat is safe.
  const submit = useSingleFlight(async (resend: boolean) => {
    if (!item) return;
    setFailure(null);
    const channelCode = channelOptionCode(channel);
    const body: RequestItemIssuanceLockDTO = resend && attemptRef.current ? attemptRef.current : {
      item_id: item.item_id, year: period.year, month: period.month, action,
      ...(channelCode === undefined ? {} : { channel_code: channelCode }),
    };
    attemptRef.current = body;
    try {
      await lock.mutateAsync(body);
      onClose();
    } catch (error) {
      // A lost answer is not a failure: the change may have committed.
      if (classifyMutationOutcome(error) === "uncertain") {
        setUncertain(true);
        return;
      }
      setUncertain(false);
      attemptRef.current = null;
      setFailure(error instanceof Error ? error.message : "Gagal memproses kunci. Coba lagi.");
    }
  });
  const busy = lock.isPending;
  const frozen = busy || uncertain;

  return (
    <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <SheetContent className="sm:max-w-md">
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); void submit(false); }}>
          <SheetHeader>
            <SheetTitle>Kunci atau Buka Kunci</SheetTitle>
            <SheetDescription>Data issuance yang terkunci tidak bisa diubah lewat simpan atau import.</SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-4 px-4">
            {uncertain && <MutationOutcomeNotice title={UNCERTAIN_TITLE} description={UNCERTAIN_MESSAGE} />}
            {failure && <Alert variant="destructive" className="rounded-md"><AlertDescription>{failure}</AlertDescription></Alert>}
            <div className="grid gap-1.5">
              <Label>Item *</Label>
              {target.item
                ? <p className="text-sm font-medium text-foreground">{`${target.item.sku} — ${target.item.name}`}</p>
                : <IssuanceItemPicker type={type} value={item} onChange={setItem} disabled={frozen} />}
            </div>
            <div className="grid gap-1.5">
              <Label>Periode *</Label>
              <MonthPicker value={period} onChange={setPeriod} className="w-full" disabled={frozen} max={latestClosedPeriod()} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="issuance-lock-channel">Channel</Label>
              <Select value={channel} onValueChange={setChannel} disabled={frozen}>
                <SelectTrigger id="issuance-lock-channel" aria-label="Channel" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_CHANNELS_OPTION}>Semua Channel</SelectItem>
                  {channels.map((entry) => (
                    <SelectItem key={entry.code} value={channelOptionValue(entry.code)}>{channelOptionLabel(entry.code, entry.name)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="issuance-lock-action">Aksi *</Label>
              <Select value={action} onValueChange={(value) => setAction(value === "unlock" ? "unlock" : "lock")} disabled={frozen}>
                <SelectTrigger id="issuance-lock-action" aria-label="Aksi" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="lock">Kunci</SelectItem>
                  <SelectItem value="unlock">Buka Kunci</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <SheetFooter className="flex-row justify-end">
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Batal</Button>
            {uncertain ? (
              <Button type="button" disabled={busy} onClick={() => void submit(true)}>{busy ? "Memproses..." : "Kirim Ulang"}</Button>
            ) : (
              <Button type="submit" disabled={!item || busy}>{busy ? "Memproses..." : actionLabel}</Button>
            )}
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
