import { createFileRoute } from "@tanstack/react-router";
import { resolveIssuanceLanding } from "@/features/inventory/issuance/issuance-route-guards";

export const Route = createFileRoute("/(application)/inventory/issuance/")({
  beforeLoad: ({ context }) => resolveIssuanceLanding(context.store),
});
