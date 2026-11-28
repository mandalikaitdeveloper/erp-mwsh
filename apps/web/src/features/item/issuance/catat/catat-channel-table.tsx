import type { Control } from "react-hook-form";
import { StatusPill } from "@/components/ui/status-pill";
import { InputForm } from "@/components/ui/form/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatIssuanceQty } from "../components/issuance-labels";
import type { ItemIssuanceType } from "../issuance.service";
import { isCatatChannelEditable, type CatatEntryChannel, type CatatFormValues } from "./catat.schema";

interface CatatChannelTableProps {
  type: ItemIssuanceType;
  channels: readonly CatatEntryChannel[];
  control: Control<CatatFormValues>;
  total: number;
  /** The whole form is read-only: a save runs, or its outcome is uncertain (DS-O05, DS-M07). */
  frozen: boolean;
}

function ChannelNote({ channel }: { channel: CatatEntryChannel }) {
  if (channel.locked_at !== null) return <StatusPill className="border-warning/25 bg-warning/10 text-warning">Terkunci</StatusPill>;
  if (!channel.is_active) return <span className="text-xs text-muted-foreground">Nonaktif</span>;
  return null;
}

/** One row per channel: active channels take input; an inactive channel and a locked record show their value read-only (BR6, BR7). */
export function CatatChannelTable({ type, channels, control, total, frozen }: CatatChannelTableProps) {
  return (
    <Table>
      <TableHeader className="bg-muted">
        <TableRow>
          <TableHead className="text-[9px] uppercase">Channel</TableHead>
          <TableHead className="w-48 text-right text-[9px] uppercase">Qty</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {channels.map((channel, index) => (
          <TableRow key={channel.channel_code}>
            <TableCell>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-foreground">{channel.channel_code}</span>
                <span className="text-muted-foreground">{channel.channel_name}</span>
                <ChannelNote channel={channel} />
              </div>
            </TableCell>
            <TableCell className="align-top">
              <InputForm
                name={`channels.${index}.qty`}
                control={control}
                aria-label={`Qty ${channel.channel_code}`}
                inputMode="decimal"
                readOnly={frozen || !isCatatChannelEditable(channel)}
                className="text-right tabular-nums read-only:bg-muted read-only:text-muted-foreground"
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell className="font-bold">Total</TableCell>
          <TableCell className="text-right font-bold tabular-nums">{formatIssuanceQty(type, total)}</TableCell>
        </TableRow>
      </TableFooter>
    </Table>
  );
}
