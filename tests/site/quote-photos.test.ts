import assert from "node:assert/strict";
import { test } from "node:test";
import { activeQuotePhotos, attachQuotePhoto, quotePhotoAttachments, MAX_QUOTE_PHOTOS } from "../../shared/quote-photos.ts";

test("photos carry useful labels and do not include a removed TV", () => {
  const photos = { old: "old", "tv-2": "label", job: "wall", "job-tv": "tv", "job-outlet": "outlet" };
  assert.deepEqual(quotePhotoAttachments(photos, ["tv-2"]).map(x => x.label), ["TV 1 model sticker", "Wall or fireplace", "TV or model sticker", "Nearest outlet or cable path"]);
  assert.equal(activeQuotePhotos(photos, ["tv-2"]).old, undefined);
});

test("a fifth photo cannot silently replace an existing attachment", () => {
  const photos = { a: "1", b: "2", c: "3", d: "4" };
  assert.equal(Object.keys(attachQuotePhoto(photos, "e", "5")).length, MAX_QUOTE_PHOTOS);
  assert.equal(attachQuotePhoto(photos, "a", "replacement").a, "replacement");
  const removed = attachQuotePhoto(photos, "a", null);
  assert.equal(attachQuotePhoto(removed, "e", "5").e, "5");
});
