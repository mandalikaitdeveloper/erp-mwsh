import type { ReactNode } from "react";
import type { WarehouseNextStepDTO } from "@erp/shared/warehouse/next-step.schema";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  nextStepFinalText,
  nextStepLineText,
  nextStepReasonText,
  type NextStepFinal,
} from "@/features/warehouse/next-step.labels";

export interface NextStepCardProps {
  /** Open steps of the transfer or opname. Each step is one line. */
  steps: readonly WarehouseNextStepDTO[];
  /** Final status of the document. Shown when the document is closed. */
  final?: NextStepFinal | null;
  /** Formatted date of the opname. Used by the NOT_YET reason only. */
  scheduledOn?: string | null;
  /** Action slot of a step the actor can take. The screen owns its mutation buttons. */
  renderAction?: (step: WarehouseNextStepDTO) => ReactNode;
}

/** Card "Menunggu": the open steps, the Peran Gudang and Warehouse of each, and the action or the reason. */
export function NextStepCard({ steps, final, scheduledOn, renderAction }: NextStepCardProps) {
  if (steps.length === 0 && !final) return null;

  return (
    <Card>
      <CardHeader>
        <h2 className="leading-none font-semibold">Menunggu</h2>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {steps.length > 0 && (
          <ul className="flex flex-col gap-3">
            {steps.map((step) => (
              <li key={step.code} className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm">{nextStepLineText(step)}</span>
                {step.can_act ? (
                  renderAction?.(step)
                ) : (
                  <span className="text-sm text-muted-foreground">{nextStepReasonText(step, scheduledOn)}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {final && <p className="text-sm">{nextStepFinalText(final)}</p>}
      </CardContent>
    </Card>
  );
}
