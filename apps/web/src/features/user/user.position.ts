import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import {
  ResponsePositionOptionListSchema,
  type ResponsePositionOptionDTO,
} from "@erp/shared/rbac/position/position-options.schema";
export type PositionOptionDTO = ResponsePositionOptionDTO;

const listPositions = async (): Promise<{ items: PositionOptionDTO[] }> => {
  const response: unknown = await apiFetch("/users/position-options");
  return ResponsePositionOptionListSchema.parse(response);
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
  const options = (data?.items ?? []).map((p) => ({
    value: p.id,
    label: `${p.name} (${p.slug})`,
  }));
  return { options, isLoading };
}
