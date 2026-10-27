import type { ReactNode } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
    SheetTrigger,
} from "@/components/ui/sheet";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { PurchaseOrderEditor } from "./po-editor";

export type PurchaseOrderEditorSection = "general" | "items" | "charges" | "terms";

export function PurchaseOrderEditorDrawer({
    children,
    open,
    onOpenChange,
    initial,
    category,
    section,
    onSaved,
}: {
    children?: ReactNode;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initial?: ResponsePurchaseOrderDTO;
    category?: PurchaseOrderCategoryDTO;
    section?: PurchaseOrderEditorSection;
    onSaved?: (po: ResponsePurchaseOrderDTO) => void;
}) {
    const editing = Boolean(initial);

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            {children ? <SheetTrigger asChild>{children}</SheetTrigger> : null}
            <SheetContent className="w-full overflow-y-auto border-border p-0 sm:max-w-4xl">
                <SheetHeader className="border-b border-border p-4 pr-12 md:p-6 md:pr-12">
                    <div className="flex items-start gap-3">
                        <div className="rounded-md bg-primary/10 p-2.5 ring-1 ring-primary/20">
                            <FileText className="size-5 text-primary" aria-hidden />
                        </div>
                        <div>
                            <SheetTitle className="text-base font-bold text-foreground">
                                {editing ? "Edit Purchase Order" : "Buat Purchase Order"}
                            </SheetTitle>
                            <SheetDescription className="text-[11px] text-muted-foreground">
                                {editing ? "Perbarui draft PO tanpa pindah halaman." : "Lengkapi PO baru tanpa pindah halaman."}
                            </SheetDescription>
                        </div>
                    </div>
                </SheetHeader>
                <div className="p-4 md:p-6">
                    <PurchaseOrderEditor initial={initial} category={category} section={section} onSaved={(po) => {
                        onOpenChange(false);
                        onSaved?.(po);
                    }} />
                </div>
            </SheetContent>
        </Sheet>
    );
}

export function PurchaseOrderDrawerButton({
    children,
    open,
    onOpenChange,
    initial,
    category,
    section,
    onSaved,
}: {
    children: ReactNode;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initial?: ResponsePurchaseOrderDTO;
    category?: PurchaseOrderCategoryDTO;
    section?: PurchaseOrderEditorSection;
    onSaved?: (po: ResponsePurchaseOrderDTO) => void;
}) {
    return (
        <PurchaseOrderEditorDrawer open={open} onOpenChange={onOpenChange} initial={initial} category={category} section={section} onSaved={onSaved}>
            <Button size="sm" variant={initial ? "outline" : "default"} className={!initial ? "font-bold" : undefined}>
                {children}
            </Button>
        </PurchaseOrderEditorDrawer>
    );
}
