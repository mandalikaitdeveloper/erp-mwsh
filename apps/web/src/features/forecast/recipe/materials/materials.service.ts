import { apiFetch } from "@/lib/api";
import { ResponseRecipeMaterialSchema, type QueryRecipeMaterialDTO, type ResponseRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";

export const detail = async (rmSlug: string, params: QueryRecipeMaterialDTO): Promise<ResponseRecipeMaterialDTO> =>
  ResponseRecipeMaterialSchema.parse(await apiFetch<unknown>(
    `/forecast/recipe/materials/${encodeURIComponent(rmSlug)}`, { searchParams: params },
  ));
