import { useNavigate } from "@tanstack/react-router";
import { PurchaseOrderEditor } from "./form/po-editor";

export function PurchaseOrderCreatePage() {
    const navigate = useNavigate();
    return (
        <div className="flex w-full flex-col gap-5">
            <h1 className="text-2xl font-bold tracking-tight uppercase">Buat Purchase Order</h1>
            <PurchaseOrderEditor
                onSaved={() => navigate({ to: "/purchase/draft" })}
            />
        </div>
    );
}
