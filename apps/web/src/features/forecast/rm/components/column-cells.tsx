import { CircleHelp, TrendingUpDown } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

export function FormulaHint({
  title,
  formula,
  description,
}: {
  title: string;
  formula: string;
  description?: string;
}) {
  return (
    <Tooltip delayDuration={150}>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Lihat formula ${title}`}
          className="size-5 cursor-help rounded-md text-muted-foreground hover:bg-primary/10 hover:text-primary"
        >
          <CircleHelp className="size-3" />
        </Button>
      </TooltipTrigger>
      <TooltipContent variant="light" side="top" className="w-72 space-y-2 p-3">
        <p className="border-b border-primary/10 pb-1 text-[10px] font-black uppercase tracking-wider text-primary">
          {title}
        </p>
        <div className="wrap-break-word rounded-md border border-border bg-muted p-2 font-mono text-[10px] leading-relaxed text-foreground">
          {formula}
        </div>
        {description && (
          <p className="text-[10px] italic leading-normal text-muted-foreground">
            {description}
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

export function SkuCell({
  row,
  onRun,
}: {
  row: ResponseForecastRmDTO;
  onRun?: (row: ResponseForecastRmDTO) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      {onRun && <Can perm={PERMISSIONS.forecastRm.run}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-7 w-7 bg-primary/5 hover:bg-primary/10 border-primary/20"
              onClick={() => onRun(row)}
            >
              <TrendingUpDown className="size-3.5 text-primary" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">Run Forecast RM ini</TooltipContent>
        </Tooltip>
      </Can>}
      <span className="font-mono text-sm font-bold text-foreground">
        {row.sku}
      </span>
    </div>
  );
}

/** "Nama" cell (ui.md): the item name with a type chip, `FG` or `RM` (BR19). */
export function ItemNameCell({ row }: { row: Pick<ResponseForecastRmDTO, "name" | "item_type"> }) {
  return (
    <span className="flex w-52 max-w-52 items-start gap-2 whitespace-normal">
      <span className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">{row.name}</span>
      <Badge variant="outline" className="shrink-0 px-1.5 py-0 text-[9px] font-bold">{row.item_type}</Badge>
    </span>
  );
}

export function RowActions({
  row,
  onReset,
  onModelHistory,
}: {
  row: ResponseForecastRmDTO;
  onReset?: (row: ResponseForecastRmDTO) => void;
  onModelHistory?: (row: ResponseForecastRmDTO) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      {onModelHistory && (
        <Can perm={PERMISSIONS.forecastRm.read}>
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-[10px] py-0 px-2 font-bold"
            onClick={() => onModelHistory(row)}
          >
            Riwayat Model
          </Button>
        </Can>
      )}
      {onReset && (
        <Can perm={PERMISSIONS.forecastRm.adjust}>
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-[10px] py-0 px-2 font-bold text-destructive hover:bg-destructive/10 border-destructive/25"
            onClick={() => onReset(row)}
          >
            Reset Forecast
          </Button>
        </Can>
      )}
    </div>
  );
}
