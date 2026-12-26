import assert from "node:assert/strict";
import test from "node:test";
import { buildPhotoEstimate, emailEstimateSchema, emptyEstimateTv } from "../../shared/pricing/photoEstimate";
import { createEstimateDeliveryGuard, renderPhotoEstimate } from "../../server/services/photoEstimateMail";

const standard = { size:"56-85", location:"standard", wall:"drywall", mount:"customer", wires:"outlet-near", removal:"no" } as const;
const fireplace = { size:"56-85", location:"fireplace", wall:"unknown", mount:"customer", wires:"visible", removal:"no" } as const;

test("itemizes canonical standard, outlet and fireplace amounts but leaves unknown wall pending", () => {
  const e = buildPhotoEstimate([standard, fireplace], "30301");
  assert.equal(e.pricedSubtotal, 400);
  assert.equal(e.partial, true);
  assert.deepEqual(e.lines.map(l => l.subtotal), [100, 100, 200, null]);
  assert.ok(e.lines.some(l => l.label.includes("drywall starting assumption")));
  const rendered = renderPhotoEstimate(e);
  assert.match(rendered.text, /Priced items only: \$400\.00/);
  assert.match(rendered.text, /To confirm/);
  assert.match(rendered.text, /not an automated interpretation/);
  assert.match(rendered.text, /No appointment or payment/);
  assert.match(rendered.html, /Qty/);
  assert.match(rendered.html, /Unit/);
  assert.match(rendered.html, /Subtotal/);
});

test("unknowns are not silently treated as zero or standard work", () => {
  const e = buildPhotoEstimate([emptyEstimateTv()], "30301");
  assert.equal(e.pricedSubtotal, 0);
  assert.equal(e.partial, true);
  assert.ok(e.lines.every(l => l.subtotal === null));
  assert.match(renderPhotoEstimate(e).text, /Awaiting scope review/);
});

test("existing calculator handles non-drywall, mount, oversize and fireplace wiring", () => {
  const e = buildPhotoEstimate([{ ...standard, wall:"brick", mount:"fullMotion", wires:"visible" }], "30301");
  assert.equal(e.pricedSubtotal, 230);
  const f = buildPhotoEstimate([{ ...fireplace, size:"99+", wall:"brick", wires:"outlet-near", mount:"fixed" }], "30301");
  assert.equal(f.pricedSubtotal, 500);
  assert.ok(f.lines.some(l => l.subtotal === null && /assessment/.test(l.label)));
  assert.equal(f.partial, true);
});

test("explicit consent, bounded scope and a single recipient required", () => {
  const valid = { email:"customer@example.test", consent:true, tvs:[standard] };
  assert.equal(emailEstimateSchema.safeParse(valid).success, true);
  for (const input of [
    { ...valid, consent:false },
    { ...valid, email:"customer@example.test,other@example.test" },
    { ...valid, email:"customer@example.test\r\nBCC: victim@example.test" },
    { ...valid, tvs:Array(9).fill(standard) },
    { ...valid, tvs:[{...standard, price:1}] },
    { ...valid, tvs:[{...standard, wall:"unsupported"}] },
  ]) assert.equal(emailEstimateSchema.safeParse(input).success, false);
});

test("exact concurrent duplicates send once; recipient cap and expiry prevent repeated mail", async () => {
  const once = createEstimateDeliveryGuard();
  let count=0;
  const deliver=async()=>{count++;return {success:true,customerEstimate:"sent" as const};};
  const payload={email:"client@example.test",tvs:[standard]};
  const [a,b]=await Promise.all([once(payload,payload.email,deliver,1000),once(payload,payload.email,deliver,1000)]);
  assert.equal(a.customerEstimate,"sent"); assert.deepEqual(a,b); assert.equal(count,1);
  await once({...payload,tvs:[fireplace]},payload.email,deliver,1001);
  assert.equal((await once({...payload,tvs:[]},payload.email,deliver,1002)).success,false);
  assert.equal(count,2);
  assert.equal((await once(payload,payload.email,deliver,3601002)).success,true); assert.equal(count,3);
});

test("global hourly estimate delivery budget stops distributed recipient abuse", async()=>{
  const once=createEstimateDeliveryGuard();
  let sends=0;
  for(let i=0;i<30;i++) {
    const email="test"+i+"@example.invalid";
    assert.equal((await once({email},email,async()=>{sends++;return {success:true};},1000)).success,true);
  }
  assert.equal((await once({email:"next@example.invalid"},"next@example.invalid",async()=>{sends++;return {success:true};},1001)).success,false);
  assert.equal(sends,30);
});
