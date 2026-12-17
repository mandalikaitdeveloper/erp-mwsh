import { describe, expect, it } from "vitest";
import { parsePenyerahanSearch } from "@/features/qc/penyerahan/penyerahan-search";
import { penyerahanQueries } from "@/features/qc/penyerahan/penyerahan.queries";

describe("parsePenyerahanSearch", () => {
  it("opens Siap Diserahkan on page 1 by default", () => {
    expect(parsePenyerahanSearch({})).toEqual({ tab: "ready", page: 1, take: 25 });
    expect(parsePenyerahanSearch({ tab: "lain" }).tab).toBe("ready");
  });

  it("keeps the status of its own tab only", () => {
    expect(parsePenyerahanSearch({ tab: "ready", status: "WAITING", page: "2" })).toEqual({ tab: "ready", status: "WAITING", page: 2, take: 25 });
    expect(parsePenyerahanSearch({ tab: "history", status: "WAITING", search: "QCH" })).toEqual({ tab: "history", search: "QCH", page: 1, take: 25 });
    expect(parsePenyerahanSearch({ tab: "history", status: "REVERSED" })).toMatchObject({ status: "REVERSED" });
    // The waiting documents are always the sent ones.
    expect(parsePenyerahanSearch({ tab: "waiting", status: "REVERSED", search: "QCH" })).toEqual({ tab: "waiting", status: "SENT", search: "QCH", page: 1, take: 25 });
    // A REJECT lot never joins the list (BR13).
    expect(parsePenyerahanSearch({ status: "REJECT" })).not.toHaveProperty("status");
  });
});

it("both lists and the detail are stale at once, because other users change them", () => {
  expect([penyerahanQueries.lots({}), penyerahanQueries.list({}), penyerahanQueries.detail("qch-1")].map((options) => options.staleTime)).toEqual([0, 0, 0]);
});
