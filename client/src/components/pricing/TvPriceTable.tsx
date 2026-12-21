import { priceReasons, tierPriceLabel, tvPriceTiers } from "@/data/tv-prices";

/** The size price list, read straight from tv-prices.ts. */
export default function TvPriceTable() {
  return (
    <div className="rounded-[28px] border border-slate-200 bg-white p-5 text-slate-900 shadow-sm md:p-7" data-testid="tv-price-table">
      <h3 className="text-xl font-extrabold">What it costs</h3>
      <p className="mt-1 text-sm text-slate-500">Labor with your own mount.</p>
      <table className="mt-4 w-full text-left text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-xs font-bold text-slate-500">
            <th scope="col" className="py-2 pr-2">TV size</th>
            <th scope="col" className="px-2 py-2 text-right">Drywall</th>
            <th scope="col" className="py-2 pl-2 text-right">Over drywall fireplace</th>
          </tr>
        </thead>
        <tbody>
          {tvPriceTiers.map((tier) => (
            <tr key={tier.range} className="border-b border-slate-100 last:border-0">
              <th scope="row" className="py-3 pr-2 font-semibold">{tier.label}</th>
              <td className="px-2 py-3 text-right text-base font-extrabold">{tierPriceLabel(tier, "standard")}</td>
              <td className="py-3 pl-2 text-right text-base font-extrabold">{tierPriceLabel(tier, "fireplace")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <div>
          <h4 className="text-sm font-bold">What's included</h4>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">
            {priceReasons.included.map((line) => <li key={line}>{line}</li>)}
          </ul>
        </div>
        <div>
          <h4 className="text-sm font-bold">Why some jobs cost more</h4>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-600">
            <li>{priceReasons.largeTv}</li>
            <li>{priceReasons.fireplace}</li>
            <li>{priceReasons.masonry}</li>
          </ul>
        </div>
      </div>
      <p className="mt-4 text-sm leading-6 text-slate-600">For TVs 86" and up, we check the model, weight and mount before we confirm your booking.</p>
    </div>
  );
}
