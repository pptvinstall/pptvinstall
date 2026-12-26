import assert from "node:assert/strict";
import test from "node:test";
import { buildGuidedEstimate, guidedBookingForm, guidedQuoteSchema, recognizeGuidedIntent } from "../../shared/pricing/guidedQuote";
import { emptyEstimateTv } from "../../shared/pricing/photoEstimate";
import { calculateQuote } from "../../client/src/lib/quote-calculator";
import { assertCustomerSafe } from "../../shared/pricing/customerView";

const standard={size:"56-85",location:"standard",wall:"drywall",mount:"customer",wires:"outlet-near",removal:"no"} as const;
const input={zipCode:"30301",tvs:[standard]};
test("guided typed intent only routes the menu, not pricing or job status",()=>{
  assert.equal(recognizeGuidedIntent("I want a TV mounted"),"new");
  assert.equal(recognizeGuidedIntent("invoice or receipt"),"receipt");
  assert.equal(recognizeGuidedIntent("when is my appointment"),"status");
  assert.equal(recognizeGuidedIntent("how can I pay"),"payment");
  assert.equal(recognizeGuidedIntent("please help with unknown thing"),"unknown");
});
test("server customer projection uses same catalog and no economics fields",()=>{
  const quote=buildGuidedEstimate(input);
  assert.equal(quote.pricedSubtotal,200);
  assert.equal(quote.canReviewBooking,true);
  assertCustomerSafe(quote);
  const form=guidedBookingForm(input);
  assert.ok(form);
  assert.equal(calculateQuote(form).total,quote.pricedSubtotal);
  assert.equal(form.tvs[0]?.wireConcealment,true);
  assert.equal(form.tvs[0]?.outletDistance,"near");
});
test("unknown, oversize and fireplace wiring require owner review, cannot become default booking",()=>{
  for(const tv of [emptyEstimateTv(),{...standard,wall:"unknown" as const},{...standard,size:"99+" as const},{...standard,location:"fireplace" as const}]) {
    const data={zipCode:input.zipCode,tvs:[tv]};
    assert.equal(buildGuidedEstimate(data).canReviewBooking,false);
    assert.equal(guidedBookingForm(data),null);
  }
});
test("strict scope rejects client totals, arbitrary fields, wrong ZIP and unbounded scope",()=>{
  assert.equal(guidedQuoteSchema.safeParse(input).success,true);
  for(const value of [{...input,total:1},{...input,ownerCost:0},{...input,zipCode:"abc"},{...input,tvs:Array(9).fill(standard)},{...input,tvs:[{...standard,price:1}]}])assert.equal(guidedQuoteSchema.safeParse(value).success,false);
});
