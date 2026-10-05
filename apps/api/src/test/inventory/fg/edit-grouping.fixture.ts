import prisma from "../../../config/prisma.js";
import * as fgService from "../../../modules/application/inventory/fg/fg.service.js";
import type { RequestForecastGroupAssignmentDTO } from "@erp/shared/forecast/settings/group.schema";
export const prefix = "edit-grouping-fixture-";
export const actor = "edit-grouping@test.local";
export async function cleanup() {
  await prisma.finishGoodForecastParam.updateMany({ where: { fg: { code: { startsWith: prefix } } }, data: { mirror_source_fg_id: null } });
  await prisma.finishGood.deleteMany({ where: { code: { startsWith: prefix } } });
  await prisma.forecastConfigHistory.deleteMany({ where: { actor_email: actor } });
  await prisma.forecastGroup.deleteMany({ where: { name_key: { startsWith: prefix } } });
  await prisma.finishGoodCategory.deleteMany({ where: { name: { startsWith: prefix } } });
  await prisma.unit.deleteMany({ where: { name: { startsWith: prefix } } });
  await prisma.loggingActivity.deleteMany({ where: { email: actor } });
}
export const group = (suffix = "a") => prisma.forecastGroup.create({ data: { name: `${prefix}${suffix}`, name_key: `${prefix}${suffix}`, created_by: actor, updated_by: actor } });
export const assignment = (id: string, version: number, role: RequestForecastGroupAssignmentDTO["role"] = "MAIN_BOTTLE", source: string | null = null): RequestForecastGroupAssignmentDTO => ({ id, version, role, mirror_source_fg_slug: source });
export const createFG = (suffix = "a", forecast_group?: RequestForecastGroupAssignmentDTO) => fgService.create({ code: `${prefix}${suffix}`, name: `${prefix}${suffix}`, size: 100, unit: "PCS", distribution_percentage: 25, safety_percentage: 9, forecast_group }, actor);
export const param = (slug: string) => prisma.finishGoodForecastParam.findFirstOrThrow({ where: { fg: { slug } } });
export const version = async (id: string) => (await prisma.forecastGroup.findUniqueOrThrow({ where: { id } })).version;
