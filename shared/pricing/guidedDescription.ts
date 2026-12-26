import type { EstimateTv } from "./photoEstimate";
import { MAX_ESTIMATE_TVS } from "./photoEstimate";

type TvFacts = Partial<EstimateTv>;
export type DescriptionExtraction = { count: number | null; tvs: TvFacts[]; zipCode: string; warnings: string[]; extraReview: boolean };
const words: Record<string, number> = { one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8 };
const number = (value: string) => Number(value) || words[value];
const sizeBand = (n: number): EstimateTv["size"] | undefined => n>=32&&n<=55?"32-55":n<=85&&n>=56?"56-85":n<=90&&n>=86?"86-90":n<=98&&n>=91?"91-98":n>=99&&n<=120?"99+":undefined;
const one = <T>(values: T[]): T|undefined => Array.from(new Set(values)).length===1?values[0]:undefined;

function extractTvFacts(part: string): TvFacts {
  const facts: TvFacts={};
  // A shared or speculative trailing clause cannot be attributed safely to
  // this one television. Leave those answers open for explicit confirmation.
  part=part.split(/\b(?:both|each|all of them|not sure|maybe|might|probably|i think)\b/)[0]??"";
  const sizes=Array.from(part.matchAll(/\b(\d{2,3})\s*(?:-?\s*inch(?:es)?\b|["”])/g)).map(m=>Number(m[1]));
  const inches=one(sizes);
  if(inches!==undefined && sizeBand(inches)) { facts.size=sizeBand(inches); facts.exactInches=inches; }

  const locations: EstimateTv["location"][]=[];
  if(/(?:above|over)\s+(?:the\s+|a\s+)?fireplace/.test(part))locations.push("fireplace");
  if(/\b(?:standard|regular|normal)\s+(?:(?:drywall|brick|stone)\s+)?wall\b|\bnot\s+(?:above|over)\s+(?:the\s+|a\s+)?fireplace\b/.test(part))locations.push("standard");
  // A drywall wall alone does not imply standard placement.
  if(locations.length===1)facts.location=locations[0];
  const walls: EstimateTv["wall"][]=[];
  if(/\bdrywall\b/.test(part))walls.push("drywall");
  if(/\b(?:brick|stone|masonry)\b/.test(part))walls.push("brick");
  if(/\b(?:steel studs?|high[- ]rise)\b/.test(part))walls.push("highrise");
  if(one(walls))facts.wall=one(walls);

  const mountFacts: EstimateTv["mount"][]=[];
  const own=/\b(?:i|we)\s+(?:already\s+)?(?:have|own)\s+(?:an?\s+|the\s+|my\s+|our\s+)?(?:own\s+|existing\s+|compatible\s+)?(?:tv\s+)?mounts?\b|\b(?:my|our|own|customer[- ]provided)\s+(?:own\s+)?mounts?\b|\b(?:already have|have a compatible)\s+(?:a\s+)?mounts?\b/.test(part);
  if(own && !/\b(?:do not|don't|no)\s+have\b/.test(part))mountFacts.push("customer");
  if(/\b(?:need|supply|bring|buy|provide)\b.{0,40}\bfixed\s+mount\b/.test(part))mountFacts.push("fixed");
  if(/\b(?:need|supply|bring|buy|provide)\b.{0,40}\btilt(?:ing)?\s+mount\b/.test(part))mountFacts.push("tilting");
  if(/\b(?:need|supply|bring|buy|provide)\b.{0,40}\b(?:full[- ]motion|swivel|articulating)\s+mount\b/.test(part))mountFacts.push("fullMotion");
  if(one(mountFacts))facts.mount=one(mountFacts);
  const wires: EstimateTv["wires"][]=[];
  if(/\b(?:no wire hiding|no concealment|no hidden wires|leave (?:the )?(?:wires|cords) visible)\b/.test(part))wires.push("visible");
  if(/\b(?:i|we)\s+(?:already\s+)?(?:have|own)\s+(?:(?:a|the|my|our|our own)\s+)?(?:cord|cable)\s+cover\b|\b(?:my|our|customer[- ]supplied|customer[- ]provided)\s+(?:own\s+)?(?:cord|cable)\s+cover\b/.test(part)&&!/\b(?:do not|don.t|no)\s+have\b/.test(part))wires.push("cover");
  if(/\b(?:new|add|install)\s+(?:an?\s+)?(?:electrical\s+)?outlet\b/.test(part)) {
    const near=/\b(?:within|about|around)\s+(?:1\s*(?:-|to|–)\s*2|one\s*(?:to|-|–)\s*two|2|two)\s*(?:feet|foot|ft)\b/.test(part);
    const far=/\b(?:more than|over|farther than)\s+(?:2|two)\s*(?:feet|foot|ft)\b/.test(part);
    wires.push(near&&!far?"outlet-near":far&&!near?"outlet-far":"outlet-unknown");
  }
  if(one(wires))facts.wires=one(wires);
  // "Hide wires" is not equivalent to a new electrical outlet: ask.
  const removals: EstimateTv["removal"][]=[];
  if(/\b(?:remove|take down|unmount|replace)\s+(?:the\s+|an?\s+|my\s+)?(?:old|existing|current)\s+tv\b/.test(part))removals.push("yes");
  if(/\b(?:no removal|empty wall|no old tv|nothing to remove)\b/.test(part))removals.push("no");
  if(one(removals))facts.removal=one(removals);
  return facts;
}

export function extractGuidedDescription(raw: string): DescriptionExtraction {
  const text=raw.trim().slice(0,1500).toLowerCase();
  const warnings: string[]=[];
  const zipMatches=Array.from(text.matchAll(/\b(?:zip(?: code)?\s*[:=]?\s*|in\s+)(\d{5})\b/g)).map(m=>m[1]!);
  const zipCode=one(zipMatches)??"";
  if(zipMatches.length&&!zipCode)warnings.push("More than one ZIP was found. Please confirm the installation ZIP.");
  const countMatches=Array.from(text.matchAll(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight)\s+(?:\d{2,3}\s*(?:-?\s*inch(?:es)?|["”])\s+)?(?:tvs|televisions)\b/g)).map(m=>number(m[1]!));
  let count=one(countMatches)??null;
  if(countMatches.length && count===null)warnings.push("Different TV counts were mentioned. Please confirm the count.");
  const sizeMatches=Array.from(text.matchAll(/\b(\d{2,3})\s*(?:-?\s*inch(?:es)?\b|["”])/g));
  // Separate explicit TV clauses by the next size label only when each clause
  // clearly references a TV; never copy one TV's details onto another.
  const segments=text.split(/(?:[,;\n]+|\band\b)\s*(?=(?:a\s+|another\s+|the\s+)?\d{2,3}\s*(?:-?\s*inch(?:es)?\b|["”])\s+(?:tv|television)\b)/);
  const separate=segments.length>1 && segments.every(part=>/\b(?:tv|television)\b/.test(part)) && segments.every(part=>extractTvFacts(part).exactInches!==undefined);
  if(count===null && !countMatches.length) {
    if(separate) count=segments.length;
    else if(sizeMatches.length===1 && /\b(?:tv|television)\b/.test(text) && !/\b(?:tvs|televisions|multiple|both|another)\b/.test(text))count=1;
    else if(/\b(?:a|one|my)\s+(?:tv|television)\b/.test(text) && !/\b(?:tvs|televisions|multiple|both|another)\b/.test(text))count=1;
  }
  const countNeedsReview=count!==null&&(count<1||count>MAX_ESTIMATE_TVS);
  if(countNeedsReview){count=null;warnings.push("Confirm the count. More than eight TVs need custom review.");}
  let tvs:TvFacts[]=[];
  if(count===1 && !separate && sizeMatches.length<=1) tvs=[extractTvFacts(text)];
  else if(count!==null && separate && segments.length===count) tvs=segments.map(extractTvFacts);
  else if(count!==null) {
    // Explicit repeated size can be shared, but no other job facts are copied.
    const homogeneous=text.match(/\b(?:\d{1,2}|one|two|three|four|five|six|seven|eight)\s+(\d{2,3})\s*(?:-?\s*inch(?:es)?\b|["”])\s+(?:tvs|televisions)\b/);
    const inches=homogeneous?Number(homogeneous[1]):undefined;
    tvs=Array.from({length:count},()=>inches!==undefined&&sizeBand(inches)?{size:sizeBand(inches),exactInches:inches}:{});
    warnings.push("Please confirm the details for each TV; we do not copy shared or ambiguous details automatically.");
  }
  const coverRequested=/\b(?:cord|cable)\s+cover\b|\braceway\b/.test(text); if(coverRequested)warnings.push("PPTV does not provide cord covers. If you already have one, tell us; installation needs review.");
  const extraReview=countNeedsReview||coverRequested||/\b(?:soundbar|shelves|shelf|camera|thermostat|doorbell|projector|ceiling|outdoor|concrete|mantle|mantel|recessed|remount|hdmi|network|electrical panel|new circuit|furniture|repair|patch)\b/.test(text);
  if(extraReview)warnings.push("Some extra work needs technician review and is not priced by this guided estimate.");
  return {count,tvs,zipCode,warnings,extraReview};
}
