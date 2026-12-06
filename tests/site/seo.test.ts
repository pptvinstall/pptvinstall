import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { cityPages } from "../../client/src/data/city-pages.ts";
import { pricingData } from "../../client/src/data/pricing-data.ts";
import { getServiceBySlug, servicePages } from "../../client/src/data/service-pages.ts";
import { getPageMetadata, listIndexablePaths } from "../../client/src/lib/page-metadata.ts";
import { adsConfig, adsConversion, CONVERSION_MAP } from "../../client/src/lib/ads.ts";

const sitemap = readFileSync(new URL("../../client/public/sitemap.xml", import.meta.url), "utf8");

test("sitemap lists exactly the pages Google should index", () => {
  const inSitemap = [...sitemap.matchAll(/<loc>https:\/\/pptvinstall\.com([^<]*)<\/loc>/g)].map((m) => m[1] || "/");
  assert.deepEqual([...inSitemap].sort(), [...listIndexablePaths()].sort());
  for (const path of inSitemap) {
    assert.equal(getPageMetadata(path, path.startsWith("/areas/") ? cityPages.find((c) => `/areas/${c.slug}` === path) : undefined).robots, "index, follow", path);
  }
  for (const privatePath of ["/dashboard", "/admin", "/confirmation", "/q/", "/deals"]) {
    assert.ok(!sitemap.includes(`pptvinstall.com${privatePath}<`), privatePath);
  }
});

test("each service page has its own title, description and canonical", () => {
  const titles = new Set<string>();
  for (const service of servicePages) {
    const metadata = getPageMetadata(`/services/${service.slug}`);
    assert.equal(metadata.known, true);
    assert.equal(metadata.robots, "index, follow");
    assert.equal(metadata.canonical, `https://pptvinstall.com/services/${service.slug}`);
    assert.ok(metadata.description.length <= 170, `${service.slug} description is too long for Google`);
    titles.add(metadata.title);
  }
  assert.equal(titles.size, servicePages.length);
  assert.equal(getPageMetadata("/services/not-a-service").known, false);
  assert.equal(getServiceBySlug("not-a-service"), undefined);
});

test("service pages never show a price below the owner's floors", () => {
  assert.equal(getServiceBySlug("tv-mounting")!.startingPrice, pricingData.tvMounting.standard.price);
  assert.ok(getServiceBySlug("tv-mounting")!.startingPrice! >= 100);
  assert.ok(getServiceBySlug("fireplace-tv-mounting")!.startingPrice! >= 200);
  for (const service of servicePages) {
    const text = JSON.stringify(service);
    for (const match of text.matchAll(/(?:starts? at|from) \$(\d+)/gi)) {
      assert.ok(Number(match[1]) >= 30, `${service.slug}: ${match[0]}`);
    }
    if (/mount/i.test(service.slug) && service.slug !== "tv-dismount-remount") {
      assert.ok(service.startingPrice! >= 100, service.slug);
    }
  }
});

test("service and city pages avoid claims the marketing rules forbid", () => {
  const banned = [/\binsured\b/i, /\blicensed\b/i, /24\/7/, /guarantee/i, /100%/, /same[- ]day service/i, /\bemergency\b/i, /\bwarranty\b/i];
  for (const page of [...servicePages, ...cityPages]) {
    const text = JSON.stringify(page);
    for (const pattern of banned) assert.ok(!pattern.test(text), `${page.slug} matches ${pattern}`);
  }
});

test("ads tracking is off until account IDs are set", () => {
  assert.equal(adsConfig.googleAdsId, "");
  assert.equal(adsConfig.metaPixelId, "");
  assert.doesNotThrow(() => adsConversion("booking_submitted", { reference: "42" }));
});

test("bookings, calls, texts and contact forms are the ad conversions", () => {
  assert.deepEqual(Object.keys(CONVERSION_MAP).sort(), ["booking_submitted", "contact_form_submitted", "phone_clicked", "text_clicked"]);
  assert.equal(CONVERSION_MAP.booking_submitted.meta, "Schedule");
  assert.equal(CONVERSION_MAP.phone_clicked.google, "call");
  assert.equal(CONVERSION_MAP.booking_status_unverified, undefined, "an unverified booking must not count as a conversion");
});
