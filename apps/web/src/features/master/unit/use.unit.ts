import { useCallback, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import * as unitService from "./unit.service";
import {
    QueryUnitSchema,
    type QueryUnitDTO,
    type RequestUnitDTO,
    type ResponseUnitDTO,
} from "@erp/shared/master/unit/unit.schema";

const ROUTE_ID = "/(application)/master/unit/";
const ROUTE_PATH = "/master/unit/";

export function useInventoryUnit(params?: QueryUnitDTO, id?: number) {
    const validId = typeof id === "number" && Number.isFinite(id) && id > 0;
    const isListActive = !!(params && !validId);
    const isDetailActive = !!(validId && !params);
    const list = useQuery({
        queryKey: ["inventory.unit", params],
        queryFn: params && !validId ? () => unitService.list(params) : skipToken,
    });
    const detail = useQuery({
        queryKey: ["inventory.unit", validId ? id : "noop"],
        queryFn: validId && !params ? () => unitService.detail(id) : skipToken,
    });
    return {
        units: list.data,
        unit: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        /** True when the active query ended in success. */
        refetch: async (): Promise<boolean> => {
            if (isListActive) return (await list.refetch()).isSuccess;
            if (isDetailActive) return (await detail.refetch()).isSuccess;
            return false;
        },
    };
}

type UnitCommand =
    | { kind: "create"; body: RequestUnitDTO }
    | { kind: "update"; id: number; body: Partial<RequestUnitDTO> };

/**
 * Unit create and update on the outcome layer (FS12, ADR 0015). The unit contract has no `idempotency_key`, so the
 * attempt key stays on the client and the service does not send it. A resend gives no replay proof (BR9).
 */
interface UnitFormOptions {
    /** Called after a confirmed save, with whether the list refresh that follows it ended fresh (DS-M07, AC12). */
    onRefreshResult?: (fresh: boolean) => void;
}

export function useFormInventoryUnit(options: UnitFormOptions = {}) {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const store = useStore();
    useAtomValue(currentUserAtom);
    const readIdentity = useCallback(() => store.get(currentUserAtom)?.id ?? null, [store]);
    const slot = useCommandAttemptSlot<UnitCommand, string | null, null>();
    const savedKind = useRef<UnitCommand["kind"]>("create");

    const outcome = useCommandOutcome<UnitCommand, ResponseUnitDTO, string | null, null>({
        slot,
        readIdentity,
        target: null,
        // The mounted list reads: a list key holds the params object as its second part.
        refreshQueryKeys: () =>
            qc
                .getQueryCache()
                .findAll({ queryKey: ["inventory.unit"], type: "active" })
                .map((query) => query.queryKey)
                .filter((key) => typeof key[1] === "object" && key[1] !== null),
        onRefreshResult: options.onRefreshResult,
        execute: (command, _key, isCurrent) =>
            command.kind === "create"
                ? unitService.create(command.body, isCurrent)
                : unitService.update(command.id, command.body, isCurrent),
        onCommit: () => {
            setNotif(
                savedKind.current === "create"
                    ? { title: "Tambah Unit", message: "Unit berhasil ditambahkan" }
                    : { title: "Ubah Unit", message: "Unit berhasil diperbarui" },
            );
            void qc.invalidateQueries({ queryKey: ["inventory.unit"], type: "all" });
        },
    });

    const send = async (command: UnitCommand) => {
        savedKind.current = command.kind;
        try {
            return await outcome.submit(command);
        } catch (error) {
            // A confirmed rejection of the first send ends the attempt: the form unlocks for another try.
            if (slot.get()?.phase === "failed") outcome.discard();
            throw error;
        }
    };

    const rejection = outcome.attempt?.result?.kind === "rejected" ? outcome.attempt.result.error : undefined;
    return {
        status: outcome.status,
        attempt: outcome.attempt,
        isSaving: outcome.isSaving,
        canResend: outcome.canResend,
        /** A resend answered 409 UNIT_NAME_TAKEN: the first send may have saved the unit (BR9). */
        nameTaken: apiErrorCode(rejection) === "UNIT_NAME_TAKEN",
        create: (body: RequestUnitDTO) => send({ kind: "create", body: { ...body } }),
        update: (id: number, body: Partial<RequestUnitDTO>) => send({ kind: "update", id, body: { ...body } }),
        resend: () => {
            const held = slot.get();
            if (held) savedKind.current = held.payload.kind;
            return outcome.resend();
        },
        discard: outcome.discard,
    };
}

export function useActionInventoryUnit() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: ["inventory.unit"], type: "all" });

    const deleteUnit = useMutation<{ deleted: number }, ApiClientError, number>({
        mutationFn: (id) => unitService.deleteUnit(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Unit", message: "Unit dihapus" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus unit" }),
    });

    const bulkDelete = useMutation<{ deleted: number }, ApiClientError, number[]>({
        mutationFn: (ids) => unitService.bulkDelete(ids),
        onSuccess: (data) => {
            setNotif({ title: "Hapus Unit", message: `${data.deleted} unit dihapus` });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus unit" }),
    });

    return { deleteUnit, bulkDelete };
}

export function useInventoryUnitTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = QueryUnitSchema.parse(useSearch({ from: ROUTE_ID }));
    const patch = useCallback(
        (next: Partial<QueryUnitDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryUnitDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value || undefined, page: 1 });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const sortBy = search.sortBy ?? "name";
    const sortOrder = search.sortOrder ?? "asc";
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QueryUnitDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const queryParams = useMemo<QueryUnitDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        patch,
    };
}

export function useInventoryUnitQuery(params: QueryUnitDTO) {
    const q = useInventoryUnit(params);
    return { data: q.units?.items ?? [], meta: q.units, ...q };
}
