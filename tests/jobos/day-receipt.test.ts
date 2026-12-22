import assert from "node:assert/strict";
import test from "node:test";
import { DbJobOsStore } from "../../server/jobos/dbStore";
import { MemoryJobOsStore } from "../../server/jobos/memoryStore";
import { JobOsService } from "../../server/jobos/service";
import { receiptText } from "../../client/src/lib/review-text";
import { createTestDb } from "./pg";

const now = () => new Date("2026-12-22T01:00:00.000Z"); // Dec 21, 8:00 PM in Atlanta
for (const kind of ["memory", "postgres"] as const) {
  test(`${kind}: a receipt is only offered once a job is fully paid, and never shows private notes`, async () => {
    const s = new JobOsService(kind === "memory" ? new MemoryJobOsStore() : new DbJobOsStore((await createTestDb()).db as any), { now, configCacheMs: 0 });
    const job = await s.saveDayJob({ name: "Pat Sample", what: "2 TVs and outlets", date: "2026-12-21", time: "17:30", notes: "PRIVATE gate code 1234", priceCents: 38000 });
    const target = { jobId: job.id };
    const pay = (amountCents: number, method: string, tipCents = 0) => s.settleDayJob({ target, totalCents: 38000, payment: { amountCents, method, tipCents } });
    await pay(10000, "cash");
    let [item] = await s.dayItems([]);
    assert.equal(item.money.receiptInvoiceId, undefined);
    await pay(28000, "apple_pay", 2000);
    [item] = await s.dayItems([]);
    const id = item.money.receiptInvoiceId!;
    const facts = await s.dayReceipt(id);
    assert.deepEqual({ ...facts, number: "" }, { number: "", what: "2 TVs and outlets", totalCents: 38000, tipCents: 2000, methods: ["Cash", "Apple Pay"], paidDate: "2026-12-21" });
    assert.equal(receiptText("Pat Sample", facts), `Hey Pat! Here's your receipt from Picture Perfect TV Install. 2 TVs and outlets: $380, plus a $20 tip. Paid in full on Dec 21, 2026 by Cash and Apple Pay. Receipt ${facts.number}. Thank you!`);
    assert.doesNotMatch(JSON.stringify([facts, await s.receiptDocument(id)]), /PRIVATE|1234/);
    // Undoing a payment takes the receipt away.
    await s.undoDayJob({ target, paidCents: 38000 });
    await assert.rejects(s.dayReceipt(id), /paid in full/);
    [item] = await s.dayItems([]);
    assert.equal(item.money.receiptInvoiceId, undefined);
  });
}
