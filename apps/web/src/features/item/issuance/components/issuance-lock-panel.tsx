import { useState } from "react";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useAllChannels } from "@/features/inventory/issuance/fg/use.issuance";
import { useSingleFlight } from "@/hooks/use-single-flight";
import { useActionItemIssuance } from "../use.issuance";
import type { ItemIssuanceType } from "../issuance.service";
import { IssuanceItemPicker, type IssuanceItemChoice } from "./issuance-item-picker";
import type { IssuancePeriod } from "./issuance-labels";

const ALL_CHANNELS = "ALL";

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
  const { channels } = useAllChannels();
  const [item, setItem] = useState<IssuanceItemChoice | null>(target.item);
  const [period, setPeriod] = useState<IssuancePeriod>(target.period);
  const [channel, setChannel] = useState(target.channelCode ?? ALL_CHANNELS);
  const [action, setAction] = useState<"lock" | "unlock">("lock");
  const [failure, setFailure] = useState<string | null>(null);
  const actionLabel = action === "lock" ? "Kunci" : "Buka Kunci";

  // A double click sends one request. The pending flag of the mutation updates too late to block a second click.
  const submit = useSingleFlight(async () => {
    if (!item) return;
    setFailure(null);
    try {
      await lock.mutateAsync({
        item_id: item.item_id, year: period.year, month: period.month, action,
        ...(channel === ALL_CHANNELS ? {} : { channel_code: channel }),
      });
      onClose();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Gagal memproses kunci. Coba lagi.");
    }
  });
  const busy = lock.isPending;

  return (
    <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <SheetContent className="sm:max-w-md">
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
          <SheetHeader>
            <SheetTitle>Kunci atau Buka Kunci</SheetTitle>
            <SheetDescription>Data issuance yang terkunci tidak bisa diubah lewat simpan atau import.</SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-4 px-4">
            {failure && <Alert variant="destructive" className="rounded-md"><AlertDescription>{failure}</AlertDescription></Alert>}
            <div className="grid gap-1.5">
              <Label>Item *</Label>
              {target.item
                ? <p className="text-sm font-medium text-foreground">{`${target.item.sku} — ${target.item.name}`}</p>
                : <IssuanceItemPicker type={type} value={item} onChange={setItem} disabled={busy} />}
            </div>
            <div className="grid gap-1.5">
              <Label>Periode *</Label>
              <MonthPicker value={period} onChange={setPeriod} className="w-full" disabled={busy} max={latestClosedPeriod()} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="issuance-lock-channel">Channel</Label>
              <Select value={channel} onValueChange={setChannel} disabled={busy}>
                <SelectTrigger id="issuance-lock-channel" aria-label="Channel" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_CHANNELS}>Semua Channel</SelectItem>
                  {channels.map((entry) => <SelectItem key={entry.code} value={entry.code}>{entry.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="issuance-lock-action">Aksi *</Label>
              <Select value={action} onValueChange={(value) => setAction(value === "unlock" ? "unlock" : "lock")} disabled={busy}>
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
            <Button type="submit" disabled={!item || busy}>{busy ? "Memproses..." : actionLabel}</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
