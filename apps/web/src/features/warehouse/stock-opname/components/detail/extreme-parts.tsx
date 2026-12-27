import { cn, formatQuantity } from "@/lib/utils";

/** Mark of an extreme difference (BR29). Text carries the meaning, so color is not the only signal (DS-A05). */
export function ExtremeBadge() {
    return (
        <span className="inline-flex items-center rounded-full border border-destructive/25 bg-destructive/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-destructive">
            Ekstrem
        </span>
    );
}

/** A difference with the minus sign "−" and no plus sign, like the item table. */
export function formatSignedDifference(value: number): string {
    return value < 0 ? `−${formatQuantity(Math.abs(value), 2)}` : formatQuantity(value, 2);
}

export function differenceTone(value: number | null | undefined): string {
    return cn(value !== null && value !== undefined && value < 0 ? "text-destructive" : value !== null && value !== undefined && value > 0 ? "text-info" : "text-foreground");
}
