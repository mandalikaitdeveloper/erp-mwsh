import { useCallback, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { rmMovementQueries } from "./movement.queries";
import * as movementService from "./movement.service";
import type { QueryRMMovementDTO, RequestCorrectRMMovementDTO } from "./movement.schema";

const ROUTE_ID = "/(application)/inventory/rm/movement/";
const ROUTE_PATH = "/inventory/rm/movement/";

export function useRMMovementQuery(params: QueryRMMovementDTO) {
    const q = useQuery(rmMovementQueries.list(params));
    return { data: q.data?.data ?? [], meta: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

export function useCorrectRMMovement() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    return useMutation<void, ApiClientError, { id: number; body: RequestCorrectRMMovementDTO }>({
        mutationFn: ({ id, body }) => movementService.correct(id, body),
        onSuccess: () => {
            setNotif({ title: "Koreksi Gerakan", message: "Koreksi berhasil dicatat" });
            qc.invalidateQueries({ queryKey: ["monitoring.rm.movement"], type: "all" });
            qc.invalidateQueries({ queryKey: ["monitoring.rm.stock"], type: "all" });
        },
    });
}

export function useRMMovementTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryRMMovementDTO>) => navigate({ from: ROUTE_PATH, search: (prev: QueryRMMovementDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [typeFilter, setTypeFilter] = useState<QueryRMMovementDTO["type"]>(search.type);

    const queryParams = useMemo<QueryRMMovementDTO>(
        () => ({ take: search.take ?? 50, page: search.page ?? 1, rm_id: search.rm_id, location_id: search.location_id, type: typeFilter, sortOrder: search.sortOrder ?? "desc" }),
        [search, typeFilter],
    );

    return {
        typeFilter, setTypeFilter: (t: QueryRMMovementDTO["type"]) => { setTypeFilter(t); patch({ type: t, page: 1 }); },
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}
