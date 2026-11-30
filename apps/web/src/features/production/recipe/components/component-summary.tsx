import { InfoCard } from "@/components/ui/info-card";
import { InfoField } from "@/components/ui/info-field";
import { formatNumber, formatUnitPrice } from "@/lib/utils";
import type { ResponseProductionRecipeComponentDTO } from "@erp/shared/production/recipe/recipe.schema";

/** The left column of the component detail: stock status and component information (ui.md, Component detail). */
export function ComponentSummary({ detail }: { detail: ResponseProductionRecipeComponentDTO }) {
  // BR28: the price shows only with commercial access; the API sends `commercial` only then.
  const commercial = detail.commercial_access ? detail.commercial : undefined;
  const priceText = commercial && commercial.price !== null && commercial.currency !== null
    ? formatUnitPrice(commercial.price, commercial.currency)
    : "—";

  return (
    <div className="flex flex-col gap-5">
      <InfoCard label="Status persediaan">
        <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
          Stok, kebutuhan, dan stock gap belum tersedia.
        </p>
      </InfoCard>
      <InfoCard label="Informasi material">
        {commercial && <InfoField label="Harga beli">{priceText}</InfoField>}
        <InfoField label="Produk terdampak">{`${formatNumber(detail.affected_fg_count)} produk`}</InfoField>
        <InfoField label="Satuan">{detail.component.unit}</InfoField>
      </InfoCard>
    </div>
  );
}
