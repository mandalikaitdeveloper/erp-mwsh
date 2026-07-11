import { createFileRoute } from "@tanstack/react-router";
import { MockConsolSupplierPage } from "@/mocks/consolidation/supplier";

export const Route = createFileRoute("/(application)/consolidation/supplier/")({
    component: RouteComponent,
});

function RouteComponent() { return <MockConsolSupplierPage />; }
