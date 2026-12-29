import { useQuery } from "@tanstack/react-query";
import type { QueryRmSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { rmSignOffQueries } from "./sign-off.queries";

// 1. READ — a null input gates the query (skipToken).
export const useRmSignOff = (params: QueryRmSignOffDTO | null) => useQuery(rmSignOffQueries.view(params));
