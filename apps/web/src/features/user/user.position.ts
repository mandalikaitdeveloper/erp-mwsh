import { queryOptions, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { apiFetch } from "@/lib/api";

/**
 * Minimal `GET /api/app/rbac/positions` consumer — just enough to populate the
 * position dropdown used by the list filter, the create form, and the
 * change-position dialog. The RBAC module has no FE feature yet, so this lives
 * with the user feature that needs it. The endpoint is gated by
 * `system:position:manage`; developers hold it, so the lookup resolves for the
 * accounts that can reach `/users` in the first place.
 */
export const PositionOptionSchema = z.object({
    id: z.string().uuid(),
    name: z.string(),
    slug: z.string(),
    is_system: z.boolean(),
});
export type PositionOptionDTO = z.infer<typeof PositionOptionSchema>;

const listPositions = (): Promise<{ items: PositionOptionDTO[] }> =>
    apiFetch("/rbac/positions", { searchParams: { take: 100 } });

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
