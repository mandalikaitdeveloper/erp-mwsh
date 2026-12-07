import { useCallback, useMemo } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import {
    QueryIntegrationClientSchema,
    type QueryIntegrationClientDTO, type QueryIntegrationStockLocationOptionDTO, type RequestIntegrationApiKeyDTO,
    type RequestIntegrationClientDTO, type RequestIntegrationSsoSecretDTO, type RequestIntegrationSsoSettingsDTO,
    type ResponseIntegrationApiKeyCreatedDTO, type ResponseIntegrationClientDTO, type ResponseIntegrationClientDetailDTO,
    type ResponseIntegrationSsoSecretCreatedDTO,
} from "@erp/shared/integration/client/client.schema";
import type {
    RequestSsoCatalogApplyDTO, ResponseSsoCatalogApplyDTO, ResponseSsoCatalogPreviewDTO, SsoCatalogManifestDTO,
} from "@erp/shared/integration/client/catalog/catalog.schema";
import { PERMISSION_KEY } from "@/features/rbac/permission/permission.queries";
import * as integrationClientService from "./integration-client.service";
import { INTEGRATION_CLIENT_KEY, integrationClientQueries } from "./integration-client.queries";

const TITLE = "Integrasi API";

export function useIntegrationClients(params: QueryIntegrationClientDTO) {
    const query = useQuery(integrationClientQueries.list(params));
    return { clients: query.data, isLoading: query.isLoading, isFetching: query.isFetching, isError: query.isError, refetch: query.refetch };
}

export function useIntegrationClient(code: string) {
    const query = useQuery(integrationClientQueries.detail(code));
    return { client: query.data, isLoading: query.isLoading, isError: query.isError, error: query.error };
}

// enabled false (no access key, or no read permission): skipToken, no request (FD10).
export function useIntegrationSsoCatalog(code: string, enabled: boolean) {
    const options = integrationClientQueries.ssoCatalog(code);
    const query = useQuery({ ...options, queryFn: enabled ? options.queryFn : skipToken });
    return { catalog: query.data, isLoading: query.isLoading, isError: query.isError, error: query.error, refetch: query.refetch };
}

// params null = the picker is closed: skipToken, no request (FD10).
export function useIntegrationStockLocationOptions(params: QueryIntegrationStockLocationOptionDTO | null) {
    const options = integrationClientQueries.stockLocationOptions(params ?? { page: 1, take: 20 });
    const query = useQuery({ ...options, queryFn: params ? options.queryFn : skipToken });
    // refetch runs only while the picker is open (params set), so it never meets the skipToken query.
    return { options: query.data?.items ?? [], isLoading: query.isLoading, isFetching: query.isFetching, isError: query.isError, refetch: query.refetch };
}

function useInvalidateIntegrationClients() {
    const qc = useQueryClient();
    return useCallback(() => qc.invalidateQueries({ queryKey: [INTEGRATION_CLIENT_KEY], type: "all" }), [qc]);
}

export function useFormIntegrationClient() {
    const setNotif = useSetAtom(notificationAtom);
    const invalidate = useInvalidateIntegrationClients();

    const create = useMutation<ResponseIntegrationClientDetailDTO, ApiClientError, RequestIntegrationClientDTO>({
        mutationFn: (body) => integrationClientService.create(body),
        onSuccess: () => { setNotif({ title: TITLE, message: "Client berhasil ditambahkan" }); void invalidate(); },
    });
    const update = useMutation<ResponseIntegrationClientDetailDTO, ApiClientError, { code: string; body: Partial<Omit<RequestIntegrationClientDTO, "code">> }>({
        mutationFn: ({ code, body }) => integrationClientService.update(code, body),
        onSuccess: () => { setNotif({ title: TITLE, message: "Client berhasil diperbarui" }); void invalidate(); },
    });
    const updateSso = useMutation<ResponseIntegrationClientDetailDTO, ApiClientError, { code: string; body: RequestIntegrationSsoSettingsDTO }>({
        mutationFn: ({ code, body }) => integrationClientService.updateSso(code, body),
        onSuccess: () => { setNotif({ title: TITLE, message: "Pengaturan SSO disimpan" }); void invalidate(); },
    });
    return { create, update, updateSso };
}

// Preview writes nothing. Apply changes the catalog and the keys of the Hak Akses editor, so it refreshes both roots.
export function useFormIntegrationSsoCatalog() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const preview = useMutation<ResponseSsoCatalogPreviewDTO, ApiClientError, { code: string; manifest: SsoCatalogManifestDTO }>({
        mutationFn: ({ code, manifest }) => integrationClientService.previewSsoCatalog(code, manifest),
    });
    const apply = useMutation<ResponseSsoCatalogApplyDTO, ApiClientError, { code: string; name: string; body: RequestSsoCatalogApplyDTO }>({
        mutationFn: ({ code, body }) => integrationClientService.applySsoCatalog(code, body),
        onSuccess: (_result, { name }) => {
            setNotif({ title: TITLE, message: `Katalog izin ${name} diperbarui.` });
            void qc.invalidateQueries({ queryKey: [INTEGRATION_CLIENT_KEY], type: "all" });
            void qc.invalidateQueries({ queryKey: [PERMISSION_KEY], type: "all" });
        },
    });
    return { preview, apply };
}

export function useActionIntegrationClient() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateIntegrationClients();
    const onError = (fallback: string) => (err: ApiClientError) => setError({ message: err.message || fallback });

    const suspend = useMutation<ResponseIntegrationClientDTO, ApiClientError, string>({
        mutationFn: (code) => integrationClientService.suspend(code),
        onSuccess: () => { setNotif({ title: TITLE, message: "Client ditangguhkan" }); void invalidate(); },
        onError: onError("Gagal menangguhkan client"),
    });
    const activate = useMutation<ResponseIntegrationClientDTO, ApiClientError, string>({
        mutationFn: (code) => integrationClientService.activate(code),
        onSuccess: () => { setNotif({ title: TITLE, message: "Client diaktifkan" }); void invalidate(); },
        onError: onError("Gagal mengaktifkan client"),
    });
    // Secret hanya dikembalikan ke pemanggil (state lokal dialog); tidak ditulis ke query cache.
    // gcTime 0: tanpa ini hasil mutation (berisi plaintext key) tetap di mutation cache ±5 menit setelah reset().
    const createKey = useMutation<ResponseIntegrationApiKeyCreatedDTO, ApiClientError, { code: string; body: RequestIntegrationApiKeyDTO }>({
        gcTime: 0,
        mutationFn: ({ code, body }) => integrationClientService.createKey(code, body),
        onSuccess: () => { void invalidate(); },
    });
    const revokeKey = useMutation<ResponseIntegrationClientDTO, ApiClientError, { code: string; prefix: string }>({
        mutationFn: ({ code, prefix }) => integrationClientService.revokeKey(code, prefix),
        onSuccess: () => { setNotif({ title: TITLE, message: "API key dicabut" }); void invalidate(); },
        onError: onError("Gagal mencabut API key"),
    });
    // Same as createKey: the plain SSO secret stays in the dialog state only (gcTime 0).
    const createSsoSecret = useMutation<ResponseIntegrationSsoSecretCreatedDTO, ApiClientError, { code: string; body: RequestIntegrationSsoSecretDTO }>({
        gcTime: 0,
        mutationFn: ({ code, body }) => integrationClientService.createSsoSecret(code, body),
        onSuccess: () => { void invalidate(); },
    });
    const revokeSsoSecret = useMutation<ResponseIntegrationClientDetailDTO, ApiClientError, { code: string; prefix: string }>({
        mutationFn: ({ code, prefix }) => integrationClientService.revokeSsoSecret(code, prefix),
        onSuccess: () => { setNotif({ title: TITLE, message: "Secret SSO dicabut" }); void invalidate(); },
        onError: onError("Gagal mencabut secret SSO"),
    });
    return { suspend, activate, createKey, revokeKey, createSsoSecret, revokeSsoSecret };
}

const ROUTE_ID = "/(application)/integration-client/";
const ROUTE_PATH = "/integration-client/";

export function useIntegrationClientTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = QueryIntegrationClientSchema.parse(useSearch({ from: ROUTE_ID }));
    const patch = useCallback(
        (next: Partial<QueryIntegrationClientDTO>) =>
            navigate({ from: ROUTE_PATH, search: (prev: QueryIntegrationClientDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );
    // Pola resmi repo (forecast): tidak commit saat mount (deep link page 2 tetap) dan input mengikuti URL saat Back.
    const commitSearch = useCallback((value: string) => {
        void patch({ search: value.trim() || undefined, page: 1 });
    }, [patch]);
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const queryParams = useMemo<QueryIntegrationClientDTO>(
        () => ({ page: search.page ?? 1, take: search.take ?? 25, search: search.search || undefined, status: search.status }),
        [search],
    );
    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
    };
}
