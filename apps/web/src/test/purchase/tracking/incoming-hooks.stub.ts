// Test stand-in for the QC incoming hooks the shipment sheet reads: the destination warehouse lookup and the incoming
// detail. The component tests of the sheet mock the feature hook modules (FQ03), so they need no QueryClient.
export const useDestinationWarehouseOptions = () => ({
    options: [{ value: "gudang-rm-a", label: "Gudang RM A" }],
    finishGoodsOptions: [{ value: "gudang-fg-a", label: "Gudang FG A" }],
    isLoading: false,
    emptyMessage: null,
    isError: false,
    retry: () => {},
});

export const useIncomingDetail = () => ({ data: undefined, isError: false, isPending: true });
