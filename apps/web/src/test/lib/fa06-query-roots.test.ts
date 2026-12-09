import { describe, expect, it } from "vitest";
import { USER_LIST_KEY } from "@/features/rbac/rbac-keys";
import { AUTH_ME_KEY, authQueries } from "@/features/auth/auth.queries";
import { ME_KEY, meQueries } from "@/features/me/me.queries";
import { ME_ADDRESS_KEY, meAddressQueries } from "@/features/me/address/address.queries";
import { OUTLET_KEY, outletQueries } from "@/features/outlet/outlet.queries";
import { WAREHOUSE_KEY, WAREHOUSE_STOCK_KEY, warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { SUPPLIER_KEY, supplierQueries } from "@/features/suppliers/supplier.queries";
import { FRAGRANCE_SUPPLIER_KEY, fragranceQueries } from "@/features/suppliers/fragrance/fragrance.queries";
import { USER_DETAIL_KEY, userQueries } from "@/features/user/user.queries";
import { INVENTORY_UNIT_KEY, UNIT_PICKER_KEY, inventoryUnitQueries, unitPickerQueries } from "@/features/master/unit/unit.queries";
import { SIZE_PICKER_KEY, sizePickerQueries } from "@/features/master/size/size.queries";
import { FG_CATEGORY_PICKER_KEY, fgCategoryPickerQueries } from "@/features/master/fg-category/fg-category.queries";
import { RM_CATEGORY_PICKER_KEY, rmCategoryPickerQueries } from "@/features/master/rm-category/rm-category.queries";
import { INVENTORY_FG_SHEET_KEY, fgSheetQueries } from "@/features/inventory/fg/sheet/sheet.queries";
import { INVENTORY_RM_SHEET_KEY, rmSheetQueries } from "@/features/inventory/rm/sheet/sheet.queries";
import { SUPPLIER_SHEET_KEY, supplierSheetQueries } from "@/features/suppliers/sheet/sheet.queries";
import { FRAGRANCE_SUPPLIER_SHEET_KEY, fragranceSheetQueries } from "@/features/suppliers/fragrance/sheet/sheet.queries";
import { INVENTORY_FG_ISSUANCE_CHANNEL_KEY, channelQueries } from "@/features/inventory/issuance/channel/channel.queries";
import { INVENTORY_FG_STOCK_REJECT_KEY, rejectQueries } from "@/features/inventory/fg/stock/reject/reject.queries";
import { INVENTORY_RM_KEY, inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import { FORECAST_RECIPES_KEY, FORECAST_RECIPE_BOM_KEY } from "@/features/forecast/recipe-bom-cache";
import { FORECAST_RM_KEY } from "@/features/forecast/rm/rm.queries";
import { RM_ISSUANCE_QUERY_ROOT } from "@/features/inventory/issuance/rm/issuance.queries";

// FA06 (AC42, AC43): a cache call addresses the root constant of a factory. The constant keeps the value that
// the hooks and the cache helpers used as a literal, so a refresh reaches the same cache entries as before.
describe("FA06 root constants keep their wire values", () => {
    it.each([
        [AUTH_ME_KEY, "auth.me"],
        [ME_KEY, "me"],
        [ME_ADDRESS_KEY, "me.address"],
        [OUTLET_KEY, "outlets"],
        [WAREHOUSE_KEY, "warehouses"],
        [WAREHOUSE_STOCK_KEY, "warehouse-stock"],
        [SUPPLIER_KEY, "suppliers"],
        [FRAGRANCE_SUPPLIER_KEY, "fragrance-suppliers"],
        [USER_DETAIL_KEY, "user.detail"],
        [INVENTORY_UNIT_KEY, "inventory.unit"],
        [UNIT_PICKER_KEY, "master.unit"],
        [SIZE_PICKER_KEY, "master.size"],
        [FG_CATEGORY_PICKER_KEY, "master.fg-category"],
        [RM_CATEGORY_PICKER_KEY, "master.rm-category"],
        [INVENTORY_FG_SHEET_KEY, "inventory.fg.sheet"],
        [INVENTORY_RM_SHEET_KEY, "inventory.rm.sheet"],
        [SUPPLIER_SHEET_KEY, "suppliers.sheet"],
        [FRAGRANCE_SUPPLIER_SHEET_KEY, "fragrance-suppliers.sheet"],
        [INVENTORY_FG_ISSUANCE_CHANNEL_KEY, "inventory.fg.issuance.channel"],
        [INVENTORY_FG_STOCK_REJECT_KEY, "inventory.fg.stock.reject"],
        [INVENTORY_RM_KEY, "inventory.rm"],
        [FORECAST_RECIPES_KEY, "forecast.recipes"],
        [FORECAST_RECIPE_BOM_KEY, "forecast.recipe.bom"],
        [FORECAST_RM_KEY, "forecast-rm"],
    ])("%s", (constant, value) => {
        expect(constant).toBe(value);
    });

    it("keeps the array roots", () => {
        expect(USER_LIST_KEY).toEqual(["user.list"]);
        expect(RM_ISSUANCE_QUERY_ROOT).toEqual(["inventory", "issuance", "rm"]);
    });
});

describe("FA06 factories build their keys from the root constant", () => {
    it.each([
        ["auth me", authQueries.me("token-1234567890abcd").queryKey, AUTH_ME_KEY],
        ["me profile", meQueries.profile().queryKey, ME_KEY],
        ["me address", meAddressQueries.list().queryKey, ME_ADDRESS_KEY],
        ["outlet list", outletQueries.list({}).queryKey, OUTLET_KEY],
        ["warehouse list", warehouseQueries.list({}).queryKey, WAREHOUSE_KEY],
        ["supplier list", supplierQueries.list({}).queryKey, SUPPLIER_KEY],
        ["fragrance list", fragranceQueries.list({}).queryKey, FRAGRANCE_SUPPLIER_KEY],
        ["user detail", userQueries.detail("u-1").queryKey, USER_DETAIL_KEY],
        ["unit list", inventoryUnitQueries.list({ take: 10 }).queryKey, INVENTORY_UNIT_KEY],
        ["unit detail", inventoryUnitQueries.detail(3).queryKey, INVENTORY_UNIT_KEY],
        ["unit picker", unitPickerQueries.list({ take: 100 }).queryKey, UNIT_PICKER_KEY],
        ["size picker", sizePickerQueries.list({ take: 100 }).queryKey, SIZE_PICKER_KEY],
        ["fg category picker", fgCategoryPickerQueries.list({ take: 100 }).queryKey, FG_CATEGORY_PICKER_KEY],
        ["rm category picker", rmCategoryPickerQueries.list({ take: 100 }).queryKey, RM_CATEGORY_PICKER_KEY],
        ["fg sheet status", fgSheetQueries.resyncAllStatus().queryKey, INVENTORY_FG_SHEET_KEY],
        ["rm sheet status", rmSheetQueries.resyncAllStatus().queryKey, INVENTORY_RM_SHEET_KEY],
        ["supplier sheet status", supplierSheetQueries.resyncAllStatus().queryKey, SUPPLIER_SHEET_KEY],
        ["fragrance sheet status", fragranceSheetQueries.resyncAllStatus().queryKey, FRAGRANCE_SUPPLIER_SHEET_KEY],
        ["channel list", channelQueries.list({}).queryKey, INVENTORY_FG_ISSUANCE_CHANNEL_KEY],
        ["reject detail", rejectQueries.detail("rj-1").queryKey, INVENTORY_FG_STOCK_REJECT_KEY],
        ["rm list", inventoryRmQueries.list({}).queryKey, INVENTORY_RM_KEY],
    ])("%s", (_name, queryKey, root) => {
        expect(queryKey[0]).toBe(root);
    });

    it("the four sheet status keys end with resyncAllStatus", () => {
        for (const options of [fgSheetQueries, rmSheetQueries, supplierSheetQueries, fragranceSheetQueries]) {
            expect(options.resyncAllStatus().queryKey[1]).toBe("resyncAllStatus");
        }
    });
});
