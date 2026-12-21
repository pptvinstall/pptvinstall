import assert from "node:assert/strict";
import test from "node:test";
import { validPhotoReviewRequest } from "../../shared/photo-review-request.ts";
const base = { requestKind: "photo_review", name: "Example", phone: "4045550100", zipCode: "30301", quoteSummary: "Mount a TV", photos: [{ label: "Wall", data: "data:image/jpeg;base64,YQ==" }] };
test("photo-first review can request a price without a fabricated total", () => {
  assert.equal(validPhotoReviewRequest(base), true);
  assert.equal(validPhotoReviewRequest({ ...base, photos: [] }), false);
  assert.equal(validPhotoReviewRequest({ ...base, photos: Array(5).fill(base.photos[0]) }), false);
  assert.equal(validPhotoReviewRequest({ ...base, phone: "bad" }), false);
  assert.equal(validPhotoReviewRequest({ ...base, zipCode: "123" }), false);
  assert.equal(validPhotoReviewRequest({ ...base, quoteSummary: "" }), false);
});
