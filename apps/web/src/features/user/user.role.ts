import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { ResponseRoleOptionSchema, type ResponseRoleOptionDTO } from "@erp/shared/rbac/role/role-options.schema";

export const ROLE_OPTIONS_QUERY_KEY = ["user.role-options"] as const;

export const listRoleOptions = async (): Promise<ResponseRoleOptionDTO[]> => {
    const response: unknown = await apiFetch("/users/role-options");
    return ResponseRoleOptionSchema.array().parse(response);
};

export type ToRoleSelectOptionsOptions = {
    excludeSystem?: boolean;
};

export const toRoleSelectOptions = (
    items: readonly ResponseRoleOptionDTO[],
    options?: ToRoleSelectOptionsOptions,
): { value: string; label: string }[] => {
    const filtered = options?.excludeSystem ? items.filter((role) => !role.is_system) : items;
    return filtered.map((role) => ({ value: role.id, label: role.name }));
};

export const roleOptionQueries = {
    options: () =>
        queryOptions({
            queryKey: ROLE_OPTIONS_QUERY_KEY,
            queryFn: listRoleOptions,
            staleTime: 5 * 60 * 1000,
        }),
};

export type UseRoleOptionsOptions = ToRoleSelectOptionsOptions;

/** Role dropdown options `{ value, label }` for `SelectForm` / `SelectFilter`. */
export function useRoleOptions(options?: UseRoleOptionsOptions) {
    const { data, isLoading } = useQuery(roleOptionQueries.options());
    return { options: toRoleSelectOptions(data ?? [], options), isLoading };
}
