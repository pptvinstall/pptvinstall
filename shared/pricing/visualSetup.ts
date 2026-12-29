import { guidedQuestions, type buildGuidedEstimate } from "./guidedQuote";
import type { EstimateTv } from "./photoEstimate";

export function visualNextChoice(tv:EstimateTv,answered:number[],index:number,value:string) {
  const question=guidedQuestions[index];
  if(!question||!question.options.some(option=>option[0]===value)) return null;
  const nextTv={...tv,[question.key]:value,...(question.key==="size"?{exactInches:undefined}:{})};
  const nextAnswered=Array.from(new Set([...answered,index]));
  const missing=guidedQuestions.findIndex((_,i)=>!nextAnswered.includes(i));
  return {tv:nextTv,answered:nextAnswered,cursor:missing>=0?missing:guidedQuestions.length};
}
export function visualNextAction(answered:number[],result:ReturnType<typeof buildGuidedEstimate>|null,soundbar:boolean) {
  if(!result||!guidedQuestions.every((_,i)=>answered.includes(i)))return null;
  return result.canReviewBooking&&!soundbar?"booking":"review";
}
