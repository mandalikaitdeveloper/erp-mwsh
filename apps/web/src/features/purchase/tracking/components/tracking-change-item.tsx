import type { ResponsePurchaseTrackingChangeDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatWib } from "@/lib/utils";
import { describeTrackingChange, type TrackingChangeLabels } from "../tracking-change";

export type TrackingChangeItemProps = {
    change: ResponsePurchaseTrackingChangeDTO;
    labels: TrackingChangeLabels;
};

/** One entry of the history timeline: the change as a sentence, with its time, its user, and the values in a detail. */
export function TrackingChangeItem({ change, labels }: TrackingChangeItemProps) {
    const description = describeTrackingChange(change, labels);
    return (
        <li className="flex flex-col gap-1 border-l-2 border-border py-2 pl-3">
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <time className="tabular-nums">{formatWib(change.created_at)}</time>
                <span className="font-medium text-foreground">{change.actor_email}</span>
                {change.act_as_target_email && <span>Act-as: {change.act_as_target_email}</span>}
            </div>
            <p className="text-sm">
                <span className="font-bold">{description.title}</span>
                {description.subject && <span className="block text-xs text-muted-foreground">{description.subject}</span>}
            </p>
            {change.reason && <p className="whitespace-pre-wrap break-words text-xs">{change.reason}</p>}
            {description.lines.length > 0 && (
                <Collapsible className="text-xs">
                    <CollapsibleTrigger asChild>
                        <Button type="button" variant="ghost" size="sm" className="h-7 w-fit px-2 text-muted-foreground">Detail perubahan</Button>
                    </CollapsibleTrigger>
                    {/* forceMount keeps the values in the page while the detail is closed; the hidden attribute hides them. */}
                    <CollapsibleContent forceMount className="flex flex-col gap-0.5 pt-1 data-[state=closed]:hidden">
                        {description.lines.map((line) => <div key={line}>{line}</div>)}
                    </CollapsibleContent>
                </Collapsible>
            )}
        </li>
    );
}
