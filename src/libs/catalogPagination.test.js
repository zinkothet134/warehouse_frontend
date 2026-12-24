import test from "node:test";
import assert from "node:assert/strict";
import { fetchAllRows, exactScannedVariant } from "./catalogPagination.js";

const createRows = n => Array.from({ length:n }, (_, i) => ({id:i+1,sku:`SKU-${i+1}`}));
function mockApi(rows, cap = 100) {
  const calls = [];
  return {
    calls,
    async get(endpoint, opts) {
      calls.push({endpoint, ...opts});
      const start = (opts.params.page - 1)*cap, end = start+cap;
      return {data:{count:rows.length,results:rows.slice(start,end),next:end<rows.length?"https://other.invalid/untrusted?page=999":null}};
    },
  };
}

test("all 129 SKUs are returned, including the last 29", async () => {
  const list=createRows(129), api=mockApi(list);
  assert.deepEqual(await fetchAllRows(api,"products/variants/"), list);
  assert.deepEqual(api.calls.map(c=>c.params.page),[1,2]);
  assert.ok(api.calls.every(c=>c.endpoint==="products/variants/"&&c.params.page_size===100));
});
test("more than two pages, same search and tenant API path", async () => {
  const list=createRows(341), api=mockApi(list);
  const rows=await fetchAllRows(api,"products/catalog/",{params:{search:"ဖိနပ်",ordering:"-id"}});
  assert.deepEqual(rows,list);
  assert.equal(api.calls.length,4);
  assert.ok(api.calls.every(c=>c.params.search==="ဖိနပ်"&&c.params.ordering==="-id"));
});
test("different server page cap (suppliers) and no result catalog",async()=>{
  const api=mockApi(createRows(129),50);
  assert.equal((await fetchAllRows(api,"purchasing/suppliers/")).length,129);
  assert.equal(api.calls.length,3);
  assert.deepEqual(await fetchAllRows(mockApi([]),"products/variants/"),[]);
});
test("known unpaginated location lists only; truncated legacy arrays rejected",async()=>{
  const api={get:async()=>({data:createRows(2)})};
  assert.equal((await fetchAllRows(api,"inventory/locations/",{allowArray:true})).length,2);
  await assert.rejects(fetchAllRows(api,"viber/products/"),/pagination/);
});
test("eligible exchange stock keyed by stock_id, not product ID",async()=>{
  const list=createRows(129).map(r=>({stock_id:r.id,sku:"same SKU"}));
  assert.deepEqual(await fetchAllRows(mockApi(list),"sales/orders/1/returns/1/exchange-options/",{key:"stock_id"}),list);
});
test("missing next page or failed page never yields a partial list",async()=>{
  const api={get:async()=>({data:{count:129,results:createRows(100),next:null}})};
  await assert.rejects(fetchAllRows(api,"products/variants/"),/Incomplete/);
  const laterError=mockApi(createRows(129)), old=laterError.get;
  laterError.get=async function(p,o){if(o.params.page===2)throw Error("offline");return old.call(this,p,o)};
  await assert.rejects(fetchAllRows(laterError,"products/variants/"),/offline/);
});
test("duplicate, malformed, drifting count and nonprogressing responses rejected",async()=>{
  const rows=createRows(100);
  const api={get:async(_p,o)=>({data:{count:129,results:o.params.page===1?rows:rows.slice(0,29),next:o.params.page===1?"next":null}})};
  await assert.rejects(fetchAllRows(api,"products/variants/"),/Duplicate/);
  for(const data of [{count:1,results:[{id:"1"}],next:null},{count:1,results:[],next:"next"},{count:1,results:[],next:undefined},{count:0,results:[],next:"next"}]){
    await assert.rejects(fetchAllRows({get:async()=>({data})},"products/variants/"));
  }
  const changed={get:async(_p,o)=>({data:o.params.page===1?{count:129,results:rows,next:"next"}:{count:130,results:createRows(30).map(r=>({...r,id:r.id+100})),next:null}})};
  await assert.rejects(fetchAllRows(changed,"products/variants/"),/changed/);
});
test("cancelled loads cannot continue or report obsolete matches",async()=>{
  const controller=new AbortController(), calls=[];
  await assert.rejects(fetchAllRows({get:async(_p,o)=>{calls.push(o);controller.abort();return {data:{count:129,results:createRows(100),next:"next"}}}},"products/variants/",{signal:controller.signal}),{name:"AbortError"});
  assert.equal(calls.length,1);
});
test("scanner finds exact SKU on the final page rather than a partial first match",async()=>{
  const rows=createRows(129);
  const result=await fetchAllRows(mockApi(rows),"products/variants/",{params:{search:"SKU-129"}});
  assert.equal(exactScannedVariant(result," sku-129 ").id,129);
  assert.equal(exactScannedVariant(result,"SKU-999"),null);
});
test("scanner supports exact barcode but rejects ambiguous or fuzzy scans",()=>{
  const a={id:1,sku:"AA-1",barcode:"123"}, b={id:2,sku:"AA-2",barcode:"123"}, c={id:3,sku:"123",barcode:"456"};
  assert.equal(exactScannedVariant([a,b],"123"),null);
  assert.equal(exactScannedVariant([a,b,c],"123"),c);
  assert.equal(exactScannedVariant([c],"456"),c);
  assert.equal(exactScannedVariant([a,b],"AA-"),null);
});
