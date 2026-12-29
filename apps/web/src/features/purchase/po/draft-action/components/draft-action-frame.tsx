import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ObjectPageBackLink, ObjectPageHeader } from "@/components/layout/object-page";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/components/providers/page-title";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "@/features/purchase/po/po-permissions";
import { formatPoNumberLabel } from "@/features/purchase/po/po-number-label";
import { usePurchaseOrderDetail } from "@/features/purchase/po/use.po";

interface DraftActionFrameProps {
    /** The draft that the page acts on. `null` (a merge URL without drafts): the header only. */
    slug: string | null;
    /** Screen title, e.g. "Ganti Supplier". */
    title: string;
    /** The body of the page, given the loaded draft. Shown only for a `DRAFT` that the user may write. */
    children?: (po: ResponsePurchaseOrderDTO) => ReactNode;
}

/**
 * The frame of the three draft action pages (ui.md → States): header, loading, not-`DRAFT`, and no-permission states. A failed
 * read is thrown, so the route `errorComponent` (`RouteError`) shows it. The `:write` check is UX only (FS01).
 */
export function DraftActionFrame({ slug, title, children }: DraftActionFrameProps) {
    usePageTitle(title);
    const { has } = usePermissions();
    const { data: po, isLoading, isError, error } = usePurchaseOrderDetail(slug);
    if (isError) throw error;

    const backTo = slug === null ? <Link to="/purchase/po"><ObjectPageBackLink>Kembali ke Daftar</ObjectPageBackLink></Link>
        : <Link to="/purchase/po/$slug" params={{ slug }}><ObjectPageBackLink>Kembali ke Detail</ObjectPageBackLink></Link>;
    const header = (
        <ObjectPageHeader
            backLink={backTo}
            title={po ? `${title} · ${formatPoNumberLabel(po)}` : title}
            subtitle={po ? `${po.supplier.name} · ${po.category} · ${po.currency}` : undefined}
            navigationLabel={title}
        />
    );

    let body: ReactNode = null;
    if (slug !== null && isLoading) body = <p role="status" className="text-sm text-muted-foreground">Memuat draft...</p>;
    else if (po && !has(poPermission(po.category, "write"))) {
        body = (
            <Alert variant="destructive">
                <AlertDescription className="flex flex-wrap items-center gap-3">
                    Anda tidak memiliki akses untuk mengubah draft ini
                    <Button asChild size="sm" variant="outline"><Link to="/purchase/po/$slug" params={{ slug: po.slug }}>Kembali</Link></Button>
                </AlertDescription>
            </Alert>
        );
    } else if (po && po.status !== "DRAFT") {
        body = (
            <Alert variant="warning">
                <AlertDescription className="flex flex-wrap items-center gap-3">
                    Hanya draft yang dapat diubah
                    <Button asChild size="sm" variant="outline"><Link to="/purchase/po/$slug" params={{ slug: po.slug }}>Kembali ke detail</Link></Button>
                </AlertDescription>
            </Alert>
        );
    } else if (po && children) body = children(po);

    return (
        <div className="flex w-full flex-col gap-5">
            {header}
            {body}
        </div>
    );
}
