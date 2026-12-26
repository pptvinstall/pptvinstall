import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { listIndexablePaths } from "../../client/src/lib/page-metadata";
import { applyPageBody } from "../../server/pageBody";

const template = readFileSync(new URL("../../client/index.html", import.meta.url), "utf8");
const root = (html: string) => html.slice(html.indexOf('<div id="root">'), html.indexOf("<noscript>"));
const heading = (html: string) => root(html).match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1];

test("every page Google should index has its own heading and words", () => {
  const headings = new Map<string, string>();
  const bodies = new Set<string>();
  for (const path of listIndexablePaths()) {
    const html = applyPageBody(template, path);
    const title = heading(html);
    assert.ok(title, `${path} has a heading`);
    assert.equal(headings.has(title), false, `${path} shares a heading with ${headings.get(title)}`);
    headings.set(title, path);
    bodies.add(root(html));
    assert.equal((root(html).match(/<h1/g) ?? []).length, 1, path);
    assert.match(html, /<script type="module"/, path);
    assert.doesNotMatch(root(html), /undefined|\[object|NaN/, path);
  }
  assert.equal(bodies.size, listIndexablePaths().length);
});

test("the Decatur page talks about Decatur, with prices intact", () => {
  const html = root(applyPageBody(template, "/areas/decatur/"));
  assert.match(html, /Decatur, GA/);
  assert.match(html, /Oakhurst/);
  assert.match(html, /start at \$200/);
});

test("the homepage is unchanged", () => {
  assert.equal(applyPageBody(template, "/"), template);
});

test("owner, customer and missing pages don't repeat the homepage", () => {
  for (const path of ["/admin", "/q/private-token", "/areas/nowhere", "/nope"]) {
    const html = root(applyPageBody(template, path));
    assert.equal(heading(html), undefined, path);
    assert.doesNotMatch(html, /private-token/);
  }
});

test("payment page fallback provides real cash, Zelle and Venmo instructions without JavaScript", () => {
  const html = root(applyPageBody(template, "/pay"));
  assert.match(html, /Pay for your installation/);
  assert.match(html, /https:\/\/venmo\.com\/u\/PPTVInstall/);
  assert.match(html, /\/images\/venmo-pptvinstall-qr-v1\.png/);
  assert.match(html, /supports business payments/);
  assert.match(html, /Cash/);
  assert.match(html, /Justin Woodard/);
  assert.match(html, /\/images\/zelle-pptvinstall-owner-qr-v1\.png/);
  assert.match(html, /Zelle lookup: 404-702-4748/);
  assert.match(html, /Personal Apple Cash accounts are not for commercial payments/);
});
