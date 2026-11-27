import { RequestReportFgItemSchema } from "@erp/shared/item/item.schema";
import { useActionFgItem, useActionFgItemReport, useFgItems } from "@/features/item/fg/use.fg";
import { ItemListScreen, type ItemListReport } from "./item-list-screen";
import type { ItemListState } from "./item-list-state";

/** FG list container: reads the Finish Goods hooks and hands the data to the shared screen. */
export function FgItemList({ state }: { state: ItemListState }) {
  const list = useFgItems(state.query);
  const actions = useActionFgItem();
  const report = useActionFgItemReport();
  // The shared screen sends one request shape; the FG schema checks it for the FG columns.
  const fgReport: ItemListReport = {
    isPending: report.isPending,
    exportCsv: (body) => report.exportCsv(RequestReportFgItemSchema.parse(body)),
    printPdf: (body) => report.printPdf(RequestReportFgItemSchema.parse(body)),
  };

  return (
    <ItemListScreen
      type="fg"
      state={state}
      items={list.data?.items ?? []}
      total={list.data?.total}
      isLoading={list.isLoading}
      isError={list.isError}
      isFetching={list.isFetching}
      onRefresh={() => void list.refetch()}
      actions={actions}
      report={fgReport}
    />
  );
}
