import assert from "node:assert/strict";
import test from "node:test";
import { standardMountOnly, quickStandardTv, nextGuidedMissing, copySameTvSetup } from "../../shared/pricing/guidedQuickFlow";
import { emptyEstimateTv } from "../../shared/pricing/photoEstimate";
import { buildGuidedEstimate, guidedBookingForm } from "../../shared/pricing/guidedQuote";

test("explicit standard bundle leaves size unresolved, and stays at catalog price",()=>{
  const tv={...emptyEstimateTv(),...standardMountOnly};
  assert.equal(tv.size,"unknown");
  assert.equal(nextGuidedMissing([1,2,3,4,5],1),0);
  const input={zipCode:"30301",tvs:[{...tv,size:"56-85" as const}]};
  assert.equal(buildGuidedEstimate(input).pricedSubtotal,100);
  assert.equal(buildGuidedEstimate(input).canReviewBooking,true);
  assert.ok(guidedBookingForm(input));
});
test("explicit identical TV shortcut only copies fully-known and non-conflicting scope",()=>{
  const a={...emptyEstimateTv(),...standardMountOnly,size:"56-85" as const,exactInches:65};
  const b={...emptyEstimateTv(),...standardMountOnly};
  const result=copySameTvSetup([a,b],[0,1,2,3,4,5,7,8,9,10,11]);
  assert.deepEqual(result?.tvs,[a,a]);
  assert.equal(nextGuidedMissing(result!.answered,2),-1);
  assert.equal(copySameTvSetup([a,{...b,mount:"tilting"}],[0,1,2,3,4,5,9]),null);
  assert.equal(copySameTvSetup([{...a,wall:"unknown"},b],[0,1,2,3,4,5]),null);
  assert.equal(copySameTvSetup([a,{...b,size:"56-85",exactInches:75}],[0,1,2,3,4,5,6]),null);
  assert.equal(copySameTvSetup([a,b],[0,1,2,3,4]),null);
});

test("one-tap quick mount selection explicitly captures every scope fact and uses the same catalog price",()=>{
 for(const size of ["32-55","56-85"] as const){
  const tv=quickStandardTv(size);
  assert.deepEqual(tv,{size,location:"standard",wall:"drywall",mount:"customer",wires:"visible",removal:"no"});
  const estimate=buildGuidedEstimate({zipCode:"30301",tvs:[tv]});
  assert.equal(estimate.pricedSubtotal,100);assert.equal(estimate.canReviewBooking,true);
 }
});
