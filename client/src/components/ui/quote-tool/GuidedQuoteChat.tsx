import { useState } from "react";
import { MessageCircle, ArrowLeft, ArrowRight, Pencil } from "lucide-react";
import { tvPriceTiers } from "@/data/tv-prices";
import MountDiagram from "@/components/pricing/MountDiagram";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { emptyEstimateTv, MAX_ESTIMATE_TVS, type EstimateTv } from "@shared/pricing/photoEstimate";
import { guidedQuestions, recognizeGuidedIntent, type GuidedIntent, type GuidedQuoteInput, type buildGuidedEstimate } from "@shared/pricing/guidedQuote";
import { extractGuidedDescription, type DescriptionExtraction } from "@shared/pricing/guidedDescription";
import { standardMountOnly, quickStandardTv, nextGuidedMissing, copySameTvSetup, type GuidedFields } from "@shared/pricing/guidedQuickFlow";

type Answer = ReturnType<typeof buildGuidedEstimate>;
type Stage = "start" | "setup" | "facts" | "zip" | "result" | "status" | "payment" | "receipt";
type Props = { onPhotos: (input: GuidedQuoteInput, originalDescription?: string) => void; onBookingReview: (input: GuidedQuoteInput, originalDescription?:string) => void | Promise<void> };
const usd = (value: number) => "$" + value.toFixed(2);
const fieldNames = {size:"Size",location:"Placement",wall:"Wall",mount:"Mount",wires:"Wires",removal:"Old TV"};
const nQuestions = guidedQuestions.length;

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
  const [editing,setEditing] = useState(false);
  const [scopeOnlyConfirmed,setScopeOnlyConfirmed] = useState(false);
  const q = guidedQuestions[cursor % nQuestions]!;
  const tvIndex = Math.floor(cursor / nQuestions);
  const typedNeedsReview=Boolean(original&&(!scopeOnlyConfirmed||extracted?.extraReview));
  const missing=nextGuidedMissing(answered,tvs.length);
  function reset(){setStage("start");setText("");setOriginal("");setExtracted(null);setTvs([]);setAnswered([]);setZip("");setError("");setResult(null);setEditing(false);setScopeOnlyConfirmed(false);}
  function start(intent:GuidedIntent){reset();setStage(intent==="new"||intent==="unknown"?"start":intent);}
  function advance(next:EstimateTv[],filled:number[]) {
    setResult(null);setScopeOnlyConfirmed(false);setTvs(next);setAnswered(filled);setEditing(false);
    const i=nextGuidedMissing(filled,next.length);
    setCursor(i<0?0:i);setStage(i<0?"zip":"facts");
  }
  function seed(ex:DescriptionExtraction,count:number){
    const facts=ex.count===count?ex.tvs:[];
    const next=Array.from({length:count},(_,i)=>({...emptyEstimateTv(),...facts[i]}));
    const filled=next.flatMap((_,i)=>guidedQuestions.flatMap((question,j)=>facts[i]?.[question.key]!==undefined?[i*nQuestions+j]:[]));
    advance(next,filled);
  }
  function describe(event:React.FormEvent){
    event.preventDefault();if(!text.trim())return;
    const intent=recognizeGuidedIntent(text);
    if(intent!=="new"&&!/\b(?:tv|television|mount|mounting|install)\b/i.test(text)&&intent!=="unknown"){start(intent);return;}
    const extraction=extractGuidedDescription(text);
    setOriginal(text.trim());setExtracted(extraction);setZip(extraction.zipCode);setError("");
    if(extraction.count===null){setTvs([]);setAnswered([]);setStage("start");return;}
    seed(extraction,extraction.count);
  }
  function chooseQuick(size:"32-55"|"56-85"){setOriginal("");setExtracted(null);setZip("");setText("");setError("");advance([quickStandardTv(size)],Array.from({length:nQuestions},(_,i)=>i));}
  function chooseCount(count:number){
    setError("");
    if(original&&extracted){seed(extracted,count);return;}
    setTvs(Array.from({length:count},emptyEstimateTv));setAnswered([]);setStage("setup");
  }
  function chooseStandard(){
    const next=tvs.map(()=>({...emptyEstimateTv(),...standardMountOnly}));
    const filled=next.flatMap((_,i)=>guidedQuestions.flatMap((question,j)=>question.key==="size"?[]:[i*nQuestions+j]));
    advance(next,filled);
  }
  function applyFacts(patch:GuidedFields){
    const next=tvs.map((tv,i)=>i===tvIndex?{...tv,...patch,...(patch.size?{exactInches:undefined}:{})}:tv);
    const filled=Array.from(new Set([...answered,...guidedQuestions.flatMap((question,j)=>patch[question.key]!==undefined?[tvIndex*nQuestions+j]:[])]));
    advance(next,filled);
  }
  function useSame(){const same=copySameTvSetup(tvs,answered);if(same)advance(same.tvs,same.answered);}
  function edit(i:number){setEditing(true);setCursor(i);setStage("facts");setResult(null);}
  function back(){
    setError("");setResult(null);
    if(stage==="result")setStage("zip");
    else if(stage==="zip"&&answered.length)edit(answered[answered.length-1]!);
    else if(stage==="facts"&&editing){setEditing(false);setStage(missing<0?"zip":"facts");if(missing>=0)setCursor(missing);}
    else if(stage==="facts"&&answered.length)edit(answered[answered.length-1]!);
    else if(stage==="facts"&&!original)setStage("setup");
    else reset();
  }
  async function estimate(event:React.FormEvent, confirm:boolean, openTimes=false){
    event.preventDefault();if(busy||!/^\d{5}$/.test(zip)||missing>=0)return;
    setScopeOnlyConfirmed(confirm);setBusy(true);setError("");
    try{
      const response=await fetch("/api/quote/preliminary-chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({tvs,zipCode:zip})});
      if(!response.ok)throw Error("Request failed");
      const next=await response.json() as Answer;
      if(!Array.isArray(next.lines)||typeof next.pricedSubtotal!=="number")throw Error("Invalid estimate");
      setResult(next);setStage("result");
      if(openTimes&&confirm&&!extracted?.extraReview&&next.canReviewBooking&&!next.partial)await onBookingReview({tvs,zipCode:zip},original||undefined);
    }catch{setError("Could not load your estimate. Try again or call us.");}
    finally{setBusy(false);}
  }
  const summary = (open:boolean) => tvs.length>0&&answered.length>0?<details className="mt-3 rounded-xl border bg-slate-50 px-3 py-2" open={open||undefined}><summary className="cursor-pointer text-xs font-semibold text-slate-700">{tvs.length} TV{tvs.length===1?"":"s"} · {answered.length}/{tvs.length*nQuestions} details <span className="text-blue-700">· Edit</span></summary><div className="mt-2 space-y-2">{tvs.map((tv,i)=><div key={i}><p className="text-xs font-bold">TV {i+1}</p><div className="flex flex-wrap gap-1">{guidedQuestions.map((question,j)=>answered.includes(i*nQuestions+j)?<button key={question.key} type="button" disabled={busy} aria-label={`Edit TV ${i+1} ${fieldNames[question.key]}`} className="inline-flex min-h-9 items-center gap-1 rounded-md border bg-white px-2 py-1 text-left text-xs text-blue-800" onClick={()=>edit(i*nQuestions+j)}>{question.key==="size"&&tv.exactInches?`${tv.exactInches}-inch TV`:question.options.find(([value])=>value===tv[question.key])?.[1]??"Not sure"}<Pencil aria-hidden="true" className="h-3 w-3"/></button>:null)}</div></div>)}</div></details>:null;
  const canCopy=stage==="facts"&&tvIndex===1&&!original&&copySameTvSetup(tvs,answered)!==null;
  const pairedWall=q.key==="location"&&!answered.includes(tvIndex*nQuestions+2);
  const pairedRemoval=q.key==="wires"&&!answered.includes(tvIndex*nQuestions+5);
  return <section className="mx-3 mt-3 rounded-xl border border-blue-200 bg-white p-3 sm:mx-6 sm:p-4" aria-label="Guided installation chat">
    <header className="flex items-center gap-2"><MessageCircle aria-hidden="true" className="h-5 w-5 text-blue-700"/><h2 className="font-bold text-slate-900">Installation assistant</h2></header>
    <div className="mt-3 text-sm leading-relaxed text-slate-900" aria-live="polite" aria-atomic="false">
      {stage==="start" && <>{!original?<div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3"><p className="font-bold">Quick standard mounting from ${tvPriceTiers[0]!.standard}</p><p className="text-xs text-slate-700">One TV, regular drywall, your compatible mount, visible wires, no old TV removal.</p><div className="mt-2 grid grid-cols-2 gap-2"><Button type="button" variant="outline" onClick={()=>chooseQuick("32-55")}>32–55 inches</Button><Button type="button" variant="outline" onClick={()=>chooseQuick("56-85")}>56–85 inches</Button></div></div>:null}<form onSubmit={describe} className="mt-3 space-y-2"><label className="block font-bold" htmlFor="chat-description">What do you need installed?</label><Textarea id="chat-description" maxLength={1500} rows={3} value={text} onChange={e=>setText(e.target.value)} placeholder="Example: 65-inch TV, drywall, my mount, hide wires, ZIP 30301."/><Button type="submit" className="w-full" disabled={!text.trim()}>Use my details <ArrowRight aria-hidden="true"/></Button><p className="text-xs text-slate-600">No personal/payment details yet.</p></form>{original&&extracted?.warnings.map(w=><p key={w} className="mt-1 text-xs text-amber-900">{w}</p>)}<p className="mt-3 font-semibold">Other setups: how many TVs?</p><div className="mt-2 grid grid-cols-4 gap-2">{Array.from({length:MAX_ESTIMATE_TVS},(_,i)=><Button key={i} variant="outline" onClick={()=>chooseCount(i+1)}>{i+1}</Button>)}</div><details className="mt-3 border-t pt-2"><summary className="cursor-pointer text-xs font-semibold">Existing appointment, payment or receipt</summary><div className="mt-2 grid gap-2">{([['status','Appointment status'],['payment','Payment options'],['receipt','Estimate or receipt']] as const).map(([intent,label])=><Button key={intent} variant="outline" onClick={()=>start(intent)}>{label}</Button>)}</div></details></>}
      {stage==="setup"&&<><p className="font-bold">Which setup fits {tvs.length===1?"your TV":"all your TVs"}?</p><div className="mt-3 grid gap-2"><Button onClick={chooseStandard} className="h-auto min-h-12 flex-col items-start whitespace-normal py-3 text-left"><span>Just mount {tvs.length===1?"my TV":"my TVs"}</span><span className="text-xs font-normal">Regular drywall · my compatible mount · visible wires · no old TV removal</span></Button><Button variant="outline" className="h-auto min-h-12 flex-col items-start whitespace-normal py-3 text-left" onClick={()=>advance(tvs,answered)}><span>Customize my installation</span><span className="text-xs font-normal">Fireplace, mount needed, wire hiding, different rooms or other needs</span></Button></div></>}
      {stage==="facts"&&<><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">TV {tvIndex+1} of {tvs.length}</p><p className="mt-1 font-bold">{pairedWall?"Where will the TV go?":q.question}</p>{canCopy&&<Button variant="outline" className="mt-2 h-auto min-h-12 w-full whitespace-normal" onClick={useSame}>All remaining TVs have the exact same size and setup as TV 1</Button>}<div className="mt-3 grid gap-2">
        {pairedWall&&<><Button variant="outline" onClick={()=>applyFacts({location:"standard",wall:"drywall"})}>Regular drywall wall (not a fireplace)</Button><Button variant="outline" onClick={()=>applyFacts({location:"fireplace",wall:"drywall"})}>Above a drywall fireplace</Button></>}
        {pairedRemoval&&<Button variant="outline" className="h-auto min-h-12 whitespace-normal" onClick={()=>applyFacts({wires:"visible",removal:"no"})}>No wire hiding or old TV removal</Button>}
        {q.options.map(([value,label])=><Button key={value} variant="outline" className="h-auto min-h-11 justify-start whitespace-normal text-left" onClick={()=>applyFacts({[q.key]:value})}>{q.key==="mount"&&(value==="fixed"||value==="tilting"||value==="fullMotion")?<MountDiagram kind={value} className="h-10 w-12 shrink-0"/>:null}<span>{label}</span></Button>)}
      </div>{summary(false)}</>}
      {stage==="zip"&&<form className="space-y-3" onSubmit={e=>estimate(e,!extracted?.extraReview,true)}><p className="font-bold">Your installation details</p>{summary(Boolean(original))}{extracted?.extraReview&&<p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900">{extracted.warnings.find(w=>w.startsWith("PPTV does not provide cord covers."))??"Extra work in your description needs technician review."}</p>}<label className="block font-semibold">Installation ZIP code<Input inputMode="numeric" maxLength={5} required pattern="[0-9]{5}" name="postal-code" autoComplete="postal-code" value={zip} onChange={e=>setZip(e.target.value.replace(/\D/g,"").slice(0,5))}/></label>{original&&!extracted?.extraReview?<p className="text-xs text-slate-600">Confirm only if these TV details cover all your installation needs.</p>:null}<Button type="submit" className="w-full" disabled={busy||!/^\d{5}$/.test(zip)}>{busy?"Checking estimate…":original&&!extracted?.extraReview?"Confirm details & see estimate + times":extracted?.extraReview?"See my estimate":"See estimate & available times"}</Button>{!extracted?.extraReview?<button type="button" className="w-full text-xs font-semibold text-blue-700 underline" disabled={busy||!/^\d{5}$/.test(zip)} onClick={e=>estimate(e,true)}>See estimate only</button>:null}{original&&!extracted?.extraReview?<button type="button" className="w-full text-xs font-semibold text-blue-700 underline" disabled={busy||!/^\d{5}$/.test(zip)} onClick={e=>estimate(e,false)}>I need additional work or review</button>:null}</form>}
      {stage==="result"&&result&&<><p className="text-xs font-semibold text-slate-600">PRELIMINARY ESTIMATE</p><p className="mt-1 text-3xl font-bold text-blue-800">{result.pricedSubtotal>0?usd(result.pricedSubtotal):"Review needed"}</p>{(result.partial||typedNeedsReview)&&<p className="text-xs font-semibold text-amber-900">Priced items only. Other work needs review.</p>}<details className="mt-2" open><summary className="cursor-pointer font-semibold">Itemized pricing</summary><dl className="mt-2 space-y-1">{result.lines.map((line,i)=><div key={i} className="flex justify-between gap-2 border-b border-slate-100 py-1"><dt>{line.label}{line.quantity>1?" × "+line.quantity:""}</dt><dd className="shrink-0 font-semibold">{line.subtotal===null?"To confirm":usd(line.subtotal)}</dd></div>)}</dl></details><p className="mt-3 text-xs text-slate-600">Nothing is booked or charged. Final scope, fit and price are confirmed before work.</p>{result.caveats.length>0&&<details className="mt-2 text-xs text-slate-700"><summary className="font-semibold">Details to confirm</summary><ul className="list-disc pl-4">{result.caveats.map(c=><li key={c}>{c}</li>)}</ul></details>}<div className="mt-3 grid gap-2">{result.canReviewBooking&&!typedNeedsReview?<><Button disabled={busy} onClick={()=>void onBookingReview({tvs,zipCode:zip},original||undefined)}>Request an appointment <ArrowRight aria-hidden="true"/></Button><button className="text-xs font-semibold text-blue-700 underline" onClick={()=>onPhotos({tvs,zipCode:zip},original||undefined)}>Add photos & optionally email estimate</button></>:<Button onClick={()=>onPhotos({tvs,zipCode:zip},original||undefined)}>Add photos for review</Button>}</div>{summary(false)}</>}
      {stage==="status"&&<><p className="font-bold">Appointment status</p><p>Use your confirmation or contact our team to verify your appointment. This chat cannot look up private bookings.</p><div className="mt-2 grid gap-2"><Button asChild variant="outline"><a href="/confirmation">View recent request on this device</a></Button><Button asChild><a href="tel:4047024748">Call to verify</a></Button></div></>}
      {stage==="payment"&&<><p className="font-bold">Payment after installation</p><p>Confirm the amount and completed work with your technician. No payments are processed here.</p><Button asChild className="mt-3 w-full"><a href="/pay">Payment options</a></Button></>}
      {stage==="receipt"&&<><p className="font-bold">Estimates and receipts</p><p>Open the secure quote link from your technician, or ask our team for your verified paid receipt. This chat cannot look up private records.</p><Button asChild className="mt-3 w-full"><a href="tel:4047024748">Contact us</a></Button></>}
      {error&&<p role="alert" className="mt-2 text-red-700">{error}</p>}
    </div>
    {stage!=="start"&&<div className="mt-3 flex items-center justify-between border-t pt-2"><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={back}><ArrowLeft aria-hidden="true"/> Back</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={reset}>Start over</Button></div>}
  </section>;
}
