import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as builderService from "./builder.service";
import { invalidateFGForecast } from "../fg-forecast-cache";
import { FG_BUILDER_INVALIDATE_KEYS } from "./builder.queries";
import type { RequestFGBuilderDTO, ResponseFGBuilderDTO } from "@erp/shared/inventory/fg/builder/builder.schema";

export type BuilderStep = "product" | "recipe" | "materials" | "forecast" | "review";

type StepInput = {
  can_forecast?: boolean;
  has_recipe: boolean;
  create_paired_rm: boolean;
  items: Array<{ mode: "EXISTING" | "NEW" }>;
};

// Pure so it can be unit-tested without rendering the wizard.
export const visibleSteps = (input: StepInput): BuilderStep[] => {
  const steps: BuilderStep[] = ["product"];
  if (input.has_recipe || input.create_paired_rm) steps.push("recipe");
  if (input.create_paired_rm || input.items.some((i) => i.mode === "NEW")) steps.push("materials");
  if (input.can_forecast) steps.push("forecast");
  steps.push("review");
  return steps;
};

export function useFormFGBuilder() {
  const setNotif = useSetAtom(notificationAtom);
  const qc = useQueryClient();

  const create = useMutation<ResponseFGBuilderDTO, ApiClientError, RequestFGBuilderDTO>({
    mutationKey: ["inventory.fg.builder", "create"],
    mutationFn: (body) => builderService.create(body),
    onSuccess: (data) => {
      const extras = [
        data.paired_rm_slug ? "1 RM pasangan" : null,
        data.created_rm_slugs.length ? `${data.created_rm_slugs.length} bahan baru` : null,
        data.created_supplier_slugs.length ? `${data.created_supplier_slugs.length} supplier baru` : null,
      ].filter(Boolean).join(", ");

      setNotif({
        title: "Buat Produk Lengkap",
        message: extras ? `Produk dibuat beserta ${extras}` : "Produk berhasil dibuat",
      });

      invalidateFGForecast(qc);
      for (const queryKey of FG_BUILDER_INVALIDATE_KEYS) {
        qc.invalidateQueries({ queryKey: [...queryKey], type: "all" });
      }
    },
  });

  return { create };
}
