import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { emptyEstimateTv, type EstimateTv } from "@shared/pricing/photoEstimate";
import { guidedQuestions, type GuidedQuoteInput, type buildGuidedEstimate } from "@shared/pricing/guidedQuote";

import { visualOptionDetails } from "./visualOptionDetails";
import { visualNextAction, visualNextChoice } from "@shared/pricing/visualSetup";
type Result = ReturnType<typeof buildGuidedEstimate>;
type Props = { active:boolean; onPhotos:(input:GuidedQuoteInput,description?:string)=>void; onBookingReview:(input:GuidedQuoteInput)=>void|Promise<void>; onBack:()=>void; onDirty:()=>void };
const money=(n:number)=>"$"+n.toFixed(2);

function OptionImage({name}:{name:string}) {
  return <img src={"/images/visual-builder/"+name+".webp"} alt="" width={420} height={420} loading="lazy" decoding="async" className="aspect-square w-full rounded-lg object-contain bg-slate-100"/>;
}
function VisualOptionCard({label,description,image,selected,onSelect,wide=false}:{label:string;description?:string;image?:string;selected:boolean;onSelect:()=>void;wide?:boolean}) {
  return <button type="button" onClick={onSelect} aria-pressed={selected} className={`min-h-11 gap-2 rounded-xl border p-2 text-left text-sm font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 ${wide?(image?"col-span-2 grid grid-cols-2 items-center sm:col-span-3":"col-span-2 flex flex-col sm:col-span-3"):"flex flex-col"} ${selected?"border-blue-600 bg-blue-50 ring-1 ring-blue-600":"border-slate-300 bg-white hover:border-blue-500"}`}>
    {image?<OptionImage name={image}/>:null}
    <span><span className="block leading-snug text-slate-900">{label}</span>{description?<span className="mt-1 block text-xs font-normal leading-snug text-slate-600">{description}</span>:null}</span>
  </button>
}
function Room({tv,added,soundbar}:{tv:EstimateTv;added:boolean;soundbar:boolean}) {
  const wide=tv.size==="32-55"?142:tv.size==="56-85"?190:210;
  const x=180-wide/2;
  return <svg className="block w-full rounded-2xl border border-slate-200 bg-slate-100" viewBox="0 0 360 230" role="img" aria-label={added?"Concept wall with television"+(tv.location==="fireplace"?", fireplace":"")+(soundbar?", soundbar":""):"Blank wall concept"}>
    <defs><linearGradient id="visual-screen" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#18384f"/><stop offset="1" stopColor="#071b2d"/></linearGradient><pattern id="visual-stone" width="48" height="24" patternUnits="userSpaceOnUse"><path d="M0 0H48V24H0Z M24 0V24" fill="none" stroke="#c5cad0" strokeWidth="1"/></pattern></defs>
    <rect width="360" height="202" fill="#eff1f3"/>{tv.wall==="brick"&&<rect width="360" height="202" fill="url(#visual-stone)"/>}
    <rect y="198" width="360" height="5" fill="#cbd5e1"/><rect y="203" width="360" height="27" fill="#a8b1b9"/>
    {added&&<>
      {tv.location==="fireplace"&&<><rect x="116" y="151" width="128" height="51" rx="2" fill="#94a3b8"/><rect x="109" y="147" width="142" height="6" rx="2" fill="#64748b"/><rect x="139" y="157" width="82" height="42" rx="3" fill="#1e293b"/><path d="M164 193q-8-15 8-25q-4 15 8 13q10-7 8-15q16 16 4 27Z" fill="#e6ae69"/></>}
      {tv.wires==="visible"&&<path d="M180 106V185H203" stroke="#475569" strokeWidth="2.5" fill="none"/>}
      {tv.wires==="cover"&&<><rect x="176" y="106" width="9" height="79" rx="2" fill="#d1d5db" stroke="#94a3b8"/><rect x="173" y="183" width="15" height="17" rx="2" fill="white" stroke="#94a3b8"/></>}
      <rect x={x+3} y="35" width={wide} height="105" rx="5" opacity=".16"/>
      <rect x={x} y="31" width={wide} height="105" rx="4" fill="#0f172a"/><rect x={x+5} y="36" width={wide-10} height="95" rx="2" fill="url(#visual-screen)"/>
      <path d={`M${x+5} 105L${x+wide*.65} 36H${x+wide-5}L${x+wide*.38} 131H${x+5}Z`} fill="#fff" opacity=".035"/>
      {soundbar&&<rect x="135" y="137" width="90" height="8" rx="4" fill="#334155" stroke="#fff" strokeWidth="1"/>}
      {tv.mount!=="unknown"&&<g transform="translate(272 145)"><rect width="76" height="47" rx="5" fill="white" stroke="#94a3b8"/><rect x="12" y="10" width="52" height="20" rx="2" fill="#dbe4ec" stroke="#64748b"/><path d="M20 8V32M56 8V32" stroke="#64748b" strokeWidth="3"/>{tv.mount==="fullMotion"&&<path d="M38 10L26 18L45 26L38 31" stroke="#2563eb" strokeWidth="3" fill="none"/>}{tv.mount==="tilting"&&<path d="M38 9L44 30" stroke="#2563eb" strokeWidth="3" fill="none"/>}<text x="38" y="41" fontSize="7.5" textAnchor="middle" fill="#334155">Behind TV</text></g>}
      {tv.wires.startsWith("outlet")&&<g transform="translate(13 141)"><rect width="80" height="51" rx="5" fill="white" stroke="#94a3b8"/><rect x="31" y="5" width="18" height="28" rx="3" fill="#e2e8f0" stroke="#64748b"/><path d="M36 10v6m7-6v6m-7 5v6m7-6v6" stroke="#475569" strokeWidth="1.5"/><text x="40" y="44" textAnchor="middle" fontSize="7.5" fill="#334155">Hidden outlet</text></g>}
    </>}
  </svg>
}

export default function VisualInstallBuilder({active,onPhotos,onBookingReview,onBack,onDirty}:Props) {
  const [added,setAdded]=useState(false);
  const [tv,setTv]=useState<EstimateTv>(emptyEstimateTv);
  const [answered,setAnswered]=useState<number[]>([]);
  const [cursor,setCursor]=useState(0);
  const [soundbar,setSoundbar]=useState(false);
  const [zip,setZip]=useState("");
  const [result,setResult]=useState<{key:string;data:Result}|null>(null);
  const [failed,setFailed]=useState("");
  const [retry,setRetry]=useState(0);
  const key=JSON.stringify({tvs:[tv],zipCode:zip});
  const valid=added&&/^\d{5}$/.test(zip)&&answered.length>0;
  const current=result?.key===key?result.data:null;
  const complete=answered.length===guidedQuestions.length;
  const nextAction=visualNextAction(answered,current,soundbar);
  useEffect(()=>{
    if(!active||!valid)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        setFailed("");
        const response=await fetch("/api/quote/preliminary-chat",{method:"POST",headers:{"Content-Type":"application/json"},body:key,signal:controller.signal});
        if(!response.ok)throw Error("Unavailable");
        const data=await response.json() as Result;
        if(!Array.isArray(data.lines)||typeof data.pricedSubtotal!=="number")throw Error("Invalid result");
        if(!controller.signal.aborted)setResult({key,data});
      } catch {if(!controller.signal.aborted)setFailed(key);}
    },400);
    return()=>{clearTimeout(timer);controller.abort();};
  },[active,valid,key,retry]);
  function answer(index:number,value:string){
    const next=visualNextChoice(tv,answered,index,value);if(!next)return;
    onDirty();setTv(next.tv);setAnswered(next.answered);setCursor(next.cursor);
  }
  const question=guidedQuestions[cursor];
  const input:GuidedQuoteInput={tvs:[tv],zipCode:zip};
  return <section className="space-y-4 p-4 md:p-8" aria-label="Visual installation builder">
    <button className="text-sm font-semibold text-blue-700 underline" onClick={onBack} type="button">Back to quick chat (multiple TVs)</button>
    <div><h3 className="text-2xl font-black text-slate-900">Design your TV setup</h3><p className="text-sm text-slate-600">Build one TV setup. Change any choice and see your estimate update.</p></div>
    <Room tv={tv} added={added} soundbar={soundbar}/>
    <p className="text-xs text-slate-500">Concept only, not to scale. Mounts and hidden outlets appear in separate insets. A technician confirms placement and compatibility.</p>
    {!added?<Button className="w-full" type="button" onClick={()=>setAdded(true)}>+ Add TV</Button>:<>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Your choices">
        {guidedQuestions.map((q,i)=><button key={q.key} type="button" onClick={()=>setCursor(i)} aria-current={cursor===i?"step":undefined} className={`rounded-lg border p-2 text-left text-sm font-medium ${cursor===i?"border-blue-600 bg-blue-50":"border-slate-200"}`}><span className="block text-xs uppercase text-slate-500">{["Size","Placement","Wall","Mount","Wires","Old TV"][i]}</span>{answered.includes(i)?(visualOptionDetails[q.key]?.[tv[q.key]]?.label??q.options.find(([v])=>v===tv[q.key])?.[1]):"Choose"}</button>)}
      </div>
      {question?<fieldset className="space-y-2"><legend className="font-bold text-slate-900">{question.question}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {question.options.filter(([v])=>question.key!=="wires"||(!v.startsWith("outlet")&&v!=="unknown")).map(([v,label])=>{
            const detail=visualOptionDetails[question.key]?.[v];
            return <VisualOptionCard key={v} label={detail?.label??label} description={detail?.description} image={detail?.image} wide={Boolean(visualOptionDetails[question.key]&&(!detail?.image||v==="fullMotion"))} selected={answered.includes(cursor)&&tv[question.key]===v} onSelect={()=>answer(cursor,v)}/>;
          })}
          {question.key==="wires"?<div className="col-span-2 space-y-2 rounded-xl border border-slate-300 bg-white p-2 sm:col-span-3">
            <div className="grid grid-cols-2 items-center gap-3">
              <OptionImage name="hidden-outlet"/>
              <div><p className="font-bold text-slate-900">Outlet behind TV</p><p className="text-xs text-slate-600">Cleanest option when feasible. Choose distance from existing outlet.</p></div>
            </div>
            {question.options.filter(([v])=>v.startsWith("outlet")).map(([v,label])=><button key={v} type="button" onClick={()=>answer(cursor,v)} aria-pressed={answered.includes(cursor)&&tv.wires===v} className="block min-h-11 w-full rounded-lg border border-slate-300 px-3 py-2 text-left text-sm font-semibold aria-pressed:border-blue-600 aria-pressed:bg-blue-50">{label}</button>)}
          </div>:null}
          {question.key==="wires"?<VisualOptionCard label="Not sure" wide description="We can check this with you." selected={answered.includes(cursor)&&tv.wires==="unknown"} onSelect={()=>answer(cursor,"unknown")}/>:null}
        </div>
        {visualOptionDetails[question.key]?<p className="text-xs text-slate-500">Illustrative examples, not exact products or your actual wall.</p>:null}
      </fieldset>:<p className="text-sm font-semibold text-green-800">Your main setup is selected. You can edit any choice above.</p>}
      <button type="button" aria-pressed={soundbar} onClick={()=>{onDirty();setSoundbar(s=>!s);}} className="grid w-full grid-cols-2 items-center gap-3 rounded-xl border border-slate-300 p-2 text-left text-sm font-semibold aria-pressed:border-blue-600 aria-pressed:bg-blue-50">
        <OptionImage name="soundbar"/>
        <span>{soundbar?"Remove soundbar request":"+ Add soundbar request"}<span className="mt-1 block text-xs font-normal text-slate-500">Technician review; not included in the estimate below.</span></span>
      </button>
      <label className="block text-sm font-semibold">Installation ZIP to see live pricing<Input value={zip} onChange={e=>{onDirty();setZip(e.target.value.replace(/\D/g,"").slice(0,5));}} autoComplete="postal-code" inputMode="numeric" maxLength={5} placeholder="5-digit ZIP"/></label>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4" aria-live="polite">
        <h4 className="font-bold"> {complete&&current&&!current.partial&&!soundbar?"Preliminary estimate":"Priced items only"}</h4>
        {!valid?<p className="text-sm text-slate-600">Choose your setup and enter ZIP.</p>:failed===key?<p className="text-sm">Price preview unavailable. <button className="underline" type="button" onClick={()=>setRetry(r=>r+1)}>Retry</button></p>:!current?<p className="text-sm">Updating estimate...</p>:<>
          <ul className="space-y-1 text-sm">{current.lines.map((line,i)=><li className="flex justify-between gap-3" key={i}><span>{line.label}</span><span className="shrink-0">{line.subtotal===null?"Review":money(line.subtotal)}</span></li>)}</ul>
          <p className="mt-3 text-2xl font-black">{money(current.pricedSubtotal)}</p>
          {soundbar&&<p className="text-sm font-semibold text-amber-800">Soundbar installation not priced. Review needed.</p>}
          {current.caveats.map(c=><p key={c} className="text-xs text-slate-600">{c}</p>)}
          <p className="mt-1 text-xs text-slate-600">Final price and installation conditions need confirmation.</p>
        </>}
      </div>
      {nextAction?<Button type="button" className="w-full" onClick={()=>nextAction==="booking"?onBookingReview(input):onPhotos(input,[soundbar?"Soundbar installation requested; not included in preliminary estimate.":"",tv.wires==="cover"?"Customer has their own cord cover; installation requires review.":""].filter(Boolean).join("\n")||undefined)}>{nextAction==="booking"?"See available appointments":"Send setup and photos for review"}</Button>:null}
    </>}
  </section>;
}
