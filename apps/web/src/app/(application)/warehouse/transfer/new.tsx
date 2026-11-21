import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { requirePermission } from "@/features/auth/require-permission";
import { PERMISSIONS } from "@/shared/permissions";
import { transferQueries } from "@/features/warehouse/transfer/transfer.queries";

export const Route = createFileRoute("/(application)/warehouse/transfer/new")({
  beforeLoad: ({ context }) => requirePermission(context.store, PERMISSIONS.warehouse.transferWrite),
  validateSearch: (search) => z.object({ source: z.string().optional() }).parse(search),
  loader: ({ context }) => context.queryClient.query({ ...transferQueries.warehouses(), staleTime: "static" }),
  component: () => null,
});
