import { useCallback, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { fgMovementQueries } from "./movement.queries";
import * as movementService from "./movement.service";
import type { QueryFGMovementDTO, RequestCorrectFGMovementDTO } from "./movement.schema";

const ROUTE_ID = "/(application)/inventory/fg/movement/";
const ROUTE_PATH = "/inventory/fg/movement/";

export function useFGMovementQuery(params: QueryFGMovementDTO) {
    const q = useQuery(fgMovementQueries.list(params));
    return { data: q.data?.data ?? [], meta: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

export function useCorrectFGMovement() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    return useMutation<void, ApiClientError, { id: number; body: RequestCorrectFGMovementDTO }>({
        mutationFn: ({ id, body }) => movementService.correct(id, body),
        onSuccess: () => {
            setNotif({ title: "Koreksi Gerakan", message: "Koreksi berhasil dicatat" });
            qc.invalidateQueries({ queryKey: ["monitoring.fg.movement"], type: "all" });
            qc.invalidateQueries({ queryKey: ["monitoring.fg.stock"], type: "all" });
        },
    });
}

export function useFGMovementTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGMovementDTO>) => navigate({ from: ROUTE_PATH, search: (prev: QueryFGMovementDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [typeFilter, setTypeFilter] = useState<QueryFGMovementDTO["type"]>(search.type);

    const queryParams = useMemo<QueryFGMovementDTO>(
        () => ({ take: search.take ?? 50, page: search.page ?? 1, fg_id: search.fg_id, location_id: search.location_id, type: typeFilter, sortOrder: search.sortOrder ?? "desc" }),
        [search, typeFilter],
    );

    return {
        typeFilter, setTypeFilter: (t: QueryFGMovementDTO["type"]) => { setTypeFilter(t); patch({ type: t, page: 1 }); },
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}
