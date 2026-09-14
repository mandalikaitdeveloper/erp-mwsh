import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import {
  ResponsePositionOptionSchema,
  type ResponsePositionOptionDTO,
} from "@erp/shared/rbac/position/position-options.schema";

const listPositions = async (): Promise<ResponsePositionOptionDTO[]> => {
  const response: unknown = await apiFetch("/users/position-options");
  return ResponsePositionOptionSchema.array().parse(response);
};

export const positionQueries = {
  options: () =>
    queryOptions({
      queryKey: ["user.position-options"],
      queryFn: listPositions,
      staleTime: 5 * 60 * 1000,
    }),
};

/** Position dropdown options `{ value, label }` for `SelectForm` / `SelectFilter`. */
export function usePositionOptions() {
  const { data, isLoading } = useQuery(positionQueries.options());
  const options = (data ?? []).map((p) => ({
    value: p.id,
    label: `${p.name} (${p.slug})`,
  }));
  return { options, isLoading };
}
