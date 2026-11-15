import type { PaginatedResponse } from "../../../../types/index.js";
import { listCategories } from "../fg-category/fg-category.service.js";
import type { QueryRMCategoryDTO, ResponseRMCategoryDTO } from "./rm-category.schema.js";

// IM16: the RM menu reads the same item_categories list as the FG menu.
export const listRMCategories = async (
    query: QueryRMCategoryDTO,
): Promise<PaginatedResponse<ResponseRMCategoryDTO, QueryRMCategoryDTO>> => listCategories(query);
