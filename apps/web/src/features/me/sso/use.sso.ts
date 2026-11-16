import { useMutation, useQuery } from "@tanstack/react-query";
import type { ApiClientError } from "@/lib/api";
import type { RequestSsoAuthorizeDTO, ResponseSsoAuthorizeDTO } from "@erp/shared/me/sso/sso.schema";
import * as ssoService from "./sso.service";
import { ssoQueries } from "./sso.queries";

// Sidebar group "Aplikasi": an error or an empty list hides the group, so the caller needs no error object.
export function useSsoApps() {
    const query = useQuery(ssoQueries.apps());
    return { apps: query.data ?? [], isLoading: query.isLoading, isError: query.isError };
}

export function useActionSso() {
    // retry false: a code works once (BR4), so a second call would issue a second code.
    // gcTime 0: the result holds the one-time code in `redirect_to`; it must not stay in the mutation cache.
    const authorize = useMutation<ResponseSsoAuthorizeDTO, ApiClientError, RequestSsoAuthorizeDTO>({
        retry: false,
        gcTime: 0,
        mutationFn: (body) => ssoService.authorize(body),
    });
    return { authorize };
}
