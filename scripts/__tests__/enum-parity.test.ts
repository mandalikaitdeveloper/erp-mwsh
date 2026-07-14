import { test, expect } from "bun:test";
import { normalizeName, parsePrismaEnums, checkEnumParity } from "../parity/enum-parity.ts";

test("normalizeName strips underscores + uppercases", () => {
  expect(normalizeName("FG_STATUS")).toBe("FGSTATUS");
  expect(normalizeName("FGStatus")).toBe("FGSTATUS");
});

test("parsePrismaEnums extracts names + members, ignoring comments/@map", () => {
  const schema = `
enum FGStatus {
  PENDING
  ACTIVE // active token
  FAVOURITE
}
enum WarehouseType {
  FINISH_GOODS
  RAW_MATERIAL
}`;
  const m = parsePrismaEnums(schema);
  expect(m.get("FGStatus")).toEqual(["PENDING", "ACTIVE", "FAVOURITE"]);
  expect(m.get("WarehouseType")).toEqual(["FINISH_GOODS", "RAW_MATERIAL"]);
});

test("checkEnumParity pairs by normalized name and matches equal sets", () => {
  const shared = { FG_STATUS: ["PENDING", "ACTIVE", "FAVOURITE"] as const };
  const prisma = new Map([["FGStatus", ["FAVOURITE", "PENDING", "ACTIVE"]]]);
  const r = checkEnumParity(shared, prisma);
  expect(r.mismatches).toEqual([]);
});

test("checkEnumParity reports members present on one side only", () => {
  const shared = { STATUS: ["PENDING", "ACTIVE"] as const };
  const prisma = new Map([["STATUS", ["PENDING", "ACTIVE", "DELETE"]]]);
  const r = checkEnumParity(shared, prisma);
  expect(r.mismatches).toHaveLength(1);
  expect(r.mismatches[0]!.onlyPrisma).toEqual(["DELETE"]);
  expect(r.mismatches[0]!.onlyShared).toEqual([]);
});

test("checkEnumParity skips unpaired enums (never errors)", () => {
  const shared = { ROLE: ["STAFF"] as const };            // no Prisma Role
  const prisma = new Map([["LogActivities", ["LOGIN"]]]); // no shared
  const r = checkEnumParity(shared, prisma);
  expect(r.mismatches).toEqual([]);
  expect(r.skipped.map((s) => s.name).sort()).toEqual(["LogActivities", "ROLE"]);
});
