import { z } from "zod";

export const manualLeadSources = {
  phone: "Phone",
  text: "Text",
  referral: "Referral",
  homeguide: "HomeGuide",
  google_business: "Google Business Profile",
  social: "Social media",
  other: "Other",
  unknown: "Unknown",
} as const;

export const leadSourceLabels: Record<string, string> = {
  ...manualLeadSources,
  website: "Website",
  tagged_web: "Tagged website visit",
  google_ads: "Google Ads",
  meta_ads: "Meta Ads",
};

const tag = z.string().trim().min(1).max(100).regex(/^[a-z0-9_.~ -]+$/i);
export const webLeadSchema = z.object({
  source: tag.optional(),
  medium: tag.optional(),
  campaign: tag.optional(),
  adPlatform: z.enum(["google_ads", "meta_ads"]).optional(),
});
export type WebLead = z.infer<typeof webLeadSchema>;
export const manualLeadSourceSchema = z.enum(["phone", "text", "referral", "homeguide", "google_business", "social", "other", "unknown"]);
export type ManualLeadSource = z.infer<typeof manualLeadSourceSchema>;

export function webLeadFromQuery(search: string): WebLead | undefined {
  const params = new URLSearchParams(search);
  const field = (key: string) => {
    const result = tag.safeParse(params.get(key));
    return result.success ? result.data : undefined;
  };
  const source = field("utm_source");
  const medium = field("utm_medium");
  const campaign = field("utm_campaign");
  const paid = /^(cpc|ppc|paid|paid_social|paid_search)$/i.test(medium ?? "");
  const adPlatform = params.get("gclid") || params.get("gbraid") || params.get("wbraid") || (paid && /^google$/i.test(source ?? ""))
    ? "google_ads" : paid && /^(facebook|instagram|meta|fb|ig)$/i.test(source ?? "") ? "meta_ads" : undefined;
  return source || medium || campaign || adPlatform ? { source, medium, campaign, adPlatform } : undefined;
}

export function webLeadSource(lead?: WebLead): string {
  if (lead?.adPlatform) return lead.adPlatform;
  if (lead?.source) return `utm:${lead.source.toLowerCase()}`;
  if (lead?.campaign || lead?.medium) return "tagged_web";
  return lead ? "website" : "unknown";
}

export function leadSourceLabel(source: string): string {
  return leadSourceLabels[source] ?? source.replace(/^utm:/, "");
}

export type LeadBooking = { id?: string; status?: string | null; webLead?: WebLead };
export type LeadJob = { id: string; bookingId: number | null; source: string; leadSource?: ManualLeadSource | null; workCompletedAt?: string | null; status: string };
export type LeadReportRow = { source: string; campaign: string | null; leads: number; completed: number };

export function summarizeLeads(bookings: LeadBooking[], jobs: LeadJob[]): LeadReportRow[] {
  const rows = new Map<string, LeadReportRow>();
  const bookingIds = new Set(bookings.map((booking) => Number(booking.id)));
  function add(source: string, campaign: string | null, completed: boolean) {
    const key = JSON.stringify([source, campaign]);
    const row = rows.get(key) ?? { source, campaign, leads: 0, completed: 0 };
    row.leads += 1;
    if (completed) row.completed += 1;
    rows.set(key, row);
  }

  for (const booking of bookings) {
    const lead = booking.webLead;
    const source = webLeadSource(lead);
    add(source, lead?.campaign ?? null, booking.status === "completed");
  }
  for (const job of jobs) {
    if (!job.leadSource || job.source === "synthetic" || (job.bookingId !== null && bookingIds.has(job.bookingId))) continue;
    add(job.leadSource, null, job.status !== "cancelled" && Boolean(job.workCompletedAt));
  }
  return Array.from(rows.values()).sort((a, b) => b.leads - a.leads || a.source.localeCompare(b.source));
}
