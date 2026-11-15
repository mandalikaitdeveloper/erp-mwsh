import { describe, expect, test } from "bun:test";
import {
  FG_STATUS,
  ITEM_KIND,
  ITEM_ROLE,
  ITEM_STATUS,
  ItemKindEnumSchema,
  ItemRoleEnumSchema,
  ItemStatusEnumSchema,
} from "./enums.js";

describe("item master enums (IM3, D06)", () => {
  test("ITEM_STATUS holds exactly the three values of the Prisma enum ItemStatus", () => {
    expect([...ITEM_STATUS]).toEqual(["ACTIVE", "NEW_LAUNCHING", "DISCONTINUE"]);
  });

  test.each(["PENDING", "FAVOURITE", "active", ""])("ItemStatusEnumSchema rejects %p", (value) => {
    expect(ItemStatusEnumSchema.safeParse(value).success).toBe(false);
  });

  test("FG_STATUS stays unchanged for the frozen finish_goods.status column", () => {
    expect([...FG_STATUS]).toEqual(["PENDING", "ACTIVE", "FAVOURITE", "DISCONTINUE", "NEW_LAUNCHING"]);
  });

  test("ITEM_ROLE and ITEM_KIND are the wire values of roles and item_kind", () => {
    expect([...ITEM_ROLE]).toEqual(["FG", "RM"]);
    expect([...ITEM_KIND]).toEqual(["ROLE", "GENERAL"]);
    expect(ItemRoleEnumSchema.safeParse("GENERAL").success).toBe(false);
    expect(ItemKindEnumSchema.safeParse("FG").success).toBe(false);
  });
});
