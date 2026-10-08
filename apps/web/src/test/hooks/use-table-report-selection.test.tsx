// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useTableReportSelection } from "@/hooks/use-table-report-selection";
describe("report selection hook", () => {
 it("retains cross-page IDs and resets before context consumers render", () => {
  const initial={actor:"a",dataset:"unit",query:{page:1,search:"gram"}};
  const {result,rerender}=renderHook((context)=>useTableReportSelection(context),{initialProps:initial});
  act(()=>result.current.onRowSelectionChange({"7":true,"8":false}));
  rerender({...initial,query:{page:2,search:"gram"}});
  act(()=>result.current.onRowSelectionChange(prev=>({...prev,"9":true})));
  expect(result.current.selectedIds).toEqual(["7","9"]);
  expect(result.current.selectedCount).toBe(2);
  rerender({...initial,actor:"b"});
  expect(result.current.selectedCount).toBe(0);
  expect(result.current.rowSelection).toEqual({});
 });
});
