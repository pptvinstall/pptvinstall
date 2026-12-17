import { Star } from "lucide-react";
import { repeatCustomerReview } from "@/data/reviews";
import { GOOGLE_REVIEWS_URL, GOOGLE_REVIEW_COUNT } from "@/lib/business";

/** One real review from a customer who came back, with a link to the rest. */
export default function ReviewCard() {
  return (
    <figure className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm" data-testid="review-card">
      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <span className="flex text-amber-500" aria-label="5 out of 5 stars">{[0, 1, 2, 3, 4].map((star) => <Star key={star} className="h-4 w-4 fill-current" />)}</span>
        Repeat customer
      </div>
      <blockquote className="mt-2 text-sm leading-6 text-slate-700">“{repeatCustomerReview.quote}”</blockquote>
      <figcaption className="mt-2 text-sm text-slate-500">
        {repeatCustomerReview.name} · <a href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-600">Read all {GOOGLE_REVIEW_COUNT} Google reviews</a>
      </figcaption>
    </figure>
  );
}
