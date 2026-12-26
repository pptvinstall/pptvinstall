import { guidedBookingForm, guidedQuoteSchema, guidedScopeSummary } from "@shared/pricing/guidedQuote";
import { calculateQuote } from "../../client/src/lib/quote-calculator";
import { createWebsiteQuoteSnapshot } from "@shared/pricing/websiteSnapshot";

/** The browser's displayed total and snapshot are not authority for a guided booking. */
export function canonicalGuidedBooking(scope:unknown, zip:string, shownTotal:unknown, now:Date) {
  const parsed=guidedQuoteSchema.safeParse(scope);
  if(!parsed.success||parsed.data.zipCode!==zip)return null;
  const form=guidedBookingForm(parsed.data);
  if(!form)return null;
  const quote=calculateQuote(form);
  if(quote.requiresReview||quote.flags.length||quote.total<=0||typeof shownTotal!=="string"||!/^\d+(?:\.\d{1,2})?$/.test(shownTotal)||Math.round(Number(shownTotal)*100)!==Math.round(quote.total*100))return null;
  const summary=guidedScopeSummary(parsed.data);
  const quoteSnapshot=createWebsiteQuoteSnapshot({form,groups:quote.groups,subtotal:quote.subtotal,discount:quote.discount,total:quote.total,flags:quote.flags,requiresReview:false,reviewReasons:[],promoCode:null,pricingSource:"guided:catalog",createdAt:now.toISOString()});
  return {total:String(quote.total),breakdown:JSON.stringify({source:"guided_quote",guidedScope:parsed.data,quoteSummary:summary,quoteGroups:quote.groups,quoteFlags:quote.flags,requiresReview:false,reviewReasons:[],quoteSnapshot})};
}
