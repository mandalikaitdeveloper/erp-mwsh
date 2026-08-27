import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { usePurchaseOrderDetail } from "../use.po";
import { PurchaseOrderEditor } from "./form/po-editor";

export function PurchaseOrderEditPage() {
    const { slug } = useParams({ from: "/(application)/purchase/po/$slug/edit" });
    const navigate = useNavigate();
    const { data, isLoading, isError } = usePurchaseOrderDetail(slug);

    if (isLoading) return <p className="text-sm text-muted-foreground">Memuat PO...</p>;
    if (isError || !data) return <p className="text-sm text-destructive">Gagal memuat PO.</p>;

    return (
        <div className="flex w-full flex-col gap-5">
            <h1 className="text-2xl font-bold tracking-tight uppercase">Edit Purchase Order</h1>
            {data.status === "DRAFT" ? (
                <PurchaseOrderEditor
                    initial={data}
                    onSaved={() => navigate({ to: "/purchase/po/$slug", params: { slug } })}
                />
            ) : (
                <div className="rounded-md border border-info/25 bg-info/10 p-4 text-sm text-info">
                    <p>Purchase Order ini tidak dapat diedit karena hanya draft yang dapat diedit.</p>
                    <Link
                        to="/purchase/po/$slug"
                        params={{ slug }}
                        className="mt-3 inline-flex font-semibold underline underline-offset-4"
                    >
                        Lihat Detail PO
                    </Link>
                </div>
            )}
        </div>
    );
}
