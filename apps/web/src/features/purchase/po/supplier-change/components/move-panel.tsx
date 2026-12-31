import { ArrowLeftRight } from "lucide-react";
import { DraftActionPanel } from "@/features/purchase/po/draft-action/components/draft-action-panel";
import { SupplierChangeFormBody } from "./supplier-change-form-body";
import type { SupplierChangeOptions } from "../use.supplier-change";

export interface MovePanelProps extends Pick<SupplierChangeOptions, "refreshQueryKeys" | "onRefreshResult"> {
    slug: string;
    /** The lines that start checked; `undefined` = every line (U5). */
    lines?: readonly string[];
    /** The control that opened the panel. */
    opener?: HTMLElement | null;
    onClose: () => void;
}

/**
 * The side panel "Ubah Supplier" (draft-move-panel ui.md): it moves a quantity per line to a draft of the current or another
 * supplier, or changes the supplier of the whole draft. Mount it to open it. After a save it closes, and the screen under it stays (U12).
 */
export function MovePanel({ slug, lines, opener, onClose, refreshQueryKeys, onRefreshResult }: MovePanelProps) {
    return (
        <DraftActionPanel slug={slug} title="Ubah Supplier" icon={ArrowLeftRight} opener={opener} onClose={onClose}>
            {(po) => <SupplierChangeFormBody po={po} initialLines={lines} onClose={onClose} refreshQueryKeys={refreshQueryKeys} onRefreshResult={onRefreshResult} />}
        </DraftActionPanel>
    );
}
