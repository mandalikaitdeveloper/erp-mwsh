import { expect, test } from "bun:test";
import { RequestRMIssuanceReportSchema, ResponseRMIssuanceReportSchema, RequestRMIssuanceRekapReportSchema, ResponseRMIssuanceRekapReportSchema } from "./issuance.schema.ts";
test("RMIssuance strict membership", () => {
 const schema=RequestRMIssuanceReportSchema; const query={};
 expect(schema.safeParse({scope:"ALL",query}).success).toBe(true);
 for(const body of [{scope:"SELECTED",query,selected_ids:[]},{scope:"SELECTED",query,selected_ids:[" "]},{scope:"SELECTED",query,selected_ids:["a", " a "]},{scope:"ALL",query:{...query,page:1}},{scope:"ALL",query:{...query,take:1}},{scope:"ALL",query,columns:["secret"]}]) expect(schema.safeParse(body).success).toBe(false);
});
test("RMIssuance public response",()=>{expect(ResponseRMIssuanceReportSchema.safeParse({title:"Report",columns:[{key:"secret",label:"Secret"}],rows:[{secret:1}],total:1}).success).toBe(false);});
test("RMIssuanceRekap strict membership", () => {
 const schema=RequestRMIssuanceRekapReportSchema; const query={ year: 2026, month: 10 };
 expect(schema.safeParse({scope:"ALL",query}).success).toBe(true);
 for(const body of [{scope:"SELECTED",query,selected_ids:[]},{scope:"SELECTED",query,selected_ids:[" "]},{scope:"SELECTED",query,selected_ids:["a", " a "]},{scope:"ALL",query:{...query,page:1}},{scope:"ALL",query:{...query,take:1}},{scope:"ALL",query,columns:["secret"]}]) expect(schema.safeParse(body).success).toBe(false);
});
test("RMIssuanceRekap public response",()=>{expect(ResponseRMIssuanceRekapReportSchema.safeParse({title:"Report",columns:[{key:"secret",label:"Secret"}],rows:[{secret:1}],total:1}).success).toBe(false);});

test("RM issuance strict period and metadata boundaries", () => {
 const query={start_year:2026,start_month:1,end_year:2026,end_month:12,rm_slug:"product",channel_code:"WH",search:"x",sortBy:"rm_barcode",sortOrder:"asc"};
 expect(RequestRMIssuanceReportSchema.safeParse({scope:"ALL",query,columns:["period_2026_1","channel_WH","total_qty"]}).success).toBe(true);
 for(const invalid of [{...query,start_year:"2026"},{...query,start_month:"1"},{...query,start_month:13},{...query,start_year:2019},{...query,start_year:2100},{...query,end_year:2025},{...query,end_month:0},{...query,start_month:1.5},{...query,sortBy:"secret"}]) expect(RequestRMIssuanceReportSchema.safeParse({scope:"ALL",query:invalid}).success).toBe(false);
 for(const invalid of [{year:"2026",month:1},{year:2026,month:"1"},{year:2026,month:13},{year:2019,month:1}]) expect(RequestRMIssuanceRekapReportSchema.safeParse({scope:"ALL",query:invalid}).success).toBe(false);
 const table={title:"Issuance",columns:[{key:"period_2026_1",label:"January"},{key:"channel_WH",label:"Warehouse"}],rows:[{period_2026_1:1,channel_WH:1}],total:1,periods:[{year:2026,month:1}],channels:[{code:"WH",name:"Warehouse"}]};
 expect(ResponseRMIssuanceReportSchema.safeParse(table).success).toBe(true);
 for(const invalid of [{...table,periods:[]},{...table,channels:[]},{...table,periods:[...table.periods,...table.periods]},{...table,channels:[...table.channels,...table.channels]},{...table,rows:[{period_2026_1:Infinity,channel_WH:1}]},{...table,total:2}]) expect(ResponseRMIssuanceReportSchema.safeParse(invalid).success).toBe(false);
 const rekap={title:"Rekap",columns:[{key:"channel_WH",label:"Warehouse"}],rows:[{channel_WH:1}],total:1,year:2026,month:1,channels:table.channels};
 expect(ResponseRMIssuanceRekapReportSchema.safeParse(rekap).success).toBe(true);
 expect(ResponseRMIssuanceRekapReportSchema.safeParse({...rekap,channels:[]}).success).toBe(false);
 const rows=Array.from({length:50_000},()=>({period_2026_1:1,channel_WH:1}));
 expect(ResponseRMIssuanceReportSchema.safeParse({...table,rows,total:rows.length}).success).toBe(true);
 expect(ResponseRMIssuanceReportSchema.safeParse({...table,rows:[...rows,rows[0]],total:50_001}).success).toBe(false);
});

test("RM dynamic period keys retain numeric bounds",()=>{
 for(const key of ["period_1_1","period_2019_1","period_2100_1","period_2026_0","period_2026_13","period_2026_01"])
 expect(RequestRMIssuanceReportSchema.safeParse({scope:"ALL",columns:[key]}).success).toBe(false);
});

test("RM rekap requires its explicit period for both scopes",()=>{
 expect(RequestRMIssuanceRekapReportSchema.safeParse({scope:"ALL"}).success).toBe(false);
 expect(RequestRMIssuanceRekapReportSchema.safeParse({scope:"SELECTED",selected_ids:["product"]}).success).toBe(false);
 expect(RequestRMIssuanceRekapReportSchema.safeParse({scope:"SELECTED",selected_ids:["product"],query:{year:2026,month:10}}).success).toBe(true);
});
