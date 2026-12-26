import { useState } from "react";
import { MessageCircle, ArrowLeft, ArrowRight } from "lucide-react";
import MountDiagram from "@/components/pricing/MountDiagram";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { emptyEstimateTv, MAX_ESTIMATE_TVS, type EstimateTv } from "@shared/pricing/photoEstimate";
import { guidedQuestions, recognizeGuidedIntent, type GuidedIntent, type GuidedQuoteInput, type buildGuidedEstimate } from "@shared/pricing/guidedQuote";
import { extractGuidedDescription, type DescriptionExtraction } from "@shared/pricing/guidedDescription";

type Answer = ReturnType<typeof buildGuidedEstimate>;
type Stage = "start" | "describe" | "confirm" | "count" | "facts" | "zip" | "result" | "status" | "payment" | "receipt";
type Props = {
  onPhotos: (input: GuidedQuoteInput, originalDescription?: string) => void;
  onBookingReview: (input: GuidedQuoteInput) => void;
};
const usd = (value: number) => "$" + value.toFixed(2);
const fieldNames = {size:"Size",location:"Placement",wall:"Wall",mount:"Mount",wires:"Wires",removal:"Remove old TV"};

export default function GuidedQuoteChat({onPhotos, onBookingReview}: Props) {
  const [stage,setStage] = useState<Stage>("start");
  const [text,setText] = useState("");
  const [tvs,setTvs] = useState<EstimateTv[]>([]);
  const [cursor,setCursor] = useState(0);
  const [zip,setZip] = useState("");
  const [result,setResult] = useState<Answer|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [original,setOriginal] = useState("");
  const [extracted,setExtracted] = useState<DescriptionExtraction|null>(null);
  const [answered,setAnswered] = useState<number[]>([]);
  const [editFromSummary,setEditFromSummary] = useState(false);
  const [scopeOnlyConfirmed,setScopeOnlyConfirmed] = useState(false);
  const q = guidedQuestions[cursor % guidedQuestions.length]!;
  const tvIndex = Math.floor(cursor / guidedQuestions.length);
  const typedNeedsReview=Boolean(original&&(!scopeOnlyConfirmed||extracted?.extraReview));
  const start = (intent: GuidedIntent) => {
    setText(""); setError(""); setResult(null);setOriginal("");setExtracted(null);setAnswered([]);setScopeOnlyConfirmed(false);setEditFromSummary(false);
    if(intent === "unknown"){setStage("start");setError("Choose one of the options below so I can help.");return;}
    setStage(intent === "new" ? "count" : intent);
  };
  function nextMissing(filled:number[], count:number) {
    for(let i=0;i<count*guidedQuestions.length;i++)if(!filled.includes(i))return i;
    return -1;
  }
  function seedDescription(extraction:DescriptionExtraction,count:number) {
    const facts=extraction.count===count?extraction.tvs:[];
    const next=Array.from({length:count},(_,i)=>({...emptyEstimateTv(),...facts[i]}));
    const filled=next.flatMap((_,i)=>guidedQuestions.flatMap((question,j)=>facts[i]?.[question.key]!==undefined?[i*guidedQuestions.length+j]:[]));
    setTvs(next);setAnswered(filled);setCursor(0);setStage("confirm");
  }
  function describe(event:React.FormEvent) {
    event.preventDefault();
    if(!text.trim())return;
    const intent = recognizeGuidedIntent(text);
    // Full descriptions containing a TV installation request are scope intake,
    // even if they also mention payment. Pure status/payment requests stay menus.
    if(intent!=="new"&&!/\b(?:tv|television|mount|mounting|install)\b/i.test(text)&&intent!=="unknown"){start(intent);return;}
    const extraction=extractGuidedDescription(text);
    setOriginal(text.trim());setExtracted(extraction);setZip(extraction.zipCode);setScopeOnlyConfirmed(false);setResult(null);setError("");
    if(extraction.count===null){setStage("count");return;}
    seedDescription(extraction,extraction.count);
  }
  function chooseCount(count:number){
    setResult(null);setScopeOnlyConfirmed(false);
    if(original&&extracted){seedDescription(extracted,count);return;}
    setTvs(Array.from({length:count},emptyEstimateTv));setAnswered([]);setCursor(0);setStage("facts");
  }
  function confirmExtracted(){
    setEditFromSummary(false);
    const missing=nextMissing(answered,tvs.length);
    if(missing<0)setStage("zip");else{setCursor(missing);setStage("facts");}
  }
  function answer(value:string){
    setScopeOnlyConfirmed(false);
    setTvs(current=>current.map((tv,index)=>index===tvIndex?{...tv,[q.key]:value,...(q.key==="size"?{exactInches:undefined}:{})}:tv));
    const filled=Array.from(new Set([...answered,cursor]));setAnswered(filled);
    if(editFromSummary){setEditFromSummary(false);setStage("confirm");return;}
    const missing=nextMissing(filled,tvs.length);
    if(missing<0)setStage("zip");else setCursor(missing);
  }
  function back(){
    setError("");setResult(null);
    if(stage==="facts"){if(original){setEditFromSummary(false);setStage("confirm");}else if(cursor===0)setStage("count");else {setAnswered(current=>current.filter(index=>index<cursor));setCursor(cursor-1);}}
    else if(stage==="zip"){if(original)setStage("confirm");else{setCursor(Math.max(0,tvs.length*guidedQuestions.length-1));setAnswered(current=>current.filter(index=>index<tvs.length*guidedQuestions.length-1));setStage("facts");}}
    else if(stage==="result")setStage("zip");
    else setStage("start");
  }
  async function estimate(event:React.FormEvent){
    event.preventDefault();
    if(busy||!/^\d{5}$/.test(zip))return;
    setBusy(true);setError("");
    try{
      const response=await fetch("/api/quote/preliminary-chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({tvs,zipCode:zip})});
      if(!response.ok)throw Error("Request failed");
      const next=await response.json() as Answer;
      if(!Array.isArray(next.lines)||typeof next.pricedSubtotal!=="number")throw Error("Invalid estimate");
      setResult(next);setStage("result");
    }catch{setError("I could not load the estimate. Try again or use the detailed quote form below.");}
    finally{setBusy(false);}
  }
  return <section className="mx-5 mt-5 rounded-2xl border border-blue-200 bg-blue-50 p-4 md:mx-8" aria-label="Guided installation chat">
    <header className="flex items-center gap-3"><MessageCircle aria-hidden="true" className="h-6 w-6 text-blue-700"/><div><h2 className="font-bold text-slate-900">Installation assistant</h2><p className="text-xs text-slate-600">Guided help, one question at a time</p></div></header>
    <div className="mt-4 rounded-xl bg-white p-4 text-sm leading-relaxed text-slate-900" aria-live="polite" aria-atomic="false">
      {stage==="start" && <><p className="font-bold">Let's get your TV mounted. How would you like to start?</p><div className="mt-3 grid gap-2">
        <Button onClick={()=>start("new")}>Ask me one question at a time</Button>
        <Button variant="outline" onClick={()=>{setText("");setOriginal("");setExtracted(null);setStage("describe");}}>I'll describe everything at once</Button>
      </div><details className="mt-4 border-t border-slate-200 pt-3"><summary className="cursor-pointer font-medium text-slate-700">Already have a quote or appointment?</summary><div className="mt-2 grid gap-2">
        <Button variant="outline" onClick={()=>start("status")}>Appointment status</Button>
        <Button variant="outline" onClick={()=>start("payment")}>Payment options</Button>
        <Button variant="outline" onClick={()=>start("receipt")}>Estimate or receipt</Button>
      </div></details></>}
      {stage==="describe"&&<form onSubmit={describe} className="space-y-3"><label className="block font-bold">Tell me what you need<Textarea maxLength={1500} rows={5} value={text} onChange={e=>setText(e.target.value)} placeholder="Example: 65-inch TV above a fireplace, 55-inch TV on a standard drywall wall, I have my mounts, want wires hidden, ZIP 30301."/></label><p className="text-xs text-slate-600">I will pull out the clear details, then ask about anything missing. Please don't enter payment or personal details here.</p><Button type="submit" className="w-full" disabled={!text.trim()}>Review my details</Button></form>}
      {stage==="confirm"&&<><p className="font-bold">Here's what I understood</p><p className="mt-1 text-xs text-slate-600">Check the details. Tap a choice to change it; I will ask the unanswered questions next.</p><Button variant="outline" className="mt-3" onClick={()=>setStage("count")}>TVs: {tvs.length} · edit count</Button>{tvs.map((tv,i)=><div key={i} className="mt-3 rounded-lg border border-slate-200 p-2"><p className="font-bold">TV {i+1}</p>{guidedQuestions.map((question,j)=>answered.includes(i*guidedQuestions.length+j)?<button type="button" key={question.key} className="block w-full rounded-lg px-2 py-2 text-left text-blue-700 hover:bg-blue-50" onClick={()=>{setCursor(i*guidedQuestions.length+j);setEditFromSummary(true);setStage("facts");}}><span className="font-semibold">{fieldNames[question.key]}: </span>{question.key==="size"&&tv.exactInches?tv.exactInches+"-inch TV":question.options.find(([value])=>value===tv[question.key])?.[1]??"Not sure"} · edit</button>:null)}<p className="px-2 text-xs text-slate-600">{guidedQuestions.filter((_,j)=>!answered.includes(i*guidedQuestions.length+j)).length} details still to confirm</p></div>)}{extracted?.warnings.map(w=><p key={w} className="mt-2 text-xs text-slate-700">{w}</p>)}{zip?<p className="mt-2 text-sm">ZIP: {zip} (confirm before estimate)</p>:null}<Button className="mt-3 w-full" onClick={confirmExtracted}>Looks right, continue</Button></>}
      {stage==="count" && <><p className="font-bold">How many TVs are we mounting?</p><div className="mt-3 grid grid-cols-4 gap-2">{Array.from({length:MAX_ESTIMATE_TVS},(_,i)=><Button key={i} variant="outline" onClick={()=>chooseCount(i+1)}>{i+1}</Button>)}</div><p className="mt-2 text-xs text-slate-600">For more than eight TVs, contact us for a custom project.</p></>}
      {stage==="facts" && <><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">TV {tvIndex+1} of {tvs.length} · question {cursor%guidedQuestions.length+1} of {guidedQuestions.length}</p><p className="mt-1 font-bold">{q.question}</p><div className="mt-3 grid gap-2">
        {q.options.map(([value,label])=><Button key={value} variant="outline" className="h-auto min-h-12 justify-start whitespace-normal text-left" onClick={()=>answer(value)}>{q.key==="mount"&&(value==="fixed"||value==="tilting"||value==="fullMotion")?<MountDiagram kind={value} className="h-14 w-16 shrink-0"/>:null}<span>{label}</span></Button>)}
      </div><p className="mt-2 text-xs text-slate-600">Not sure is okay. We will verify that part before confirming pricing.</p></>}
      {stage==="zip" && <form onSubmit={estimate} className="space-y-3"><label className="block font-bold">{zip&&original?"Confirm your installation ZIP code":"What ZIP code is the installation in?"}<Input inputMode="numeric" maxLength={5} required pattern="[0-9]{5}" autoComplete="postal-code" value={zip} onChange={e=>setZip(e.target.value.replace(/\D/g,"").slice(0,5))}/></label>{original&&!extracted?.extraReview?<label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={scopeOnlyConfirmed} onChange={e=>setScopeOnlyConfirmed(e.target.checked)}/> These TV choices cover everything I need installed.</label>:null}<Button type="submit" className="w-full" disabled={busy||!/^\d{5}$/.test(zip)}>{busy?"Calculating...":"See my estimate"}</Button></form>}
      {stage==="result" && result && <><p className="font-bold">Here is your preliminary estimate</p><dl className="mt-2 space-y-2">{result.lines.map((line,i)=><div key={i} className="flex justify-between gap-2 border-b border-slate-200 pb-2"><dt className="min-w-0">{line.label}{line.quantity>1?" × "+line.quantity:""}</dt><dd className="shrink-0 font-semibold">{line.subtotal===null?"To confirm":usd(line.subtotal)}</dd></div>)}</dl>
      <p className="mt-3 text-lg font-bold text-blue-800">{result.pricedSubtotal>0?(result.partial||typedNeedsReview?"Priced items only: ":"Preliminary total: ")+usd(result.pricedSubtotal):"Scope review required"}</p><p className="mt-2">Nothing is booked or charged. We confirm the final scope, mount fit and price before work.</p>{typedNeedsReview?<p className="mt-2 text-sm text-slate-700">Your original description may include additional work that is not priced here. Send it to our technician for review.</p>:null}{result.caveats.length>0?<ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">{result.caveats.map(c=><li key={c}>{c}</li>)}</ul>:null}<div className="mt-3 grid gap-2"><Button onClick={()=>onPhotos({tvs,zipCode:zip},original||undefined)}>{result.partial||typedNeedsReview?"Add photos for review":"Add photos and email my estimate"}</Button>{result.canReviewBooking&&!typedNeedsReview?(<Button variant="outline" onClick={()=>onBookingReview({tvs,zipCode:zip})}>Continue to appointment request <ArrowRight aria-hidden="true"/></Button>):<p className="text-xs text-slate-600">We need to review the remaining items before you request an appointment.</p>}</div></>}
      {stage==="status" && <><p className="font-bold">Appointment or job status</p><p className="mt-2">An appointment request is not the same as a confirmed time. Use the confirmation you received or contact our team to verify your job status. This assistant cannot look up private bookings or mark jobs completed.</p><div className="mt-3 grid gap-2"><Button asChild variant="outline"><a href="/confirmation">View your recent request on this device</a></Button><Button asChild><a href="tel:4047024748">Call to verify your appointment</a></Button></div></>}
      {stage==="payment" && <><p className="font-bold">Payment after installation</p><p className="mt-2">Confirm the completed work and your exact invoice amount with your technician. This assistant does not process payments or confirm settlement.</p><Button asChild className="mt-3 w-full"><a href="/pay">View payment options</a></Button></>}
      {stage==="receipt" && <><p className="font-bold">Estimates and receipts</p><p className="mt-2">Your preliminary estimate email contains its itemized estimate. If your technician sent a secure quote link, open that link to view the quote or PDF. A paid receipt is issued by the team after payment is verified. For an existing receipt, contact the team; this chat cannot look up or disclose private records.</p><Button asChild className="mt-3 w-full"><a href="tel:4047024748">Ask for an estimate or receipt</a></Button></>}
      {error?<p role="alert" className="mt-3 text-red-700">{error}</p>:null}
    </div>
    {stage!=="start" && <div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={back}><ArrowLeft aria-hidden="true"/> Back</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>setStage("start")}>Start over</Button></div>}
  </section>;
}
