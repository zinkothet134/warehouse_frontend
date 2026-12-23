import test from "node:test";
import assert from "node:assert/strict";
import {normalizePhotoIds, validatePhotoFile, getThumbnails, getProductPhoto, photoError} from "./productPhotos.js";

test("deduplicates product IDs (not variant IDs) and bounds batch", () => {
  assert.deepEqual(normalizePhotoIds([12, 12, "3", null, "bad", 0]), ["12", "3"]);
  assert.equal(normalizePhotoIds(Array.from({length:200}, (_,i)=>i+1)).length,100);
});
test("only accepted images up to 10 MB", () => {
  assert.equal(validatePhotoFile({size:20,type:"image/jpeg"}),"");
  assert.equal(validatePhotoFile({size:20,type:"image/heic"}),"format");
  assert.equal(validatePhotoFile({size:0,type:"image/jpeg"}),"invalid");
  assert.equal(validatePhotoFile({size:10*1024*1024+1,type:"image/jpeg"}),"size");
});
test("one GET accepts only requested JPEG records", async () => {
  const api={get:async(path,opts)=>{
    assert.equal(path,"products/photos/thumbnails/");
    assert.equal(opts.params.ids,"1,2");
    return {data:{photos:[{product_id:1,jpeg:"/9j/abcd"},{product_id:2,jpeg:"html"},{product_id:3,jpeg:"/9j/abcd"}]}};
  }};
  assert.deepEqual(await getThumbnails(api,[2,1,2]),{"1":"data:image/jpeg;base64,/9j/abcd"});
  assert.deepEqual(await getThumbnails(null,[]),{});
});
test("full photo is authenticated API blob and errors categorized", async () => {
  const blob=new Blob([new Uint8Array([255,216])],{type:"image/jpeg"});
  assert.equal(await getProductPhoto({get:async(path,opts)=>{
    assert.equal(path,"products/catalog/12/photo/"); assert.equal(opts.responseType,"blob"); return {data:blob};
  }},12),blob);
  await assert.rejects(getProductPhoto({get:async()=>({data:new Blob(["error"],{type:"text/html"})})},12));
  assert.equal(photoError({response:{status:403}}),"permission");
  assert.equal(photoError({response:{status:404}}),"missing");
  assert.equal(photoError({response:{status:400}}),"invalid");
});
