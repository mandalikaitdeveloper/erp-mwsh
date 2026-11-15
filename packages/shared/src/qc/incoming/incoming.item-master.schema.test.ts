import { describe, expect, test } from "bun:test";
import { QCLotReferenceSchema, ResponseQCIncomingSchema } from "./incoming.schema.js";

describe("QC lot reference without the paired FG (README: pair fields leave the DTOs)", () => {
  test("the lot reference has no fg field; destination_kind stays", () => {
    expect(QCLotReferenceSchema.shape).not.toHaveProperty("fg");
    expect(QCLotReferenceSchema.shape).toHaveProperty("destination_kind");
  });

  test("an incoming detail lot has no fg field", () => {
    const lots = ResponseQCIncomingSchema.shape.items.unwrap().element.shape.lots.element;
    expect(lots.shape).not.toHaveProperty("fg");
  });
});
