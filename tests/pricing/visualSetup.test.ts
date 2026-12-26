import {test} from "node:test";
import assert from "node:assert/strict";
import {emptyEstimateTv} from "../../shared/pricing/photoEstimate";
import {buildGuidedEstimate} from "../../shared/pricing/guidedQuote";
import {visualNextAction,visualNextChoice} from "../../shared/pricing/visualSetup";

test("visual setup explicitly captures all choices, edits stay editable; no guessed details",()=>{
 let state={tv:emptyEstimateTv(),answered:[] as number[],cursor:0};
 assert.equal(visualNextChoice(state.tv,state.answered,0,"invented size"),null);
 const choices=["56-85","standard","drywall","fullMotion","outlet-near","no"];
 choices.forEach((v,i)=>{state=visualNextChoice(state.tv,state.answered,i,v)!;assert.equal(state.cursor,i+1);});
 const result=buildGuidedEstimate({tvs:[state.tv],zipCode:"30303"});
 assert.equal(result.canReviewBooking,true);
 assert.equal(visualNextAction(state.answered,result,false),"booking");
 assert.equal(visualNextAction(state.answered,result,true),"review");
 assert.equal(visualNextAction([0,1],result,false),null);
 assert.equal(visualNextAction(state.answered,null,false),null);
 state=visualNextChoice(state.tv,state.answered,2,"unknown")!;
 assert.equal(state.cursor,6);
 assert.equal(visualNextAction(state.answered,buildGuidedEstimate({tvs:[state.tv],zipCode:"30303"}),false),"review");
});
