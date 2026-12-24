import test from 'node:test';
import assert from 'node:assert/strict';
import { validNameFile, checkedNameBatch, checkNameTemplate, MAX_NAME_FILE } from './productNameUpdate.js';

const row = {product_id:15, product_code:'P-15', current_name:'ဖိနပ်ဟောင်း', new_name:'ဖိနပ်အသစ်'};
const batch = {id:'id',status:'REVIEW',source_row_count:129,changed_count:1,review_version:'a'.repeat(64),rows:[row]};

test('accept only nonempty Excel and CSV files within size limit', () => {
  assert.equal(validNameFile({name:'catalog.XLSX',size:MAX_NAME_FILE}),true);
  assert.equal(validNameFile({name:'names.csv',size:1}),true);
  for (const f of [null,{name:'old.xls',size:2},{name:'empty.csv',size:0},{name:'large.xlsx',size:MAX_NAME_FILE+1}]) assert.equal(validNameFile(f),false);
});

test('accept review, resolved batches, and compact history', () => {
  assert.deepEqual(checkedNameBatch(batch),batch);
  assert.equal(checkedNameBatch({...batch,status:'APPLIED'}).status,'APPLIED');
  assert.equal(checkedNameBatch({...batch,rows:undefined},false).changed_count,1);
});

test('fail closed on partial previews, wrong codes, or duplicate products', () => {
  for (const b of [{...batch,changed_count:2},{...batch,rows:[]},{...batch,rows:[{...row,product_code:'P-1'}]},{...batch,rows:[row,row],changed_count:2},{...batch,rows:[{...row,new_name:row.current_name}]},{...batch,review_version:'bad'}]) assert.throws(()=>checkedNameBatch(b));
});

test('validate CSV and XLSX response type and signature before download', async () => {
  const csv = new Blob(['\ufeffproduct_code,brand,category,current_name,new_name,verification\nP-15,India,Footwear,Old,,abc'], {type:'text/csv;charset=utf-8'});
  assert.equal(await checkNameTemplate(csv,'csv'),csv);
  const xlsx = new Blob([new Uint8Array([80,75,3,4,1,2])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  assert.equal(await checkNameTemplate(xlsx,'xlsx'),xlsx);
  await assert.rejects(checkNameTemplate(new Blob(['<html>error</html>'],{type:'text/html'}),'xlsx'));
  await assert.rejects(checkNameTemplate(new Blob(['not a zip'],{type:xlsx.type}),'xlsx'));
  await assert.rejects(checkNameTemplate(new Blob(['wrong csv'],{type:'text/csv'}),'csv'));
});
