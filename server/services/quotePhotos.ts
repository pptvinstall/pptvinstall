import { normalizeImage } from "../jobos/media/images";

import { MAX_QUOTE_PHOTOS } from "../../shared/quote-photos";
export { MAX_QUOTE_PHOTOS };
export type QuotePhotoAttachment = { filename: string; content: Buffer; contentType: "image/jpeg" };

/** Turns the photos sent with a quote request into safe email attachments. Never throws. */
export async function quotePhotos(input: unknown): Promise<{ attachments: QuotePhotoAttachment[]; failed: number }> {
  if (!Array.isArray(input)) return { attachments: [], failed: 0 };
  const attachments: QuotePhotoAttachment[] = [];
  let failed = Math.max(0, input.length - MAX_QUOTE_PHOTOS);
  for (const photo of input.slice(0, MAX_QUOTE_PHOTOS)) {
    const { label, data } = (photo ?? {}) as { label?: unknown; data?: unknown };
    try {
      const base64 = typeof data === "string" ? data.replace(/^data:image\/[a-z]+;base64,/i, "") : "";
      const image = await normalizeImage(Buffer.from(base64, "base64"));
      const name = String(label ?? "photo").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "photo";
      attachments.push({ filename: `${attachments.length + 1}-${name}.jpg`, content: image.data, contentType: "image/jpeg" });
    } catch {
      failed += 1;
    }
  }
  return { attachments, failed };
}
