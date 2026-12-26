import assert from "node:assert/strict";
import test from "node:test";
import { extractGuidedDescription } from "../../shared/pricing/guidedDescription";
import { guidedQuoteSchema, buildGuidedEstimate } from "../../shared/pricing/guidedQuote";
import { emptyEstimateTv } from "../../shared/pricing/photoEstimate";

test("single full description extracts explicit size, wall, mount, location, wire, removal and ZIP",()=>{
 const e=extractGuidedDescription("My 65-inch TV on a standard drywall wall, I have a mount, add a new outlet within 2 feet, no removal, ZIP 30301");
 assert.equal(e.count,1);assert.equal(e.zipCode,"30301");
 assert.deepEqual(e.tvs,[{size:"56-85",exactInches:65,location:"standard",wall:"drywall",mount:"customer",wires:"outlet-near",removal:"no"}]);
 const input={zipCode:e.zipCode,tvs:e.tvs.map(tv=>({...emptyEstimateTv(),...tv}))};
 assert.equal(guidedQuoteSchema.safeParse(input).success,true);
 assert.equal(buildGuidedEstimate(input).pricedSubtotal,200);
});
test("distinct multi-TV clauses keep 65 and 55 inch facts separate without copying wall or mount",()=>{
 const e=extractGuidedDescription("2 TVs: a 65-inch TV above the fireplace on brick with my own mount, and a 55-inch TV on a standard drywall wall, need a full-motion mount and no wire hiding. ZIP 30301");
 assert.equal(e.count,2);
 assert.deepEqual(e.tvs[0],{size:"56-85",exactInches:65,location:"fireplace",wall:"brick",mount:"customer"});
 assert.deepEqual(e.tvs[1],{size:"32-55",exactInches:55,location:"standard",wall:"drywall",mount:"fullMotion",wires:"visible"});
 assert.equal(e.tvs[0]?.wires,undefined);
});
test("homogeneous size is explicit, shared hiding and mount remain ambiguous",()=>{
 const e=extractGuidedDescription("two 65-inch TVs, both on drywall and hide wires");
 assert.equal(e.count,2);
 assert.deepEqual(e.tvs,[{size:"56-85",exactInches:65},{size:"56-85",exactInches:65}]);
});
test("uncertain, contradictory, unassigned and unsupported scope must be reviewed or clarified",()=>{
 assert.equal(extractGuidedDescription("2 TVs maybe 55 or 65 inches, not sure").tvs[0]?.size,undefined);
 assert.equal(extractGuidedDescription("I want my TV mounted and hide wires").tvs[0]?.wires,undefined);
 assert.equal(extractGuidedDescription("2 TVs or 3 TVs").count,null);
 assert.equal(extractGuidedDescription("I want a TV mounted with soundbar and new circuit").extraReview,true);
 assert.equal(extractGuidedDescription("9 TVs to mount").extraReview,true);
 assert.equal(extractGuidedDescription("I have a TV, not sure if drywall").tvs[0]?.wall,undefined);
 assert.equal(extractGuidedDescription("a 65-inch TV, you bring a mount").tvs[0]?.mount,undefined);
});
test("server exact size and tier must agree, and raw description is disallowed in estimate requests",()=>{
 const base={zipCode:"30301",tvs:[{...emptyEstimateTv(),size:"56-85",exactInches:65}]};
 assert.equal(guidedQuoteSchema.safeParse(base).success,true);
 assert.equal(guidedQuoteSchema.safeParse({...base,tvs:[{...base.tvs[0],exactInches:90}]}).success,false);
 assert.equal(guidedQuoteSchema.safeParse({...base,description:"local-only private text"}).success,false);
});
test("cord cover requests never imply PPTV supply; existing customer cover stays review-only",()=>{
 const requested=extractGuidedDescription("My 55-inch TV, I need a cord cover");
 assert.equal(requested.tvs[0]?.wires,undefined);
 assert.equal(requested.extraReview,true);
 assert.ok(requested.warnings.some(w=>w.includes("does not provide")));
 const supplied=extractGuidedDescription("My 55-inch TV, I already have a cord cover");
 assert.equal(supplied.tvs[0]?.wires,"cover");
 assert.equal(supplied.extraReview,true);
 const denied=extractGuidedDescription("My 55-inch TV, I don't have a cord cover");
 assert.equal(denied.tvs[0]?.wires,undefined);
 assert.equal(denied.extraReview,true);
});
