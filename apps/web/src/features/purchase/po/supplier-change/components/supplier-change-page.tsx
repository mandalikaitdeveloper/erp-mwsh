import { DraftActionFrame } from "@/features/purchase/po/draft-action/components/draft-action-frame";
import { SupplierChangeFormBody } from "./supplier-change-form-body";

interface SupplierChangePageProps {
    slug: string;
    /** The line slugs of the URL; `undefined` = every line (BR1). */
    lines: string[] | undefined;
}

/** Ganti Supplier `/purchase/po/$slug/supplier`. The frame holds the header and the not-`DRAFT` and no-permission states. */
export function SupplierChangePage({ slug, lines }: SupplierChangePageProps) {
    return (
        <DraftActionFrame slug={slug} title="Ganti Supplier">
            {(po) => <SupplierChangeFormBody key={po.slug} po={po} initialLines={lines} />}
        </DraftActionFrame>
    );
}
