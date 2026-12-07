import { useMemo, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { QueryFgRecommendationSchema } from "@erp/shared/forecast/fg-recommendation/fg-recommendation.schema";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { fgRecommendationQueries } from "./fg-recommendation.queries";

const ROUTE_ID = "/(application)/forecast/fg-recommendation";
const ROUTE_PATH = "/forecast/fg-recommendation";
export function useFgRecommendationState() {
  const search = useSearch({ from: ROUTE_ID });
  const navigate = useNavigate({ from: ROUTE_PATH });
  const patch = useCallback((next: Partial<typeof search>) => navigate({ from: ROUTE_PATH, search: (prev: typeof search) => ({ ...prev, ...next }) }), [navigate]);
  const commitSearch = useCallback((value: string) => { void patch({ search: value.trim() || undefined, page: 1 }); }, [patch]);
  const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);
  const query = useMemo(() => QueryFgRecommendationSchema.parse(search), [search]);
  const data = useQuery(fgRecommendationQueries.list(query));
  return {
    query, data, search: searchInput, setSearch: setSearchInput,
    setPeriod: (month: number, year: number) => void patch({ start_month: month, start_year: year, page: 1 }),
    setHorizon: (horizon: number) => void patch({ horizon, page: 1 }),
    setPoMonths: (po_months: number) => void patch({ po_months, page: 1 }),
    setPage: (page: number) => void patch({ page }),
    setTake: (take: number) => void patch({ take, page: 1 }),
  };
}
