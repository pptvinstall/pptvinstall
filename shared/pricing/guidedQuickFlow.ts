import type { EstimateTv } from "./photoEstimate";
import { guidedQuestions } from "./guidedQuote";
export type GuidedFields = Partial<Pick<EstimateTv,"size"|"location"|"wall"|"mount"|"wires"|"removal">>;
/** All five facts are explicitly written on the bundle choice. Size remains unanswered. */
export const standardMountOnly = {location:"standard",wall:"drywall",mount:"customer",wires:"visible",removal:"no"} as const;
/** Explicit one-TV quick choice provides every factual field; no invented exact size. */
export function quickStandardTv(size: "32-55" | "56-85"):EstimateTv { return {size,...standardMountOnly}; }
export function nextGuidedMissing(filled:number[],count:number):number {
  for(let i=0;i<count*guidedQuestions.length;i++)if(!filled.includes(i))return i;
  return -1;
}
/** Only called after explicit customer choice; never overwrite a conflicting fact. */
export function copySameTvSetup(tvs:EstimateTv[],answered:number[]):{tvs:EstimateTv[];answered:number[]}|null {
  const first=tvs[0], n=guidedQuestions.length;
  if(!first||tvs.length<2||!guidedQuestions.every((q,i)=>answered.includes(i)&&first[q.key]!=="unknown"))return null;
  for(let i=1;i<tvs.length;i++)for(let j=0;j<n;j++){
    const key=guidedQuestions[j]!.key;
    if(answered.includes(i*n+j)&&tvs[i]![key]!==first[key])return null;
    if(key==="size"&&tvs[i]!.exactInches!==undefined&&tvs[i]!.exactInches!==first.exactInches)return null;
  }
  return {tvs:tvs.map(()=>({...first})),answered:Array.from({length:tvs.length*n},(_,i)=>i)};
}
