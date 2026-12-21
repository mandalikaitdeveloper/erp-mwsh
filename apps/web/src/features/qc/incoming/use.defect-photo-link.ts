import { skipToken, useQuery } from "@tanstack/react-query";
import { useStore } from "jotai";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { incomingQueries } from "./incoming.queries";

/** The short-lived link of one photo of a baris cacat (AB12). It reads only while a photo is open, and it is never kept. */
export function useDefectPhotoLink(slug: string, photoSlug: string | null) {
  const store = useStore();
  const scope = useAuthScope();
  const query = incomingQueries.defectPhoto(slug, photoSlug ?? "", scope, () => authScopeFromStore(store));
  return useQuery({ ...query, queryFn: photoSlug && scope ? query.queryFn : skipToken, refetchOnWindowFocus: false });
}
