import { useEffect, useRef, useState } from "react";

/** Optional visualization only. The selected file is never submitted or read by a server. */
export default function LocalWallPreview({soundbar}:{soundbar:boolean}) {
  const fileInput=useRef<HTMLInputElement>(null);
  const [url,setUrl]=useState("");
  const [error,setError]=useState("");
  const [x,setX]=useState(50);
  const [y,setY]=useState(42);
  const [width,setWidth]=useState(42);
  useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
  function choose(file:File|undefined) {
    if(!file)return;
    setError("");
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>10*1024*1024) {
      setError("Choose a JPEG, PNG or WebP photo smaller than 10 MB.");return;
    }
    setUrl(URL.createObjectURL(file));setX(50);setY(42);setWidth(42);
  }
  const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(v,max));
  const move=(dx:number,dy:number)=>{setX(v=>clamp(v+dx,width/2,100-width/2));setY(v=>clamp(v+dy,10,90));};
  const resize=(delta:number)=>{const next=clamp(width+delta,20,65);setWidth(next);setX(v=>clamp(v,next/2,100-next/2));};
  const control="min-h-12 rounded-lg border border-slate-400 bg-white px-3 text-base font-semibold focus-visible:ring-2 focus-visible:ring-blue-500";
  return <details className="rounded-xl border border-slate-300 p-3">
    <summary className="min-h-11 cursor-pointer text-base font-bold text-slate-900">See it on my wall (optional)</summary>
    <p className="mb-3 text-base text-slate-700">Choose a photo of your wall to move a pretend TV on it. Your photo stays on this device and is not sent to us.</p>
    <label className="block text-base font-semibold">Choose wall photo<input className="mt-2 block w-full min-h-12 text-base file:mr-2 file:rounded-lg file:border-0 file:bg-blue-100 file:px-3 file:py-3 file:font-bold file:text-blue-900" ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>choose(e.target.files?.[0])}/></label>
    {error?<p role="alert" className="mt-2 text-base text-red-800">{error}</p>:null}
    {url?<div className="mt-3 space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-slate-300">
        <img src={url} alt="Your selected wall photo" className="block w-full" onError={()=>{setUrl("");setError("Could not open that photo. Try a different image.");}}/>
        <div aria-hidden="true" className="absolute pointer-events-none -translate-x-1/2 -translate-y-1/2" style={{left:x+"%",top:y+"%",width:width+"%"}}>
          <div className="aspect-video rounded-sm border-2 border-slate-950 bg-gradient-to-br from-slate-700 via-slate-800 to-slate-950 shadow-lg"/>
          {soundbar?<div className="mx-auto mt-1 h-1.5 w-2/3 rounded bg-slate-950"/>:null}
        </div>
      </div>
      <p className="text-base font-semibold">Move or resize the TV preview</p>
      <div className="grid grid-cols-2 gap-2">
        <button className={control} type="button" onClick={()=>move(-5,0)}>Move left</button>
        <button className={control} type="button" onClick={()=>move(5,0)}>Move right</button>
        <button className={control} type="button" onClick={()=>move(0,-5)}>Move up</button>
        <button className={control} type="button" onClick={()=>move(0,5)}>Move down</button>
        <button className={control} type="button" onClick={()=>resize(-5)}>Smaller TV</button>
        <button className={control} type="button" onClick={()=>resize(5)}>Larger TV</button>
      </div>
      <p role="status" className="sr-only">TV preview position {x} percent from left, {y} percent from top; size {width} percent of photo width.</p>
      <button type="button" className={control} onClick={()=>{setUrl("");setError("");if(fileInput.current)fileInput.current.value="";}}>Remove photo</button>
    </div>:null}
    <p className="mt-3 text-sm text-slate-600">Illustration only, not measurements or confirmation that installation is possible. You can choose to share the actual photo separately when requesting a quote.</p>
  </details>;
}
