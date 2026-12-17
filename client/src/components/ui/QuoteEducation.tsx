import { Card, CardContent } from "@/components/ui/card";
import MountGuide from "@/components/pricing/MountGuide";
import { Camera, ScanSearch, ShieldCheck, Speaker, Wrench } from "lucide-react";

const trustCards = [
  {
    title: "Bring your mount or let us supply one",
    icon: ShieldCheck,
    description: "Already have the right mount? Great. Need one? We can bring one and match it to your TV size.",
  },
  {
    title: "Drywall is simpler than brick or fireplace work",
    icon: Wrench,
    description: "Standard drywall jobs are the easiest to price instantly. Brick, stone, steel stud, and fireplace installs may need a quick confirmation.",
  },
  {
    title: "Wire concealment depends on outlet location",
    icon: ScanSearch,
    description: "For standard installs, the cleanest pricing assumes an outlet is already close to where the TV will sit. If the outlet is farther away, we may need to confirm extra work.",
  },
  {
    title: "Photos make tricky installs easier to quote",
    icon: Camera,
    description: "A quick photo of the wall, fireplace, and nearest outlet helps us confirm soundbar placement, masonry drilling, and fireplace wire paths before booking.",
  },
  {
    title: "Soundbar and add-on setup can be bundled in",
    icon: Speaker,
    description: "Soundbars, cameras, doorbells, troubleshooting, and device setup can all be folded into the same visit so your whole setup works together.",
  },
];

export function QuoteEducation() {
  return (
    <section className="space-y-8">
      <div className="text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Mount Guide</p>
        <h2 className="mt-2 text-3xl font-extrabold text-slate-900 md:text-4xl">Which mount do I need?</h2>
        <p className="mx-auto mt-3 max-w-3xl text-sm leading-7 text-slate-600 md:text-base">
          Already have a mount? Great, you can skip this. If not, pick by how you watch TV.
        </p>
      </div>

      <MountGuide />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {trustCards.map((card) => (
          <Card key={card.title} className="rounded-[28px] border-slate-200 bg-slate-50 shadow-sm">
            <CardContent className="space-y-3 p-5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-sm">
                <card.icon className="h-5 w-5" />
              </div>
              <h3 className="text-base font-bold text-slate-900">{card.title}</h3>
              <p className="text-sm leading-6 text-slate-600">{card.description}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
