import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

process.env.DATABASE_URL = ["postgres:", "", "127.0.0.1:1/isolated-test"].join("/");
process.env.ADMIN_API_TOKEN = "local-owner-test-only";
process.env.APP_ENV = "staging";
process.env.OUTBOUND_MODE = "suppress";
process.env.NODE_ENV = "test";
process.env.JOBOS_STORE = "memory";
process.env.JOB_OS_ENABLED = "false";
process.env.ADMIN_EMAIL = "owner@example.invalid";
let server: Server;
let base: string;
before(async () => {
  const express = (await import("express")).default;
  const { registerRoutes } = await import("../../server/routes");
  const app=express(); app.use(express.json());
  server=registerRoutes(app);
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  base="http://127.0.0.1:"+(server.address() as AddressInfo).port;
});
after(async()=>{if(server)await new Promise<void>(r=>server.close(()=>r()));});

const quote={ requestKind:"photo_review", name:"Local Only",phone:"4045550100",zipCode:"30301",quoteSummary:"Mount one TV; photo for review.",photos:[{label:"Wall",data:"data:image/jpeg;base64,YQ=="}],quoteTotal:1,quoteItems:[{name:"Untrusted client price",price:1}],emailEstimate:{email:"customer@example.invalid",consent:true,tvs:[{size:"56-85",location:"standard",wall:"drywall",mount:"customer",wires:"visible",removal:"no"}]} };
const post=(body:unknown)=>fetch(base+"/api/quote-request",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});

test("HTTP photo estimate enforces consent, suppresses recipient mail, and deduplicates owner review",async()=>{
  const {clearOutbox,getOutbox}=await import("../../server/outbound"); clearOutbox();
  assert.equal((await post({...quote,emailEstimate:{...quote.emailEstimate,consent:false}})).status,400);
  assert.deepEqual(getOutbox(),[]);
  const response=await post(quote);
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.customerEstimate,"suppressed");
  assert.equal(data.photosFailed,1);
  const duplicate=await post(quote);
  assert.deepEqual(await duplicate.json(),data);
  assert.equal(getOutbox().length,1);
  assert.equal(getOutbox()[0]?.summary,"[PHOTO REVIEW] New preliminary estimate request");
});

test("mock SMTP sends separate owner review and customer itemized email, never trusting browser price or forwarding photos", async()=>{
  const express=(await import("express")).default;
  const {registerRoutes}=await import("../../server/routes");
  const app=express(); app.use(express.json());
  const sent: Array<Record<string,unknown>>=[];
  const transport={ sendMail: async (mail: Record<string,unknown>)=>{
    sent.push(mail); return { messageId:"local-mock", accepted:[mail.to], rejected:[] };
  }};
  const local=registerRoutes(app,{photoEstimateTransport:transport as never});
  await new Promise<void>(r=>local.listen(0,"127.0.0.1",r));
  try{
    const res=await fetch("http://127.0.0.1:"+(local.address() as AddressInfo).port+"/api/quote-request",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({...quote,emailEstimate:{...quote.emailEstimate,email:"mock-customer@example.invalid"},quoteSummary:"PRIVATE free text should never be emailed to the customer"}),
    });
    assert.equal(res.status,200);
    assert.equal((await res.json()).customerEstimate,"sent");
    assert.equal(sent.length,2);
    assert.equal(sent[0].to,"owner@example.invalid");
    assert.equal(sent[1].to,"mock-customer@example.invalid");
    assert.match(String(sent[0].text),/PRIVATE free text/);
    assert.match(String(sent[1].text),/\$100\.00/);
    assert.doesNotMatch(String(sent[1].text),/PRIVATE free text|Untrusted client price|4045550100|Local Only/);
    assert.equal(sent[1].attachments,undefined);
    assert.match(String(sent[1].html),/Your preliminary estimate/);
  }finally{await new Promise<void>(r=>local.close(()=>r()));}
});

test("guided quote HTTP endpoint calculates scope only, does not send mail or AI, rejects prices and keeps owner economics private",async()=>{
  const {clearOutbox,getOutbox}=await import("../../server/outbound");clearOutbox();
  const body={zipCode:"30301",tvs:[{size:"56-85",location:"standard",wall:"drywall",mount:"customer",wires:"outlet-near",removal:"no"}]};
  const call=(payload:unknown)=>fetch(base+"/api/quote/preliminary-chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const bad=await call({...body,total:1});assert.equal(bad.status,400);
  const good=await call(body);assert.equal(good.status,200);assert.equal(good.headers.get("cache-control"),"no-store");
  const result=await good.json();assert.equal(result.pricedSubtotal,200);
  assert.equal(result.canReviewBooking,true);
  const {assertCustomerSafe}=await import("../../shared/pricing/customerView");assert.doesNotThrow(()=>assertCustomerSafe(result));
  assert.equal(getOutbox().length,0);
});
