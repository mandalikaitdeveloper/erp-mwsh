import { DraftActionFrame } from "@/features/purchase/po/draft-action/components/draft-action-frame";

interface SupplierChangePageProps {
    slug: string;
    /** The line slugs of the URL; `undefined` = every line (BR1). The body (T19+) reads them. */
    lines: string[] | undefined;
}

/** Ganti Supplier `/purchase/po/$slug/supplier`. T17 holds the shell; the sections come with the page track. */
export function SupplierChangePage({ slug }: SupplierChangePageProps) {
    return <DraftActionFrame slug={slug} title="Ganti Supplier" />;
}
