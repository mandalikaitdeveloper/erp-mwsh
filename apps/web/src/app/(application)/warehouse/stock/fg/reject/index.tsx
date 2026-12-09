import { createFileRoute, redirect } from "@tanstack/react-router";
import { validateConditionSearch } from "@/features/warehouse/stock/condition/condition-search";

// The old Riwayat Reject URL. The condition list keeps the search, the page, and the page size (ui.md, S7e).
export const Route = createFileRoute("/(application)/warehouse/stock/fg/reject/")({
    validateSearch: validateConditionSearch,
    beforeLoad: ({ search }) => {
        throw redirect({ to: "/warehouse/stock/fg/condition", search });
    },
});
