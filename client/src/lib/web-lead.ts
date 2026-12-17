import { webLeadFromQuery, webLeadSchema, type WebLead } from "@shared/lead-tracking";

const key = "pptv_web_lead";

export function getWebLead(): WebLead {
  const current = webLeadFromQuery(window.location.search);
  try {
    if (current) {
      window.sessionStorage.setItem(key, JSON.stringify(current));
      return current;
    }
    const saved = window.sessionStorage.getItem(key);
    const parsed = webLeadSchema.safeParse(saved ? JSON.parse(saved) : null);
    return parsed.success ? parsed.data : {};
  } catch {
    return current ?? {};
  }
}
