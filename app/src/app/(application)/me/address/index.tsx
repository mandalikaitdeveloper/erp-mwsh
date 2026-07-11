import { createFileRoute } from "@tanstack/react-router";
import { meAddressQueries } from "@/features/me/address/address.queries";
import { MeAddressListPage } from "@/features/me/address/components";

export const Route = createFileRoute("/(application)/me/address/")({
    loader: ({ context }) =>
        context.queryClient.ensureQueryData(meAddressQueries.list()),
    component: MeAddressListPage,
    pendingComponent: () => <div className="p-8 text-center text-slate-400">Loading addresses...</div>,
});
