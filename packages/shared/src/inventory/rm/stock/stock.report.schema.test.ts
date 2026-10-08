import { expect, test } from "bun:test";
import { RequestRMStockReportSchema, ResponseRMStockReportSchema, RequestRMStockSummaryReportSchema, ResponseRMStockSummaryReportSchema } from "./stock.schema.ts";
test("RMStock strict membership", () => {
 const schema=RequestRMStockReportSchema; const query={};
 expect(schema.safeParse({scope:"ALL",query}).success).toBe(true);
 for(const body of [{scope:"SELECTED",query,selected_ids:[]},{scope:"SELECTED",query,selected_ids:[" "]},{scope:"SELECTED",query,selected_ids:["a", " a "]},{scope:"ALL",query:{...query,page:1}},{scope:"ALL",query:{...query,take:1}},{scope:"ALL",query,columns:["secret"]}]) expect(schema.safeParse(body).success).toBe(false);
});
test("RMStock public response",()=>{expect(ResponseRMStockReportSchema.safeParse({title:"Report",columns:[{key:"secret",label:"Secret"}],rows:[{secret:1}],total:1}).success).toBe(false);});
test("RMStockSummary strict membership", () => {
 const schema=RequestRMStockSummaryReportSchema; const query={};
 expect(schema.safeParse({scope:"ALL",query}).success).toBe(true);
 for(const body of [{scope:"SELECTED",query,selected_ids:[]},{scope:"SELECTED",query,selected_ids:[" "]},{scope:"SELECTED",query,selected_ids:["a", " a "]},{scope:"ALL",query:{...query,page:1}},{scope:"ALL",query:{...query,take:1}},{scope:"ALL",query,columns:["secret"]}]) expect(schema.safeParse(body).success).toBe(false);
});
test("RMStockSummary public response",()=>{expect(ResponseRMStockSummaryReportSchema.safeParse({title:"Report",columns:[{key:"secret",label:"Secret"}],rows:[{secret:1}],total:1}).success).toBe(false);});

test("RM stock dynamic columns and response boundaries", () => {
 const table = {title:"Stock",columns:[{key:"loc-WH",label:"Warehouse"}],rows:[{"loc-WH":-1.5}],total:1,locations:[{location_code:"WH",location_name:"Warehouse"}]};
 expect(ResponseRMStockReportSchema.safeParse(table).success).toBe(true);
 expect(RequestRMStockReportSchema.safeParse({scope:"ALL",columns:["name","loc-WH","total"],query:{location_slug:"wh",period_month:"2026-10",sortBy:"barcode",sortOrder:"asc",search:"x"}}).success).toBe(true);
 for(const invalid of [{...table,locations:[]},{...table,total:0},{...table,rows:[{"loc-WH":Infinity}]},{...table,rows:[{"loc-WH":1,secret:1}]},{...table,rows:[{}]},{...table,locations:[...table.locations,...table.locations]},{...table,extra:true}]) expect(ResponseRMStockReportSchema.safeParse(invalid).success).toBe(false);
 for(const period_month of ["2026-13","2026-00","bad"]) expect(RequestRMStockReportSchema.safeParse({scope:"ALL",query:{period_month}}).success).toBe(false);
 const summary={title:"Summary",columns:[{key:"month-0",label:"Month"}],rows:[{"month-0":1}],total:1,periods:["2026-10"]};
 expect(ResponseRMStockSummaryReportSchema.safeParse(summary).success).toBe(true);
 for(const invalid of [{...summary,periods:[]},{...summary,periods:["2026-10","2026-10"]},{...summary,columns:[{key:"month-7",label:"Month"}],rows:[{"month-7":1}]}]) expect(ResponseRMStockSummaryReportSchema.safeParse(invalid).success).toBe(false);
 expect(RequestRMStockSummaryReportSchema.safeParse({scope:"ALL",query:{period_month:"2026-10",period_month_to:"2026-09"}}).success).toBe(false);
 const ids=Array.from({length:50_000},(_,i)=>`slug-${i}`);
 expect(RequestRMStockReportSchema.safeParse({scope:"SELECTED",selected_ids:ids}).success).toBe(true);
 expect(RequestRMStockReportSchema.safeParse({scope:"SELECTED",selected_ids:[...ids,"overflow"]}).success).toBe(false);
});
