import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { emptyEstimateTv, type EstimateTv } from "@shared/pricing/photoEstimate";
import { guidedQuestions, type GuidedQuoteInput, type buildGuidedEstimate } from "@shared/pricing/guidedQuote";

import LocalWallPreview from "./LocalWallPreview";
import { visualOptionDetails } from "./visualOptionDetails";
import { visualNextAction, visualNextChoice } from "@shared/pricing/visualSetup";
type Result = ReturnType<typeof buildGuidedEstimate>;
type Props = { active:boolean; onPhotos:(input:GuidedQuoteInput,description?:string)=>void; onBookingReview:(input:GuidedQuoteInput)=>void|Promise<void>; onBack:()=>void; onDirty:()=>void };
const money=(n:number)=>"$"+n.toFixed(2);

function OptionImage({name}:{name:string}) {
  return <img src={"/images/visual-builder/"+name+".webp"} alt="" width={420} height={420} loading="lazy" decoding="async" className="aspect-square w-full rounded-lg object-contain bg-slate-100"/>;
}
function VisualOptionCard({label,description,image,selected,onSelect,wide=false}:{label:string;description?:string;image?:string;selected:boolean;onSelect:()=>void;wide?:boolean}) {
  return <button type="button" onClick={onSelect} aria-pressed={selected} className={`min-h-12 gap-2 rounded-xl border p-3 text-left text-base font-semibold focus-visible:ring-2 focus-visible:ring-blue-500 ${wide?(image?"col-span-2 grid grid-cols-2 items-center sm:col-span-3":"col-span-2 flex flex-col sm:col-span-3"):"flex flex-col"} ${selected?"border-blue-600 bg-blue-50 ring-1 ring-blue-600":"border-slate-300 bg-white hover:border-blue-500"}`}>
    {image?<OptionImage name={image}/>:null}
    <span>{selected?<span className="mb-1 block font-bold text-blue-800">Selected</span>:null}<span className="block leading-snug text-slate-900">{label}</span>{description?<span className="mt-1 block text-base font-normal leading-snug text-slate-700">{description}</span>:null}</span>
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
  const heading=useRef<HTMLLegendElement>(null);
  useEffect(()=>{
    if(active&&added&&question){heading.current?.focus({preventScroll:true});heading.current?.scrollIntoView({block:"start"});}
  },[active,added,cursor]);
  const input:GuidedQuoteInput={tvs:[tv],zipCode:zip};
  const steps=["TV size","Where it goes","Wall type","TV mount","Wires","Old TV"];
  const questions=["How big is your TV?","Where should your TV go?","What kind of wall do you have?","Which TV mount look do you want?","How should the wires look?","Is there an old TV on the wall?"];
  const shortLabel=(index:number,value:string,fallback:string)=>visualOptionDetails[guidedQuestions[index]!.key]?.[value]?.label??fallback;
  const summary=<div className="space-y-2" aria-label="Your choices">
    {guidedQuestions.map((q,i)=><button key={q.key} type="button" onClick={()=>setCursor(i)} aria-current={cursor===i?"step":undefined} className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg border border-slate-300 p-3 text-left text-base focus-visible:ring-2 focus-visible:ring-blue-500"><span><span className="block font-semibold text-slate-900">{steps[i]}</span><span className="block text-slate-700">{answered.includes(i)?shortLabel(i,tv[q.key],q.options.find(([v])=>v===tv[q.key])?.[1]??"Not sure"):"Not chosen yet"}</span></span><span className="shrink-0 font-bold text-blue-800">Edit</span></button>)}
  </div>;
  return <section className="space-y-4 p-4 md:p-8" aria-label="Visual installation builder">
    <button className="min-h-12 text-base font-semibold text-blue-800 underline" onClick={onBack} type="button">Use quick estimate instead</button>
    <div><h3 className="text-2xl font-black text-slate-900">Pick the TV look you want</h3><p className="text-base text-slate-700">One TV, one choice at a time. We'll give you the price at the end.</p></div>
    {!added?<><Room tv={tv} added={added} soundbar={soundbar}/><Button className="min-h-12 w-full text-base font-bold" type="button" onClick={()=>setAdded(true)}>+ Add TV</Button></>:<>
      {question?<fieldset className="space-y-3">
        <legend ref={heading} tabIndex={-1} className="scroll-mt-28 text-xl font-bold leading-snug text-slate-900 outline-none">{questions[cursor]}</legend>
        <div className="flex items-center justify-between gap-3"><p className="text-base font-semibold text-slate-700" role="status">Step {cursor+1} of {guidedQuestions.length}</p>{cursor>0?<button type="button" onClick={()=>setCursor(cursor-1)} className="min-h-12 font-semibold text-blue-800 underline">Back</button>:null}</div>
        <div className="h-2 rounded-full bg-slate-200" aria-hidden="true"><div className="h-2 rounded-full bg-blue-700" style={{width:(100*answered.length/guidedQuestions.length)+"%"}}/></div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {question.options.filter(([v])=>question.key!=="wires"||(!v.startsWith("outlet")&&v!=="unknown"&&v!=="cover")).map(([v,label])=>{
            const detail=visualOptionDetails[question.key]?.[v];
            return <VisualOptionCard key={v} label={shortLabel(cursor,v,label)} description={detail?.description} image={detail?.image} wide={Boolean(visualOptionDetails[question.key]&&(!detail?.image||v==="fullMotion"))} selected={answered.includes(cursor)&&tv[question.key]===v} onSelect={()=>answer(cursor,v)}/>;
          })}
          {question.key==="wires"?<>
            <div className="col-span-2 space-y-3 rounded-xl border-2 border-blue-300 bg-blue-50 p-3 sm:col-span-3">
              <div className="grid grid-cols-2 items-center gap-3">
                <OptionImage name="hidden-outlet"/>
                <div><p className="text-base font-bold text-slate-900">No wires showing</p><p className="text-base text-slate-700">An outlet hidden behind the TV, when possible.</p></div>
              </div>
              <p className="text-base font-semibold">How far is your nearest outlet?</p>
              {question.options.filter(([v])=>v.startsWith("outlet")).map(([v,label])=><button key={v} type="button" onClick={()=>answer(cursor,v)} aria-pressed={answered.includes(cursor)&&tv.wires===v} className="block min-h-12 w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-left text-base font-semibold aria-pressed:border-blue-600 aria-pressed:bg-blue-100">{v==="outlet-near"?"Within 1–2 feet":v==="outlet-far"?"Farther away":"I'm not sure"}{answered.includes(cursor)&&tv.wires===v?" (Selected)":""}</button>)}
            </div>
            <VisualOptionCard label="I already have a cord cover" wide image="cord-cover" description="You provide the cover. We review installation." selected={answered.includes(cursor)&&tv.wires==="cover"} onSelect={()=>answer(cursor,"cover")}/>
            <VisualOptionCard label="Not sure about wires" wide description="We can help you choose." selected={answered.includes(cursor)&&tv.wires==="unknown"} onSelect={()=>answer(cursor,"unknown")}/>
          </>:null}
        </div>
        {["mount","location","wires"].includes(question.key)?<p className="text-base text-slate-700">Example pictures only. We check what fits your home.</p>:null}
      </fieldset>:<div className="rounded-xl bg-green-50 p-3"><h4 className="text-xl font-bold text-green-900">Your TV setup is ready</h4><p className="text-base text-green-900">Enter your ZIP for pricing. You can edit your choices below.</p></div>}
      <div className="rounded-xl border border-slate-300 p-3"><h4 className="mb-2 text-base font-bold">Your setup preview</h4><Room tv={tv} added={added} soundbar={soundbar}/><p className="mt-2 text-sm text-slate-600">Example only, not to scale. A technician confirms what will work.</p></div>
      {question?<details><summary className="min-h-12 cursor-pointer text-base font-semibold text-blue-800">Review or edit your choices</summary>{summary}</details>:null}
      {complete&&!question?<><button type="button" aria-pressed={soundbar} onClick={()=>{onDirty();setSoundbar(s=>!s);}} className="grid w-full grid-cols-2 items-center gap-3 rounded-xl border border-slate-400 p-3 text-left text-base font-semibold aria-pressed:border-blue-600 aria-pressed:bg-blue-50">
        <OptionImage name="soundbar"/>
        <span>{soundbar?"Remove soundbar request":"+ Add a soundbar (optional)"}<span className="mt-1 block text-base font-normal text-slate-700">We'll review the extra cost first.</span></span>
      </button>
      </>:null}
      {(!question||zip)?<label className="block text-base font-semibold">ZIP code for your installation<Input className="min-h-12 text-base" value={zip} onChange={e=>{onDirty();setZip(e.target.value.replace(/\D/g,"").slice(0,5));}} autoComplete="postal-code" inputMode="numeric" maxLength={5} placeholder="5-digit ZIP"/></label>:null}
      {(!question||zip)?<>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4" aria-live="polite">
        <h4 className="font-bold"> {complete&&current&&!current.partial&&!soundbar?"Preliminary estimate":"Priced items only"}</h4>
        {!valid?<p className="text-base text-slate-700">Enter your ZIP code for the price.</p>:failed===key?<p className="text-sm">Price preview unavailable. <button className="underline" type="button" onClick={()=>setRetry(r=>r+1)}>Retry</button></p>:!current?<p className="text-sm">Updating estimate...</p>:<>
          <ul className="space-y-2 text-base">{current.lines.map((line,i)=><li className="flex justify-between gap-3" key={i}><span>{line.label}</span><span className="shrink-0">{line.subtotal===null?"Review":money(line.subtotal)}</span></li>)}</ul>
          <p className="mt-3 text-2xl font-black">{money(current.pricedSubtotal)}</p>
          {soundbar&&<p className="text-sm font-semibold text-amber-800">Soundbar installation not priced. Review needed.</p>}
          {current.caveats.map(c=><p key={c} className="text-xs text-slate-600">{c}</p>)}
          <p className="mt-1 text-base text-slate-700">Final price and installation conditions need confirmation.</p>
        </>}
      </div>
      {nextAction&&!question?<Button type="button" className="min-h-12 w-full text-base font-bold" onClick={()=>nextAction==="booking"?onBookingReview(input):onPhotos(input,[soundbar?"Soundbar installation requested; not included in preliminary estimate.":"",tv.wires==="cover"?"Customer has their own cord cover; installation requires review.":""].filter(Boolean).join("\n")||undefined)}>{nextAction==="booking"?"See available appointments":"Send setup and photos for review"}</Button>:null}
      </>:null}
      {!question?<details><summary className="min-h-12 cursor-pointer text-base font-semibold text-blue-800">Review or edit your choices</summary>{summary}</details>:null}
      <div hidden={Boolean(question)||!complete}><LocalWallPreview soundbar={soundbar}/></div>
    </>}
  </section>;
}
