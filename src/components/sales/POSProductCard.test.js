import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

let server;
let Card;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] }, appType: "custom" });
  Card = (await server.ssrLoadModule("/src/components/sales/POSProductCard.jsx")).default;
});
after(async () => { await server?.close(); });

const variant = {
  id: 21, product: 5, product_name: "ကြိုးခေါင်း ကွင်းထိုး",
  sku: "IND-FOO-INDIAFOO-176DD949FEC24CE0-002", stock: 64,
  attributes_details: [{ attribute_name: "Shoe", value: "40" }],
};
const props = { variant, price: "$14,000.00", photo: "data:image/jpeg;base64,/9j/AA==",
  showPhoto: true, busy: false, onSelect: () => {}, t: value => value };
const render = overrides => renderToStaticMarkup(createElement(Card, { ...props, ...overrides }));

test("photo, full Burmese name, SKU, formatted price, stock and variant are separate visible fields", () => {
  const html = render();
  assert.match(html, /class="pos-card-image"/);
  assert.match(html, /ကြိုးခေါင်း ကွင်းထိုး/);
  assert.match(html, /IND-FOO-INDIAFOO-176DD949FEC24CE0-002/);
  assert.match(html, /\$14,000\.00/);
  assert.match(html, /pos-card-stock-good/);
  assert.match(html, /<strong>64<\/strong>/);
  assert.match(html, /Shoe: 40/);
});
test("missing photos use a consistent placeholder; hidden photos remove the image frame", () => {
  assert.match(render({photo:null}), /pos-card-media-empty/);
  assert.doesNotMatch(render({showPhoto:false}), /pos-card-media|pos-card-image/);
});
test("low and out-of-stock states use the original threshold and disabled behavior", () => {
  const low=render({variant:{...variant,stock:5}});
  assert.match(low,/pos-card-stock-low/);
  assert.doesNotMatch(low,/<button[^>]*\sdisabled/);
  const out=render({variant:{...variant,stock:0}});
  assert.match(out, /pos-card-stock-out/);
  assert.match(out, /<button[^>]*\sdisabled/);
  assert.match(render({busy:true}), /<button[^>]*\sdisabled/);
});
test("one click forwards the original variant only when selectable", () => {
  const calls=[];
  const onSelect = value => calls.push(value);
  Card({...props,onSelect}).props.onClick();
  Card({...props,onSelect,busy:true}).props.onClick();
  Card({...props,onSelect,variant:{...variant,stock:0}}).props.onClick();
  assert.deepEqual(calls,[variant]);
});
test("legacy attributes and Burmese stock labels remain readable", () => {
  const html=render({variant:{...variant,attributes_details:[],attributes:{size:42,color:"Blue"}},t: v=>v==="in stock"?"လက်ကျန်ရှိ":v});
  assert.match(html,/Size 42/);
  assert.match(html,/Blue/);
  assert.match(html,/လက်ကျန်ရှိ/);
});


test("product code is separate and uses parent ID, not SKU ID", () => {
  const html = render();
  assert.match(html, /class="pos-card-pcode">P-5<\/span>/);
  assert.doesNotMatch(html, /class="pos-card-pcode">P-21<\/span>/);
  assert.doesNotMatch(render({variant:{...variant,product:null}}), /class="pos-card-pcode"/);
});
