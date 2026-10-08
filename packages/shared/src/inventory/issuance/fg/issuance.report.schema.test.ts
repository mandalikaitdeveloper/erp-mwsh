import { expect, test } from "bun:test";
import { RequestFGIssuanceReportSchema, ResponseFGIssuanceReportSchema, RequestFGIssuanceRekapReportSchema, ResponseFGIssuanceRekapReportSchema } from "./issuance.schema.ts";
test("FGIssuance strict membership", () => {
 const schema=RequestFGIssuanceReportSchema; const query={};
 expect(schema.safeParse({scope:"ALL",query}).success).toBe(true);
 for(const body of [{scope:"SELECTED",query,selected_ids:[]},{scope:"SELECTED",query,selected_ids:[" "]},{scope:"SELECTED",query,selected_ids:["a", " a "]},{scope:"ALL",query:{...query,page:1}},{scope:"ALL",query:{...query,take:1}},{scope:"ALL",query,columns:["secret"]}]) expect(schema.safeParse(body).success).toBe(false);
});
test("FGIssuance public response",()=>{expect(ResponseFGIssuanceReportSchema.safeParse({title:"Report",columns:[{key:"secret",label:"Secret"}],rows:[{secret:1}],total:1}).success).toBe(false);});
test("FGIssuanceRekap strict membership", () => {
 const schema=RequestFGIssuanceRekapReportSchema; const query={ year: 2026, month: 10 };
 expect(schema.safeParse({scope:"ALL",query}).success).toBe(true);
 for(const body of [{scope:"SELECTED",query,selected_ids:[]},{scope:"SELECTED",query,selected_ids:[" "]},{scope:"SELECTED",query,selected_ids:["a", " a "]},{scope:"ALL",query:{...query,page:1}},{scope:"ALL",query:{...query,take:1}},{scope:"ALL",query,columns:["secret"]}]) expect(schema.safeParse(body).success).toBe(false);
});
test("FGIssuanceRekap public response",()=>{expect(ResponseFGIssuanceRekapReportSchema.safeParse({title:"Report",columns:[{key:"secret",label:"Secret"}],rows:[{secret:1}],total:1}).success).toBe(false);});

test("FG issuance strict period and metadata boundaries", () => {
 const query={start_year:2026,start_month:1,end_year:2026,end_month:12,fg_slug:"product",channel_code:"WH",search:"x",sortBy:"fg_code",sortOrder:"asc"};
 expect(RequestFGIssuanceReportSchema.safeParse({scope:"ALL",query,columns:["period_2026_1","channel_WH","total_qty"]}).success).toBe(true);
 for(const invalid of [{...query,start_year:"2026"},{...query,start_month:"1"},{...query,start_month:13},{...query,start_year:2019},{...query,start_year:2100},{...query,end_year:2025},{...query,end_month:0},{...query,start_month:1.5},{...query,sortBy:"secret"}]) expect(RequestFGIssuanceReportSchema.safeParse({scope:"ALL",query:invalid}).success).toBe(false);
 for(const invalid of [{year:"2026",month:1},{year:2026,month:"1"},{year:2026,month:13},{year:2019,month:1}]) expect(RequestFGIssuanceRekapReportSchema.safeParse({scope:"ALL",query:invalid}).success).toBe(false);
 const table={title:"Issuance",columns:[{key:"period_2026_1",label:"January"},{key:"channel_WH",label:"Warehouse"}],rows:[{period_2026_1:1,channel_WH:1}],total:1,periods:[{year:2026,month:1}],channels:[{code:"WH",name:"Warehouse"}]};
 expect(ResponseFGIssuanceReportSchema.safeParse(table).success).toBe(true);
 for(const invalid of [{...table,periods:[]},{...table,channels:[]},{...table,periods:[...table.periods,...table.periods]},{...table,channels:[...table.channels,...table.channels]},{...table,rows:[{period_2026_1:Infinity,channel_WH:1}]},{...table,total:2}]) expect(ResponseFGIssuanceReportSchema.safeParse(invalid).success).toBe(false);
 const rekap={title:"Rekap",columns:[{key:"channel_WH",label:"Warehouse"}],rows:[{channel_WH:1}],total:1,year:2026,month:1,channels:table.channels};
 expect(ResponseFGIssuanceRekapReportSchema.safeParse(rekap).success).toBe(true);
 expect(ResponseFGIssuanceRekapReportSchema.safeParse({...rekap,channels:[]}).success).toBe(false);
 const rows=Array.from({length:50_000},()=>({period_2026_1:1,channel_WH:1}));
 expect(ResponseFGIssuanceReportSchema.safeParse({...table,rows,total:rows.length}).success).toBe(true);
 expect(ResponseFGIssuanceReportSchema.safeParse({...table,rows:[...rows,rows[0]],total:50_001}).success).toBe(false);
});

test("FG dynamic period keys retain numeric bounds",()=>{
 for(const key of ["period_1_1","period_2019_1","period_2100_1","period_2026_0","period_2026_13","period_2026_01"])
 expect(RequestFGIssuanceReportSchema.safeParse({scope:"ALL",columns:[key]}).success).toBe(false);
});

test("FG rekap requires its explicit period for both scopes",()=>{
 expect(RequestFGIssuanceRekapReportSchema.safeParse({scope:"ALL"}).success).toBe(false);
 expect(RequestFGIssuanceRekapReportSchema.safeParse({scope:"SELECTED",selected_ids:["product"]}).success).toBe(false);
 expect(RequestFGIssuanceRekapReportSchema.safeParse({scope:"SELECTED",selected_ids:["product"],query:{year:2026,month:10}}).success).toBe(true);
});
