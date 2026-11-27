import type { ReactNode } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

interface FgBuilderPanelShellProps {
  title: string;
  /** Called on Esc, a click outside, or the close button. The form asks first when it has changes. */
  onRequestClose: () => void;
  children: ReactNode;
}

/** The FG Builder side panel frame: one title, a close that goes through `onRequestClose`, and the body. */
export function FgBuilderPanelShell({ title, onRequestClose, children }: FgBuilderPanelShellProps) {
  return (
    <Sheet open onOpenChange={(open) => { if (!open) onRequestClose(); }}>
      <SheetContent className="sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        {children}
      </SheetContent>
    </Sheet>
  );
}
