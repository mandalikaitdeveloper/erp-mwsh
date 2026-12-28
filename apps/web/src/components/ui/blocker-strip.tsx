import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

export interface BlockerStripItem {
    key: string;
    /** The cause text, one line each. */
    lines: readonly string[];
    /** Muted lines under the cause, for example the rows or POs the cause names. */
    details?: readonly string[];
    /** The owners, already joined for display. */
    owners: string;
    action: string;
    /** Replaces the plain action text with a link or button whose visible text is `action`. The strip knows no route. */
    actionSlot?: ReactNode;
}

interface BlockerStripProps {
    items: readonly BlockerStripItem[];
}

/**
 * The one Alert of a screen for its blocking state: every cause with its owners and its action (DS-M01). The cause is text,
 * so color is never the only signal (DS-A05). The caller maps its codes to Indonesian text; this strip knows no domain.
 * No item shows nothing.
 */
export function BlockerStrip({ items }: BlockerStripProps) {
    if (items.length === 0) return null;
    return (
        <Alert>
            <Info aria-hidden />
            <AlertDescription>
                <ul className="flex flex-col gap-2">
                    {items.map((item) => (
                        <li key={item.key} className="flex flex-col gap-0.5">
                            {item.lines.map((line, lineIndex) => (
                                <span key={`${lineIndex}-${line}`} className="font-medium text-foreground">{line}</span>
                            ))}
                            {(item.details ?? []).map((detail, detailIndex) => (
                                <span key={`${detailIndex}-${detail}`} className="text-muted-foreground">{detail}</span>
                            ))}
                            <span className="text-muted-foreground">Pemilik: {item.owners}. Aksi: {item.actionSlot ?? item.action}.</span>
                        </li>
                    ))}
                </ul>
            </AlertDescription>
        </Alert>
    );
}
