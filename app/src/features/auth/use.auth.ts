// app/src/features/auth/use.auth.ts
// Hook split per frontend-dev-flow: READ / WRITE / ACTION / wrapper.
// useAuthDetail & useAuthTableState = N/A for auth.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useNavigate } from "@tanstack/react-router";
import type { ApiClientError } from "@/lib/api";
import * as authService from "./auth.service";
import { authQueries } from "./auth.queries";
import { dedupRefresh } from "./auth.refresh-lock";
import {
  accessTokenAtom,
  clearSessionAtom,
  currentUserAtom,
  isAuthenticatedAtom,
  setSessionAtom,
  setTokensAtom,
} from "./auth.store";
import type {
  ResponseLoginDTO,
  RequestLoginDTO,
  ResponseLogoutDTO,
  ResponseRefreshDTO,
  ResponseRegisterDTO,
  RequestRegisterDTO,
} from "./auth.schema";

/** READ — current user (/me), enabled when an access token exists. */
export const useAuth = () => {
  const accessToken = useAtomValue(accessTokenAtom);
  return useQuery(authQueries.me(accessToken));
};

/** WRITE — register + login. */
export const useFormAuth = () => {
  const qc = useQueryClient();
  const setSession = useSetAtom(setSessionAtom);
  const navigate = useNavigate();

  const register = useMutation<ResponseRegisterDTO, ApiClientError, RequestRegisterDTO>({
    mutationKey: ["auth.register"],
    mutationFn: (input) => authService.register(input),
    onSuccess: () => {
      void navigate({ to: "/login" });
    },
  });

  const login = useMutation<ResponseLoginDTO, ApiClientError, RequestLoginDTO>({
    mutationKey: ["auth.login"],
    mutationFn: (input) => authService.login(input),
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
    },
  });

  return { register, login };
};

/** ACTION — refresh + logout. */
export const useActionAuth = () => {
  const qc = useQueryClient();
  const setTokens = useSetAtom(setTokensAtom);
  const clearSession = useSetAtom(clearSessionAtom);
  const navigate = useNavigate();

  const refresh = useMutation<ResponseRefreshDTO, ApiClientError, void>({
    mutationKey: ["auth.refresh"],
    mutationFn: () => dedupRefresh(() => authService.refresh()),
    onSuccess: (data) => {
      setTokens(data);
      void qc.invalidateQueries({ queryKey: ["auth.me"], type: "all" });
    },
    onError: () => {
      clearSession();
      void navigate({ to: "/login" });
    },
  });

  const logout = useMutation<ResponseLogoutDTO, ApiClientError, void>({
    mutationKey: ["auth.logout"],
    mutationFn: () => authService.logout(),
    onSettled: () => {
      clearSession();
      qc.removeQueries({ queryKey: ["auth.me"] });
      // Personal caches are user-scoped only by login/logout — clear them here too.
      qc.removeQueries({ queryKey: ["me"] });
      qc.removeQueries({ queryKey: ["me.address"] });
      void navigate({ to: "/login" });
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
