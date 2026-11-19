// app/src/features/auth/use.auth.ts
// Hook split per frontend-dev-flow: READ / WRITE / ACTION / wrapper.
// useAuthDetail & useAuthTableState = N/A for auth.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useNavigate } from "@tanstack/react-router";
import type { ApiClientError } from "@/lib/api";
import { ACT_AS_KEY } from "@/features/me/act-as/act-as.queries";
import { useActionActAs } from "@/features/me/act-as/use.act-as";
import { ACT_AS_GRANT_KEY } from "@/features/user/act-as-grant/act-as-grant.queries";
import * as authService from "./auth.service";
import { authQueries } from "./auth.queries";
import { enqueueCookieRequest, refreshForCurrentSession, StaleRefreshSessionError } from "./auth.refresh-lock";
import { currentRefreshSession } from "./auth.refresh-session";
import {
  clearSessionAtom,
  currentUserAtom,
  effectiveTokenAtom,
  endActAsAtom,
  isActAsAtom,
  isAuthenticatedAtom,
  setSessionAtom,
  setTokensAtom,
} from "./auth.store";
import type {
  ResponseLoginDTO,
  RequestLoginDTO,
  ResponseLogoutDTO,
  ResponseRefreshDTO,
} from "./auth.schema";

/** READ — current user (/me), enabled when an access token exists. Reads the act-as token during act-as. */
export const useAuth = () => {
  const accessToken = useAtomValue(effectiveTokenAtom);
  return useQuery(authQueries.me(accessToken));
};

/** WRITE — login. */
export const useFormAuth = () => {
  const qc = useQueryClient();
  const setSession = useSetAtom(setSessionAtom);

  const login = useMutation<ResponseLoginDTO, ApiClientError, RequestLoginDTO>({
    mutationKey: ["auth.login"],
    // Login changes the refresh cookie: it runs in the order of the tab, after any refresh or logout queued before it.
    mutationFn: (input) => enqueueCookieRequest(() => authService.login(input)),
    onSuccess: (data) => {
      setSession({
        user: data.user,
        tokens: {
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          accessTokenExpiresIn: data.accessTokenExpiresIn,
          refreshTokenExpiresIn: data.refreshTokenExpiresIn,
        },
      });
      void qc.invalidateQueries({ queryKey: ["auth.me"], type: "all" });
      // Drop any prior user's personal caches so a new login never sees stale data.
      qc.removeQueries({ queryKey: ["me"] });
      qc.removeQueries({ queryKey: ["me.address"] });
      qc.removeQueries({ queryKey: [ACT_AS_KEY] });
      qc.removeQueries({ queryKey: [ACT_AS_GRANT_KEY] });
    },
  });

  return { login };
};

/** ACTION — refresh + logout. */
export const useActionAuth = () => {
  const qc = useQueryClient();
  const clearSession = useSetAtom(clearSessionAtom);
  const navigate = useNavigate();
  const store = useStore();
  const { end: endActAs } = useActionActAs();

  const refresh = useMutation<ResponseRefreshDTO, ApiClientError, void>({
    mutationKey: ["auth.refresh"],
    // Bound to the session of the tab now; the tokens are applied only to a session that is still current, in the same
    // step as the last check of that session.
    mutationFn: () => refreshForCurrentSession(() => authService.refresh(), () => currentRefreshSession(store), (tokens) => store.set(setTokensAtom, tokens)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["auth.me"], type: "all" });
    },
    onError: (error) => {
      // A refresh that went stale says nothing about the live session: it must not clear it.
      if (error instanceof StaleRefreshSessionError) return;
      clearSession();
      void navigate({ to: "/login" });
    },
  });

  const logout = useMutation<ResponseLogoutDTO, ApiClientError, void>({
    mutationKey: ["auth.logout"],
    // The whole logout, including the act-as end that comes first, is one entry of the cookie queue, taken before the
    // first await. A login or refresh made around it runs strictly before or after it, so a logout never revokes the
    // cookie of a login that came later, and the local session is cleared inside the entry, before the next one starts.
    mutationFn: () =>
      enqueueCookieRequest(async () => {
        try {
          // Logout during act-as ends the server session first, with the own token (best effort).
          if (store.get(isActAsAtom)) {
            store.set(endActAsAtom);
            await endActAs.mutateAsync().catch(() => undefined);
          }
          return await authService.logout();
        } finally {
          clearSession();
          qc.removeQueries({ queryKey: ["auth.me"] });
          // Personal caches are user-scoped only by login/logout — clear them here too.
          qc.removeQueries({ queryKey: ["me"] });
          qc.removeQueries({ queryKey: ["me.address"] });
          qc.removeQueries({ queryKey: [ACT_AS_KEY] });
          qc.removeQueries({ queryKey: [ACT_AS_GRANT_KEY] });
        }
      }),
    onSettled: () => {
      // Only a tab that is still signed out goes to the login page; a login that was queued after the logout stays.
      if (!store.get(isAuthenticatedAtom)) void navigate({ to: "/login" });
    },
  });

  return { refresh, logout };
};

/** Wrapper — component-ready bundled state. */
export const useAuthQuery = () => {
  const me = useAuth();
  const userInStore = useAtomValue(currentUserAtom);
  const isAuthenticated = useAtomValue(isAuthenticatedAtom);

  return {
    user: me.data?.account ?? userInStore ?? null,
    isAuthenticated,
    isLoading: me.isLoading,
    isError: me.isError,
    error: me.error,
  };
};
