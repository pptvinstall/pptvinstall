export const MAX_QUOTE_PHOTOS = 4;
export const JOB_PHOTO_OPTIONS = [
  { key: "job", label: "Wall or fireplace" },
  { key: "job-tv", label: "TV or model sticker" },
  { key: "job-outlet", label: "Nearest outlet or cable path" },
] as const;

export function activeQuotePhotos(photos: Record<string, string>, tvIds: readonly string[]) {
  const keys = new Set<string>([...tvIds, ...JOB_PHOTO_OPTIONS.map(({ key }) => key)]);
  return Object.fromEntries(Object.entries(photos).filter(([key]) => keys.has(key)));
}

export function attachQuotePhoto(photos: Record<string, string>, key: string, photo: string | null) {
  const { [key]: previous, ...rest } = photos;
  if (!photo) return rest;
  if (!previous && Object.keys(rest).length >= MAX_QUOTE_PHOTOS) return photos;
  return { ...rest, [key]: photo };
}

export function quotePhotoAttachments(photos: Record<string, string>, tvIds: readonly string[]) {
  return Object.entries(activeQuotePhotos(photos, tvIds)).slice(0, MAX_QUOTE_PHOTOS).map(([key, data]) => {
    const index = tvIds.indexOf(key);
    const label = index >= 0 ? `TV ${index + 1} model sticker` : JOB_PHOTO_OPTIONS.find((option) => option.key === key)?.label || "Job photo";
    return { label, data };
  });
}
