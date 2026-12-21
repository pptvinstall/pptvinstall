import { MAX_QUOTE_PHOTOS } from "./quote-photos";

export function validPhotoReviewRequest(input: unknown): boolean {
  if (!input || typeof input !== "object") return false;
  const r = input as Record<string, unknown>;
  const bounded = (value: unknown, min: number, max: number) => typeof value === "string" && value.trim().length >= min && value.length <= max;
  if (r.requestKind !== "photo_review" || !bounded(r.name, 1, 100) || !bounded(r.phone, 10, 30) || !bounded(r.quoteSummary, 1, 1500)) return false;
  if (typeof r.zipCode !== "string" || !/^\d{5}$/.test(r.zipCode)) return false;
  const digits = (r.phone as string).replace(/\D/g, "");
  if (!(digits.length === 10 || (digits.length === 11 && digits.startsWith("1")))) return false;
  return Array.isArray(r.photos) && r.photos.length > 0 && r.photos.length <= MAX_QUOTE_PHOTOS && r.photos.every(photo => photo && typeof photo === "object" && typeof photo.data === "string" && /^data:image\/(jpeg|png|webp);base64,/i.test(photo.data));
}
