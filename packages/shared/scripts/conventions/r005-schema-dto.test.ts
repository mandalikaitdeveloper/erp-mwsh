import { expect, test } from "bun:test";
import { Project } from "ts-morph";
import { r005 } from "./r005-schema-dto.js";

test("R005 flags any shared schema without its DTO pair", () => {
  const project = new Project({ useInMemoryFileSystem: true });
  project.createSourceFile(
    "/repo/src/example.schema.ts",
    "export const QueryPurchaseSchema = {} as const;",
  );
  expect(r005.check(project).map((item) => item.message)).toEqual([
    "Schema 'QueryPurchaseSchema' wajib punya export type QueryPurchaseDTO",
  ]);
});

test("R005 accepts a Purchase schema with its DTO pair", () => {
  const project = new Project({ useInMemoryFileSystem: true });
  project.createSourceFile(
    "/repo/src/example.schema.ts",
    "export const QueryPurchaseSchema = {} as const; export type QueryPurchaseDTO = unknown;",
  );
  expect(r005.check(project)).toEqual([]);
});
