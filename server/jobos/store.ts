import type {
  ConfigEvent,
  IntakeCacheRecord,
  InvoiceRecord,
  JobActualsRecord,
  JobRecord,
  JobStatus,
  PaymentRecord,
  QuoteRecord,
  QuoteStatus,
  QuoteVersionRecord,
  ShadowSampleRecord,
  MediaRecord,
  IntakeSessionRecord,
  StoredConfig,
} from "@shared/jobos/types";
import type { EconomicsConfig } from "@shared/pricing/config";
import type { JobContextInput, JobScopeInput } from "@shared/pricing/scope";

// Persistence boundary for Job OS. Two implementations: MemoryJobOsStore (tests, staging
// test mode, local dev without a database) and DbJobOsStore (Drizzle/Postgres).
// The service layer only talks to this interface.

export type NewJob = {
  title: string;
  customerLabel?: string | null;
  zip?: string | null;
  bookingId?: number | null;
  customerId?: number | null;
  crmContactId?: number | null;
  source: JobRecord["source"];
  scheduledFor?: string | null;
  scope: JobScopeInput;
  context: JobContextInput;
  notes?: string | null;
  status?: JobStatus;
};

export type JobPatch = Partial<Pick<JobRecord, "status" | "title" | "customerLabel" | "zip" | "scheduledFor" | "scope" | "context" | "notes" | "currentQuoteId" | "bookingId" | "customerId" | "crmContactId" | "contact">>;

export type NewQuoteVersion = Omit<QuoteVersionRecord, "id" | "createdAt" | "acceptedAt" | "version" | "quoteId">;

export interface NewInvoice {
  jobId: string;
  quoteVersionId: string | null;
  lines: InvoiceRecord["lines"];
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  taxConfigSnapshot: InvoiceRecord["taxConfigSnapshot"];
  year: number;
  dueDate?: string | null;
  notes?: string | null;
}

export interface NewPayment {
  amountCents: number;
  method: PaymentRecord["method"];
  tipCents: number;
  reference: string | null;
  receivedAt: string;
}

export interface JobOsStore {
  // pricing config (versioned, audited)
  getActiveConfig(): Promise<StoredConfig | null>;
  listConfigVersions(): Promise<StoredConfig[]>;
  saveConfigVersion(args: { config: EconomicsConfig; name: string; actor: string; reason: string | null; changedPaths: string[]; activate: boolean }): Promise<StoredConfig>;
  activateConfigVersion(version: number, actor: string): Promise<StoredConfig>;
  listConfigEvents(limit?: number): Promise<ConfigEvent[]>;

  // jobs
  createJob(job: NewJob): Promise<JobRecord>;
  getJob(id: string): Promise<JobRecord | null>;
  listJobs(opts?: { status?: JobStatus; limit?: number }): Promise<JobRecord[]>;
  updateJob(id: string, patch: JobPatch): Promise<JobRecord>;
  replaceScopeItems(jobId: string, items: Array<{ kind: "tv" | "extra" | "item"; attributes: unknown }>): Promise<void>;

  // quotes
  createQuote(jobId: string): Promise<QuoteRecord>;
  getQuote(id: string): Promise<QuoteRecord | null>;
  getQuoteByShareToken(token: string): Promise<QuoteRecord | null>;
  setQuoteStatus(id: string, status: QuoteStatus, acceptedVersionId?: string | null): Promise<QuoteRecord>;
  addQuoteVersion(quoteId: string, version: NewQuoteVersion): Promise<QuoteVersionRecord>;
  getQuoteVersion(id: string): Promise<QuoteVersionRecord | null>;
  listQuoteVersions(quoteId: string): Promise<QuoteVersionRecord[]>;
  markVersionAccepted(versionId: string, at: string): Promise<QuoteVersionRecord>;
  /** Assigns the next estimate number once; returns the existing number on later calls. */
  assignQuoteNumber(quoteId: string): Promise<number>;
  saveEstimates(args: { jobId: string; quoteVersionId: string; travel: unknown; travelSource: string; materialLines: unknown; materialCostCents: number; materialChargeCents: number }): Promise<void>;

  // invoices & payments
  createInvoice(inv: NewInvoice): Promise<InvoiceRecord>;
  getInvoice(id: string): Promise<InvoiceRecord | null>;
  listInvoicesForJob(jobId: string): Promise<InvoiceRecord[]>;
  setInvoiceSent(id: string, at: string): Promise<InvoiceRecord>;
  voidInvoice(id: string, at: string): Promise<InvoiceRecord>;
  /** Atomically records a payment and updates paid_cents/status. Caller has already validated policy. */
  recordPayment(invoiceId: string, payment: NewPayment): Promise<{ invoice: InvoiceRecord; payment: PaymentRecord }>;
  /** Removes a payment recorded by mistake and lowers paid_cents/status in one step. */
  removePayment(invoiceId: string, paymentId: string): Promise<InvoiceRecord>;
  listPayments(invoiceId: string): Promise<PaymentRecord[]>;
  /** Read-only, for the owner money view. */
  listAllInvoices(): Promise<InvoiceRecord[]>;
  listAllPayments(): Promise<PaymentRecord[]>;

  // actuals
  upsertActuals(args: { jobId: string; quoteVersionId: string | null; actuals: JobActualsRecord["actuals"]; profitability: JobActualsRecord["profitability"]; configVersion: number | null }): Promise<JobActualsRecord>;
  getActuals(jobId: string): Promise<JobActualsRecord | null>;
  listActuals(): Promise<JobActualsRecord[]>;

  // shadow pricing samples (owner-only). Returns null when the same sample was already stored today.
  recordShadowSample(rec: Omit<ShadowSampleRecord, "id" | "createdAt" | "jobId">): Promise<ShadowSampleRecord | null>;
  listShadowSamples(limit: number): Promise<ShadowSampleRecord[]>;
  getShadowSample(id: string): Promise<ShadowSampleRecord | null>;
  linkShadowSampleJob(id: string, jobId: string): Promise<ShadowSampleRecord>;

  // private media (metadata only; bytes live in MediaStorage)
  createMedia(rec: Omit<MediaRecord, "id" | "createdAt" | "deletedAt" | "analysisStatus" | "analysisError" | "analysis" | "provider" | "model" | "schemaVersion" | "analyzedAt"> & { id: string }): Promise<MediaRecord>;
  getMedia(id: string): Promise<MediaRecord | null>;
  findCachedMediaAnalysis(sha256: string, hint: string, schemaVersion: string): Promise<MediaRecord | null>;
  listMedia(filter: { intakeId?: string; jobId?: string }): Promise<MediaRecord[]>;
  updateMedia(id: string, patch: Partial<Pick<MediaRecord, "analysisStatus" | "analysisError" | "analysis" | "provider" | "model" | "schemaVersion" | "analyzedAt" | "jobId" | "deletedAt" | "hint">>): Promise<MediaRecord>;

  // intake sessions
  createIntakeSession(rec: { source: IntakeSessionRecord["source"] }): Promise<IntakeSessionRecord>;
  getIntakeSession(id: string): Promise<IntakeSessionRecord | null>;
  updateIntakeSession(id: string, patch: Partial<Pick<IntakeSessionRecord, "jobId" | "status" | "proposal" | "review" | "messageChars">>): Promise<IntakeSessionRecord>;
  listIntakeSessions(limit: number): Promise<IntakeSessionRecord[]>;

  // AI intake cache
  getIntakeCache(hash: string): Promise<IntakeCacheRecord | null>;
  putIntakeCache(rec: { inputHash: string; source: "ai" | "heuristic"; intake: unknown }): Promise<void>;
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = "NotFoundError";
  }
}
