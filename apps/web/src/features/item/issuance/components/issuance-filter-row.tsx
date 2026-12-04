import type { ReactNode } from "react";
import { Search, X } from "lucide-react";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { Button } from "@/components/ui/button";
import { MonthPicker } from "@/components/ui/form/month-picker";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useItemIssuanceActiveChannels } from "../use.issuance";
import {
  ALL_CHANNELS_OPTION, channelOptionCode, channelOptionLabel, channelOptionValue, defaultListRange, type IssuancePeriod,
} from "./issuance-labels";
import type { useIssuanceListState, useIssuanceRekapState } from "./issuance-list-state";

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <InputGroup className="col-span-2 min-w-0 rounded-md bg-card shadow-none sm:col-span-1">
      <InputGroupAddon><Search aria-hidden="true" className="size-4 text-muted-foreground" /></InputGroupAddon>
      <InputGroupInput placeholder="Cari SKU atau nama" aria-label="Cari SKU atau nama"
        value={value} className="h-9 text-sm" onChange={(event) => onChange(event.target.value)} />
      {value && (
        <InputGroupAddon align="inline-end">
          <Tooltip>
            <TooltipTrigger asChild>
              <InputGroupButton size="icon-xs" aria-label="Kosongkan Pencarian" onClick={() => onChange("")}>
                <X aria-hidden="true" className="size-4" />
              </InputGroupButton>
            </TooltipTrigger>
            <TooltipContent>Kosongkan pencarian</TooltipContent>
          </Tooltip>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

function ResetButton({ show, onReset }: { show: boolean; onReset: () => void }): ReactNode {
  return show && (
    <Button type="button" variant="ghost" size="sm" className="h-9 justify-self-start" onClick={onReset}>Atur Ulang</Button>
  );
}

const ROW_CLASS = "grid grid-cols-2 items-start gap-2 border-b border-border p-3 sm:p-4";

/** Search, month range, and channel of the tab "Per Periode" (BR12). Each change goes to the URL at once. */
export function IssuanceListFilterRow({ state }: { state: ReturnType<typeof useIssuanceListState> }) {
  const channels = useItemIssuanceActiveChannels();
  const fallback = defaultListRange();
  const { query } = state;
  const start: IssuancePeriod = { year: query.start_year ?? fallback.start.year, month: query.start_month ?? fallback.start.month };
  const end: IssuancePeriod = { year: query.end_year ?? fallback.end.year, month: query.end_month ?? fallback.end.month };
  return (
    <div role="group" aria-label="Cari dan Filter Issuance"
      className={`${ROW_CLASS} sm:grid-cols-[minmax(12rem,2fr)_repeat(3,minmax(9rem,1fr))_auto]`}>
      <SearchBox value={state.search} onChange={state.setSearch} />
      <MonthPicker value={start} placeholder="Dari Bulan" className="w-full" onChange={({ year, month }) => state.setStart(year, month)} />
      <MonthPicker value={end} placeholder="Sampai Bulan" className="w-full" onChange={({ year, month }) => state.setEnd(year, month)} />
      <Select value={channelOptionValue(query.channel_code)} onValueChange={(value) => state.setChannel(channelOptionCode(value))}>
        <SelectTrigger aria-label="Channel" className="h-9 w-full bg-card"><SelectValue placeholder="Semua Channel" /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_CHANNELS_OPTION}>Semua Channel</SelectItem>
          {channels.options.map((option) => (
            <SelectItem key={option.value} value={channelOptionValue(String(option.value))}>
              {channelOptionLabel(String(option.value), option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <ResetButton show={state.hasFilters} onReset={state.resetFilters} />
    </div>
  );
}

/** Search and month of the tab "Rekap Bulanan". The latest closed period is the latest month to pick. */
export function IssuanceRekapFilterRow({ state }: { state: ReturnType<typeof useIssuanceRekapState> }) {
  const { query } = state;
  return (
    <div role="group" aria-label="Cari dan Filter Issuance"
      className={`${ROW_CLASS} sm:grid-cols-[minmax(12rem,2fr)_minmax(9rem,1fr)_auto]`}>
      <SearchBox value={state.search} onChange={state.setSearch} />
      <MonthPicker value={{ year: query.year, month: query.month }} placeholder="Bulan" className="w-full"
        max={latestClosedPeriod()} onChange={({ year, month }) => state.setMonth(year, month)} />
      <ResetButton show={state.hasFilters} onReset={state.resetFilters} />
    </div>
  );
}
