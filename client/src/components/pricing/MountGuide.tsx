import MountDiagram, { type MountKind } from "@/components/pricing/MountDiagram";
import { formatPrice, pricingData } from "@/data/pricing-data";

const mounts: Array<{ kind: MountKind; title: string; does: string; bestFor: string; price: string }> = [
  { kind: "fixed", title: "Fixed", does: "Holds the TV flat and close to the wall. It doesn't move.", bestFor: "TVs at eye level that you watch straight on.", price: `From ${formatPrice(pricingData.tvMounts.fixedSmall.price)}` },
  { kind: "tilting", title: "Tilt", does: "Tips the screen down or up a little.", bestFor: "TVs mounted higher than eye level, or rooms with window glare.", price: `From ${formatPrice(pricingData.tvMounts.tiltingSmall.price)}` },
  { kind: "fullMotion", title: "Full-motion", does: "Pulls out from the wall and turns left or right.", bestFor: "Corners, open rooms, or watching from more than one spot.", price: `From ${formatPrice(pricingData.tvMounts.fullMotionSmall.price)}` },
  { kind: "heavyDuty", title: "Heavy-duty", does: "A stronger mount made for big, heavy TVs.", bestFor: "TVs 86\" and up. We match it to your TV's weight.", price: `From ${formatPrice(pricingData.tvMounts.heavyDuty.price)}` },
  { kind: "pullDown", title: "Pull-down", does: "Lowers the TV from above a fireplace to eye level.", bestFor: "Fireplace TVs that sit too high to watch comfortably.", price: "Custom quote" },
];

export default function MountGuide() {
  return (
    <div data-testid="mount-guide">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {mounts.map((mount) => (
          <div key={mount.kind} className="rounded-[28px] border border-slate-200 bg-white p-5 shadow-sm">
            <MountDiagram kind={mount.kind} className="mx-auto h-32 w-full" />
            <h3 className="mt-3 text-lg font-bold text-slate-900">{mount.title}</h3>
            <p className="text-sm font-bold text-blue-600">{mount.price}</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">{mount.does}</p>
            <p className="mt-2 text-sm leading-6 text-slate-600"><span className="font-semibold text-slate-900">Best for:</span> {mount.bestFor}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm leading-6 text-slate-600">
        Mount prices are added to the install price. Fixed and full-motion mounts cost a little more for TVs over 55". For TVs 86" and up, we check your model and weight before we confirm the mount and its price.
      </p>
    </div>
  );
}
