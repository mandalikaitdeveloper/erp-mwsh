import { expect, test } from "bun:test";
import { RequestIssuanceChannelReportSchema, ResponseIssuanceChannelReportSchema } from "./channel.schema.ts";
test("IssuanceChannel strict membership", () => {
 const schema=RequestIssuanceChannelReportSchema; const query={};
 expect(schema.safeParse({scope:"ALL",query}).success).toBe(true);
 for(const body of [{scope:"SELECTED",query,selected_ids:[]},{scope:"SELECTED",query,selected_ids:[0]},{scope:"SELECTED",query,selected_ids:[1, 1]},{scope:"ALL",query:{...query,page:1}},{scope:"ALL",query:{...query,take:1}},{scope:"ALL",query,columns:["secret"]}]) expect(schema.safeParse(body).success).toBe(false);
});
test("IssuanceChannel public response",()=>{expect(ResponseIssuanceChannelReportSchema.safeParse({title:"Report",columns:[{key:"secret",label:"Secret"}],rows:[{secret:1}],total:1}).success).toBe(false);});

test("channel numeric IDs and strict boolean JSON",()=>{
 expect(RequestIssuanceChannelReportSchema.safeParse({scope:"SELECTED",selected_ids:[1],query:{is_active:false},columns:["code","name","is_active"]}).success).toBe(true);
 for(const id of ["1",0,-1,1.5]) expect(RequestIssuanceChannelReportSchema.safeParse({scope:"SELECTED",selected_ids:[id]}).success).toBe(false);
 for(const is_active of ["true","false",0,1]) expect(RequestIssuanceChannelReportSchema.safeParse({scope:"ALL",query:{is_active}}).success).toBe(false);
 const table={title:"Channel",columns:[{key:"name",label:"Name"}],rows:[{name:"A"}],total:1};
 expect(ResponseIssuanceChannelReportSchema.safeParse(table).success).toBe(true);
 for(const invalid of [{...table,total:2},{...table,rows:[{name:{nested:true}}]},{...table,rows:[{name:"A",id:1}]}]) expect(ResponseIssuanceChannelReportSchema.safeParse(invalid).success).toBe(false);
});
