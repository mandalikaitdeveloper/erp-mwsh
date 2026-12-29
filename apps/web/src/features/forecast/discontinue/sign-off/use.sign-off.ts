import { useQuery } from "@tanstack/react-query";
import type { QueryDiscontinueSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { discontinueSignOffQueries } from "./sign-off.queries";

export const useDiscontinueSignOff = (params: QueryDiscontinueSignOffDTO | null) => useQuery(discontinueSignOffQueries.view(params));
