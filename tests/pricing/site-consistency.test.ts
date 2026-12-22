import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildAugmentedQuote, buildDisplayFlags, createDefaultStandaloneServices, lineReason, quoteDisplayState, quoteHasUnpricedLines } from "../../client/src/components/ui/quote-tool/shared";
import { calculateQuote, createDefaultQuoteFormState, createDefaultTVConfig, type TVConfig } from "../../client/src/lib/quote-calculator";
import { calculateRoughEstimate, createInitialQuickDetails, directBookingNeedsQuote, estimateLabel } from "../../client/src/pages/booking/shared";
import { bookingNeedsReview } from "../../shared/booking-review";
import { applyPackageToFormState, packagesForFormState } from "../../shared/pricing/formState";

const tv = (change: Partial<TVConfig> = {}): TVConfig => ({ ...createDefaultTVConfig(), size: "56+", sizeChoice: "56-85", ...change });
const form = (tvs: TVConfig[], change = {}) => ({ ...createDefaultQuoteFormState(), tvs, zipCode: "30034", ...change });
const none = createDefaultStandaloneServices();

test("the install line never says 'Customer's Mount'; the note under the TV says whose mount it is", () => {
  const ours = calculateQuote(form([tv({ hasMount: false, mountType: "fullMotion" })])).groups[0]!;
  assert.equal(ours.items[0]!.name, "Standard TV Mounting");
  assert.match(ours.subtitle ?? "", /Full Motion mount/i);
  assert.match(calculateQuote(form([tv()])).groups[0]!.subtitle ?? "", /Customer mount/i);
});

test("every price combination adds up, and a package always matches the quote it leads to", () => {
  let checked = 0;
  for (const wallType of ["drywall", "brick", "highrise"] as const)
    for (const location of ["standard", "fireplace"] as const)
      for (const hasMount of [true, false])
        for (const wireConcealment of [true, false])
          for (const unmounting of [true, false])
            for (const extra of [{}, { soundbar: true }, { soundbar: true, soundbarExistingTv: true }, { soundbarWall: true }, { doorbell: true }])
              for (const sharedUnmountCount of [0, 2]) {
                const standalone = { ...none, sharedUnmountCount };
                const state = form([tv({ wallType, location, hasMount, mountType: hasMount ? null : "tilting", wireConcealment, unmounting }), tv({ size: "32-55", sizeChoice: null })], extra);
                const quote = buildAugmentedQuote(calculateQuote(state), standalone);
                const lines = quote.groups.flatMap((group) => group.items).reduce((sum, item) => sum + item.lineTotal, 0);
                assert.equal(lines - quote.discount, quote.total);
                for (const group of quote.groups) assert.equal(group.items.reduce((sum, item) => sum + item.lineTotal, 0), group.subtotal, group.title);
                for (const pkg of packagesForFormState(state, standalone)) {
                  const next = buildAugmentedQuote(calculateQuote(applyPackageToFormState(state, pkg.id)), standalone);
                  assert.equal(pkg.totalCents, next.total * 100, `${pkg.id} ${JSON.stringify(extra)}`);
                }
                checked += 1;
              }
  assert.equal(checked, 480);
});

test("a brick wall outlet is checked with a photo everywhere, not booked as final", () => {
  const quote = calculateQuote(form([tv({ wallType: "brick", wireConcealment: true })]));
  assert.equal(quote.total, 250);
  assert.equal(quoteDisplayState(quote), "partial");
  assert.equal(quoteHasUnpricedLines(quote), false);
  const quick = { ...createInitialQuickDetails(), concealment: true };
  for (const change of [{ brick: true }, { fireplace: true }]) {
    assert.match(directBookingNeedsQuote({ ...quick, ...change }) ?? "", /photo/);
    assert.equal(bookingNeedsReview(JSON.stringify({ source: "direct_booking", quickDetails: { ...quick, ...change } })), true);
  }
  assert.equal(directBookingNeedsQuote(quick), null);
  assert.equal(packagesForFormState(form([tv({ wallType: "brick" })])).some((pkg) => pkg.id === "clean"), false);
});

test("a quick estimate never starts below the real starting price", () => {
  const estimate = (change: object) => calculateRoughEstimate(false, "mount_one", { ...createInitialQuickDetails(), ...change })!;
  assert.deepEqual(estimate({ fireplace: true }), { low: 200, high: 200 });
  assert.equal(estimateLabel(estimate({ fireplace: true })), "$200");
  assert.deepEqual(estimate({ concealment: true }), { low: 200, high: 200 });
  assert.equal(estimateLabel(estimate({ mountProvided: true })), "$130–$180");
  assert.deepEqual(estimate({ tvCount: 3, fireplace: true }), { low: 400, high: 600 });
});

test("a brick fireplace note stays about the brick, and hidden wires get their own note", () => {
  const brick = buildDisplayFlags(calculateQuote(form([tv({ wallType: "brick", location: "fireplace" })])).flags);
  assert.ok(brick.some((flag) => /brick\/stone fireplace mounting starts at \$200/.test(flag)));
  assert.ok(!brick.some((flag) => /wires/i.test(flag)));
  const wires = buildDisplayFlags(calculateQuote(form([tv({ location: "fireplace", wireConcealment: true })])).flags);
  assert.ok(wires.some((flag) => /hide wires above a fireplace/.test(flag)));
});

test("pages agree on hours, and take-downs go to the quote tool because quick booking can't book them", () => {
  for (const file of ["faq.ts", "service-pages.ts", "city-pages.ts"]) assert.doesNotMatch(readFileSync(`client/src/data/${file}`, "utf8"), /after 5:30/);
  assert.match(readFileSync("client/src/pages/services.tsx", "utf8"), /TV Removal[\s\S]*quoteOnly: true,\n  },\n\];/);
});

test("taking down a TV includes the old mount, and nothing promises hole patching", () => {
  for (const file of ["client/src/data/faq.ts", "client/src/data/service-pages.ts", "client/src/pages/services.tsx", "client/src/data/pricing-data.ts", "client/src/data/city-pages.ts"]) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /can also patch|ready for patching|mount removal can be added|mount off the wall can be added/i, file);
  }
  for (const name of ["TV Unmounting", "TV Unmounting / Removal", "Unmount existing TV(s) before install", "Previous-home TV unmounting"]) {
    assert.match(lineReason(name) ?? "", /old mount off the wall\. We don't patch/, name);
  }
});
