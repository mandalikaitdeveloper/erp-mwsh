import { describe, expect, it } from "vitest";
import { checkSelection, followLots, handOverFormSchema, startLines, toHandOverItems } from "@/features/qc/penyerahan/penyerahan-form.schema";
import { wireItemFields } from "../qc.fixtures";
import { FG_WAREHOUSE, lotPage, wireHoldLot, wireReadyLot } from "./penyerahan.fixtures";

const rowsOf = (...wires: Parameters<typeof lotPage>[0]) => lotPage(wires).items;
const [lot] = rowsOf(wireReadyLot());
const tester = rowsOf(wireReadyLot({ slug: "lot-kt", lot_code: "LOT-KT", available_qty: 500, destination_warehouse: FG_WAREHOUSE, ...wireItemFields({ sku: "FG01", name: "KT SAKURA", type: "FG", unit: "Pcs" }) }))[0]!;
const problem = (row: typeof tester, qty: string) =>
  handOverFormSchema([row]).safeParse({ lines: [{ lot_slug: row.slug, qty }] }).error?.issues.map(({ path, message }) => [path.join("."), message]) ?? [];

describe("handOverFormSchema (BR15, BR17)", () => {
  it.each([["982"], ["1"], ["400,5"], ["0,01"]])("takes %s of 982", (qty) => expect(problem(lot!, qty)).toEqual([]));
  it.each([
    ["983", "Paling banyak 982 Pcs."], ["982,01", "Paling banyak 982 Pcs."], ["0", "Isi lebih dari 0."], [" ", "Isi lebih dari 0."],
    ["1.2", "Isi dengan angka, misalnya 1.200"], ["-5", "Isi dengan angka, misalnya 1.200"], ["1,234", "Isi dengan angka, misalnya 1.200"],
  ])("refuses %s at the line", (qty, message) => expect(problem(lot!, qty)).toEqual([["lines.0.qty", message]]));

  it("AC17 needs a whole number for an FG warehouse", () => {
    expect(problem(tester, "10,5")).toEqual([["lines.0.qty", "Jumlah harus bilangan bulat"]]);
    expect(problem(tester, "500")).toEqual([]);
  });

  it("AC14 names the limit that is left after 400", () => {
    expect(problem({ ...lot!, available_qty: 582 }, "583")).toEqual([["lines.0.qty", "Paling banyak 582 Pcs."]]);
  });

  it("refuses a lot that has nothing left, or that is on HOLD by now", () => {
    expect(problem({ ...lot!, available_qty: 0 }, "1")).toEqual([["lines.0.qty", "Tidak ada sisa lot LOT-0012. Keluarkan lot ini."]]);
    expect(problem({ ...lot!, status: "WAITING" }, "1")).toEqual([["lines.0.qty", "Tidak ada sisa lot LOT-0012. Keluarkan lot ini."]]);
  });
});

it("AC16 each quantity starts with Dapat diserahkan, and the request has the version of the shown lot", () => {
  const rows = [{ ...lot!, available_qty: 1250.5 }, tester];
  const lines = startLines(rows);
  expect(lines.map(({ qty }) => qty)).toEqual(["1.250,5", "500"]);
  expect(toHandOverItems({ lines }, rows)).toEqual([
    { lot_slug: "lot-0012", expected_lot_version: 4, qty: 1250.5 }, { lot_slug: "lot-kt", expected_lot_version: 4, qty: 500 },
  ]);
});

it("a fresh read moves an untouched quantity, and a typed one stays", () => {
  const before = [lot!, tester];
  const now = [{ ...lot!, available_qty: 582 }, { ...tester, available_qty: 400 }];
  expect(followLots([{ lot_slug: "lot-0012", qty: "982" }, { lot_slug: "lot-kt", qty: "450" }], before, now))
    .toEqual([{ lot_slug: "lot-0012", qty: "582" }, { lot_slug: "lot-kt", qty: "450" }]);
});

describe("checkSelection (AC13, AC15)", () => {
  const [held] = rowsOf(wireHoldLot());
  it("leaves out a lot that waits for its release and says so", () => {
    expect(checkSelection([lot!, held!])).toEqual({ lots: [lot], message: "1 lot yang menunggu keputusan rilis tidak ikut." });
    expect(checkSelection([held!])).toEqual({ lots: [], message: "1 lot yang menunggu keputusan rilis tidak ikut." });
    expect(checkSelection([lot!])).toEqual({ lots: [lot], message: null });
  });
  it("refuses lots of two warehouses, a lot without one, and more than 50 lots", () => {
    expect(checkSelection([lot!, tester])).toEqual({ lots: [], message: "Pilih lot dengan gudang tujuan yang sama." });
    expect(checkSelection([{ ...lot!, destination_warehouse: null }])).toEqual({ lots: [], message: "LOT-0012 tidak punya gudang tujuan." });
    expect(checkSelection(Array.from({ length: 51 }, (_, index) => ({ ...lot!, slug: `lot-${index}` })))).toEqual({ lots: [], message: "Pilih paling banyak 50 lot." });
  });
});
