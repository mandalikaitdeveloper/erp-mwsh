import { apiFetch } from "@/lib/api";
import type { RequestFGBuilderDTO, ResponseFGBuilderDTO } from "@erp/shared/inventory/fg/builder/builder.schema";

const BASE = "/inventory/fg/builder";

// `has_recipe` drives step visibility only and is not part of the shared wire
// contract (Zod strips unknown keys), so drop it here rather than in the component.
type WithFormOnly = RequestFGBuilderDTO & { has_recipe?: boolean };

export const create = (body: WithFormOnly): Promise<ResponseFGBuilderDTO> => {
  const { has_recipe: _formOnly, ...payload } = body;
  return apiFetch(BASE, { method: "POST", json: payload });
};
