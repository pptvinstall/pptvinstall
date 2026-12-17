import { formatPrice, pricingData } from "@/data/pricing-data";

const options = [
  { title: "Basic cable cleanup", price: "Included", text: "We tie and tuck the cords so they look neat. You can still see them." },
  { title: "Cable cover on the wall", price: "Custom quote", text: "A slim plastic cover on the outside of the wall hides the cords. You see the cover, not the cords." },
  { title: "Outlet behind the TV", price: formatPrice(pricingData.wireConcealment.standard.price), text: "We add a power outlet behind the TV, so no cords hang down. This is the cleanest look." },
];

export default function CableGuide() {
  return (
    <div className="grid gap-3 sm:grid-cols-3" data-testid="cable-guide">
      {options.map((option) => (
        <div key={option.title} className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="font-bold text-slate-900">{option.title}</p>
          <p className="text-sm font-bold text-blue-600">{option.price}</p>
          <p className="mt-1 text-sm leading-6 text-slate-600">{option.text}</p>
        </div>
      ))}
    </div>
  );
}
