import { useState } from "react";
import { Camera, Loader2, X } from "lucide-react";

const MAX_EDGE = 1600;

/** Shrinks a phone photo in the browser so it sends fast, even on a weak signal. */
async function shrinkPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.75);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function PhotoPicker({ id, label, photo, onChange, limitReached = false }: { id: string; label: string; photo?: string; limitReached?: boolean; onChange: (photo: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (photo) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-green-200 bg-green-50 p-3">
        <img src={photo} alt={label} className="h-16 w-16 rounded-xl object-cover" />
        <p className="flex-1 text-sm font-semibold text-green-900">{label}: added.</p>
        <button type="button" aria-label="Remove photo" onClick={() => onChange(null)} className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-white"><X className="h-5 w-5" /></button>
      </div>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-900 focus-within:ring-2 focus-within:ring-blue-600">
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5 text-blue-600" />}
        {busy ? "Adding photo..." : label}
      </label>
      <input
        id={id}
        type="file"
        accept="image/*"
        disabled={busy || limitReached}
        className="sr-only"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setBusy(true);
          setFailed(false);
          try { onChange(await shrinkPhoto(file)); } catch { setFailed(true); }
          setBusy(false);
        }}
      />
      {limitReached ? <p className="mt-2 text-xs text-slate-500">Photo limit reached. Remove a photo to add another.</p> : null}
      {failed ? <p className="mt-2 text-sm text-red-600">We couldn&apos;t open that photo. Try another one, or text it to 404-702-4748.</p> : null}
    </div>
  );
}
