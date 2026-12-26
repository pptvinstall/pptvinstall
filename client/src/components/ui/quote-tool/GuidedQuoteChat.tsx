import { useState } from "react";
import { MessageCircle, ArrowLeft, ArrowRight } from "lucide-react";
import MountDiagram from "@/components/pricing/MountDiagram";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { emptyEstimateTv, MAX_ESTIMATE_TVS, type EstimateTv } from "@shared/pricing/photoEstimate";
import { guidedQuestions, recognizeGuidedIntent, type GuidedIntent, type GuidedQuoteInput, type buildGuidedEstimate } from "@shared/pricing/guidedQuote";

type Answer = ReturnType<typeof buildGuidedEstimate>;
type Stage = "start" | "count" | "facts" | "zip" | "result" | "status" | "payment" | "receipt";
type Props = {
  onPhotos: (input: GuidedQuoteInput) => void;
  onBookingReview: (input: GuidedQuoteInput) => void;
};
const usd = (value: number) => "$" + value.toFixed(2);

export default function GuidedQuoteChat({onPhotos, onBookingReview}: Props) {
  const [stage,setStage] = useState<Stage>("start");
  const [text,setText] = useState("");
  const [tvs,setTvs] = useState<EstimateTv[]>([]);
  const [cursor,setCursor] = useState(0);
  const [zip,setZip] = useState("");
  const [result,setResult] = useState<Answer|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const q = guidedQuestions[cursor % guidedQuestions.length]!;
  const tvIndex = Math.floor(cursor / guidedQuestions.length);
  const start = (intent: GuidedIntent) => {
    setText(""); setError(""); setResult(null);
    if(intent === "unknown"){setStage("start");setError("Choose one of the options below so I can help.");return;}
    setStage(intent === "new" ? "count" : intent);
  };
  function chooseCount(count:number){setTvs(Array.from({length:count},emptyEstimateTv));setCursor(0);setResult(null);setStage("facts");}
  function answer(value:string){
    setTvs(current=>current.map((tv,index)=>index===tvIndex?{...tv,[q.key]:value}:tv));
    if(cursor+1>=tvs.length*guidedQuestions.length)setStage("zip");else setCursor(cursor+1);
  }
  function back(){
    setError("");setResult(null);
    if(stage==="facts"){if(cursor===0)setStage("count");else setCursor(cursor-1);}
    else if(stage==="zip"){setCursor(Math.max(0,tvs.length*guidedQuestions.length-1));setStage("facts");}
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
      {stage==="start" && <><p>Hi! I can help with your TV installation, a preliminary estimate, or finding the next step for an existing job.</p><div className="mt-3 grid gap-2">
        <Button onClick={()=>start("new")}>I want a TV mounted</Button>
        <Button variant="outline" onClick={()=>start("status")}>Check an appointment request</Button>
        <Button variant="outline" onClick={()=>start("payment")}>Payment options</Button>
        <Button variant="outline" onClick={()=>start("receipt")}>Estimate or receipt</Button>
      </div><form onSubmit={e=>{e.preventDefault();start(recognizeGuidedIntent(text));}} className="mt-3 space-y-2"><label className="block font-medium">Or tell me what you need<Input maxLength={180} placeholder="I want my TV mounted" value={text} onChange={e=>setText(e.target.value)}/></label><p className="text-xs text-slate-600">Please do not enter personal or payment details here.</p><Button type="submit" variant="outline" disabled={!text.trim()}>Continue <ArrowRight aria-hidden="true"/></Button></form></>}
      {stage==="count" && <><p className="font-bold">How many TVs are we mounting?</p><div className="mt-3 grid grid-cols-4 gap-2">{Array.from({length:MAX_ESTIMATE_TVS},(_,i)=><Button key={i} variant="outline" onClick={()=>chooseCount(i+1)}>{i+1}</Button>)}</div><p className="mt-2 text-xs text-slate-600">For more than eight TVs, contact us for a custom project.</p></>}
      {stage==="facts" && <><p className="text-xs font-semibold uppercase tracking-wide text-blue-700">TV {tvIndex+1} of {tvs.length} · question {cursor%guidedQuestions.length+1} of {guidedQuestions.length}</p><p className="mt-1 font-bold">{q.question}</p><div className="mt-3 grid gap-2">
        {q.options.map(([value,label])=><Button key={value} variant="outline" className="h-auto min-h-12 justify-start whitespace-normal text-left" onClick={()=>answer(value)}>{q.key==="mount"&&(value==="fixed"||value==="tilting"||value==="fullMotion")?<MountDiagram kind={value} className="h-14 w-16 shrink-0"/>:null}<span>{label}</span></Button>)}
      </div><p className="mt-2 text-xs text-slate-600">Not sure is okay. We will verify that part before confirming pricing.</p></>}
      {stage==="zip" && <form onSubmit={estimate} className="space-y-3"><label className="block font-bold">What ZIP code is the installation in?<Input inputMode="numeric" maxLength={5} required pattern="[0-9]{5}" autoComplete="postal-code" value={zip} onChange={e=>setZip(e.target.value.replace(/\D/g,"").slice(0,5))}/></label><Button type="submit" className="w-full" disabled={busy||!/^\d{5}$/.test(zip)}>{busy?"Calculating...":"See my estimate"}</Button></form>}
      {stage==="result" && result && <><p className="font-bold">Here is your preliminary estimate</p><dl className="mt-2 space-y-2">{result.lines.map((line,i)=><div key={i} className="flex justify-between gap-2 border-b border-slate-200 pb-2"><dt className="min-w-0">{line.label}{line.quantity>1?" × "+line.quantity:""}</dt><dd className="shrink-0 font-semibold">{line.subtotal===null?"To confirm":usd(line.subtotal)}</dd></div>)}</dl>
      <p className="mt-3 text-lg font-bold text-blue-800">{result.pricedSubtotal>0?(result.partial?"Priced items only: ":"Preliminary total: ")+usd(result.pricedSubtotal):"Scope review required"}</p><p className="mt-2">Nothing is booked or charged. We confirm the final scope, mount fit and price before work.</p>{result.caveats.length>0?<ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">{result.caveats.map(c=><li key={c}>{c}</li>)}</ul>:null}<div className="mt-3 grid gap-2"><Button onClick={()=>onPhotos({tvs,zipCode:zip})}>{result.partial?"Add photos for review":"Add photos and email my estimate"}</Button>{result.canReviewBooking?(<Button variant="outline" onClick={()=>onBookingReview({tvs,zipCode:zip})}>Continue to appointment request <ArrowRight aria-hidden="true"/></Button>):<p className="text-xs text-slate-600">We need to review the remaining items before you request an appointment.</p>}</div></>}
      {stage==="status" && <><p className="font-bold">Appointment or job status</p><p className="mt-2">An appointment request is not the same as a confirmed time. Use the confirmation you received or contact our team to verify your job status. This assistant cannot look up private bookings or mark jobs completed.</p><div className="mt-3 grid gap-2"><Button asChild variant="outline"><a href="/confirmation">View your recent request on this device</a></Button><Button asChild><a href="tel:4047024748">Call to verify your appointment</a></Button></div></>}
      {stage==="payment" && <><p className="font-bold">Payment after installation</p><p className="mt-2">Confirm the completed work and your exact invoice amount with your technician. This assistant does not process payments or confirm settlement.</p><Button asChild className="mt-3 w-full"><a href="/pay">View payment options</a></Button></>}
      {stage==="receipt" && <><p className="font-bold">Estimates and receipts</p><p className="mt-2">Your preliminary estimate email contains its itemized estimate. If your technician sent a secure quote link, open that link to view the quote or PDF. A paid receipt is issued by the team after payment is verified. For an existing receipt, contact the team; this chat cannot look up or disclose private records.</p><Button asChild className="mt-3 w-full"><a href="tel:4047024748">Ask for an estimate or receipt</a></Button></>}
      {error?<p role="alert" className="mt-3 text-red-700">{error}</p>:null}
    </div>
    {stage!=="start" && <div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={busy} onClick={back}><ArrowLeft aria-hidden="true"/> Back</Button><Button type="button" variant="ghost" size="sm" disabled={busy} onClick={()=>setStage("start")}>Start over</Button></div>}
  </section>;
}
