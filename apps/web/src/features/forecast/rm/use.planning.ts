import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { RequestRmPlanningDTO } from "@erp/shared/forecast/rm/rm-planning.schema";
import type { ResponseForecastRmCountDTO, ResponseForecastRmMutationDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import * as planningService from "./planning.service";
import { forecastRmKeys } from "./rm.queries";

function usePlanningFeedback(affectsPurchase: boolean) {
  const client = useQueryClient();
  const notify = useSetAtom(notificationAtom);
  const error = useSetAtom(errorAtom);
  const onSuccess = useCallback(async () => {
    await Promise.all([
      client.invalidateQueries({
        predicate: query => query.queryKey[0] === forecastRmKeys.all[0] && query.queryKey[1] !== "run",
        type: "all",
      }),
      ...(affectsPurchase ? [client.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" })] : []),
    ]);
    notify({ title: "Perencanaan RM", message: "Perubahan berhasil disimpan" });
  }, [client, affectsPurchase, notify]);
  const onError = useCallback((err: ApiClientError) => {
    error({ message: err.message || "Gagal memperbarui perencanaan RM" });
  }, [error]);
  return { onSuccess, onError };
}

export function useActionRmPlanningHorizon() {
  const feedback = usePlanningFeedback(true);
  return useMutation<ResponseForecastRmCountDTO, ApiClientError,
    Required<Pick<RequestRmPlanningDTO, "rm_slugs" | "total_need_horizon">>>({
    mutationKey: ["forecast-rm", "planning", "horizon"],
    mutationFn: body => planningService.setHorizon(body), ...feedback,
  });
}

export function useFormRmPlanningOverride() {
  const feedback = usePlanningFeedback(true);
  return useMutation<ResponseForecastRmMutationDTO, ApiClientError,
    Required<Pick<RequestRmPlanningDTO, "rm_slug" | "month" | "year" | "quantity">>>({
    mutationKey: ["forecast-rm", "planning", "override"],
    mutationFn: body => planningService.saveOverride(body), ...feedback,
  });
}

export function useActionRmPlanningReset() {
  const feedback = usePlanningFeedback(true);
  return useMutation<ResponseForecastRmMutationDTO, ApiClientError,
    Required<Pick<RequestRmPlanningDTO, "rm_slug" | "month" | "year">>>({
    mutationKey: ["forecast-rm", "planning", "reset"],
    mutationFn: ({ rm_slug, month, year }) => planningService.resetOverride(rm_slug, { month, year }), ...feedback,
  });
}

export function useActionRmPlanningVisibility() {
  const feedback = usePlanningFeedback(false);
  return useMutation<ResponseForecastRmCountDTO, ApiClientError,
    Required<Pick<RequestRmPlanningDTO, "rm_slugs" | "month" | "year" | "hidden">>>({
    mutationKey: ["forecast-rm", "planning", "visibility"],
    mutationFn: body => planningService.setVisibility(body), ...feedback,
  });
}
