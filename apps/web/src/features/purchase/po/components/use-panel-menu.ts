import { useRef, type RefObject } from "react";
import type { PurchaseOrderPanelRequest, PurchaseOrderPanelTarget } from "./po-action-panels";

interface PanelMenu {
    /** The menu button. It gets the focus back after the panel closes. */
    trigger: RefObject<HTMLButtonElement | null>;
    /** Notes the panel of the selected item. The panel opens when the menu is closed. */
    choose: (target: PurchaseOrderPanelTarget) => void;
    onCloseAutoFocus: (event: Event) => void;
}

/** A dropdown menu whose items open a side panel: the menu closes first, so the panel owns the focus (list-and-table.md → Row actions). */
export function usePanelMenu(onOpenPanel: ((request: PurchaseOrderPanelRequest) => void) | undefined): PanelMenu {
    const trigger = useRef<HTMLButtonElement>(null);
    const chosen = useRef<PurchaseOrderPanelTarget | null>(null);
    return {
        trigger,
        choose: (target) => { chosen.current = target; },
        onCloseAutoFocus: (event) => {
            const target = chosen.current;
            chosen.current = null;
            if (target === null) return;
            event.preventDefault();
            onOpenPanel?.({ ...target, opener: trigger.current });
        },
    };
}
