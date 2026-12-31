import { cn } from "@/lib/utils";
import { poProcessDeadlineText, type PoProcessDeadlineResult } from "../po-process-deadline";

const TONE_CLASS: Record<Exclude<PoProcessDeadlineResult["tone"], "normal">, string> = {
    soon: "text-warning",
    overdue: "text-destructive",
};

/** SAP Fiori object status: colored text only. A deadline with time left has no status. */
export function PoProcessDeadlineStatus({ result, className }: { result: PoProcessDeadlineResult; className?: string }) {
    const { suffix } = poProcessDeadlineText(result);
    if (result.tone === "normal" || suffix === null) return null;
    return <span className={cn("text-xs font-medium", TONE_CLASS[result.tone], className)}>{suffix}</span>;
}

/** The deadline date in the text style of its parent, with the object status below (table cell and detail fact). */
export function PoProcessDeadlineValue({ result }: { result: PoProcessDeadlineResult }) {
    return (
        <>
            <span className="block whitespace-nowrap">{poProcessDeadlineText(result).date}</span>
            <PoProcessDeadlineStatus result={result} className="block whitespace-nowrap" />
        </>
    );
}
