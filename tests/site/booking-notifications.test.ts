import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { BookingNotifications, DbNotificationStore } from "../../server/services/bookingNotifications";

const booking = { id: "1", name: "Local Test", email: "test@example.invalid", preferredDate: "2099-12-11", appointmentTime: "5:30 PM", status: "active" };
async function setup(send: (booking: any, channel: any) => Promise<any>) {
  const client = new PGlite();
  await client.exec(readFileSync(new URL("../../scripts/migrate-booking-notifications.sql", import.meta.url), "utf8"));
  const store = new DbNotificationStore(drizzle(client));
  return { client, store, service: new BookingNotifications(store, send) };
}

test("independent channel outcomes persist across service instances; accepted is never retried", async () => {
  const { client, store, service } = await setup(async (_b, channel) => ({ status: channel === "customer_email" ? "failed" : "accepted", code: "recipient_rejected" }));
  try {
    await service.initial(booking);
    const persisted = new DbNotificationStore(drizzle(client));
    const rows = await persisted.list();
    assert.equal(rows.find(r => r.channel === "customer_email")?.status, "failed");
    assert.equal(rows.find(r => r.channel === "owner_email")?.status, "accepted");
    let sent = 0;
    const retry = new BookingNotifications(store, async () => { sent++; return { status: "accepted" }; });
    await retry.retry(booking, "customer_email", 1);
    await assert.rejects(() => retry.retry(booking, "customer_email", 1));
    await assert.rejects(() => retry.retry(booking, "owner_email", 1));
    assert.equal(sent, 1);
    assert.equal((await persisted.list()).find(r => r.channel === "customer_email")?.attempts, 2);
  } finally { await client.close(); }
});

test("concurrent retries and replays claim one attempt, including when the retry fails again", async () => {
  let sent = 0;
  const { client, service } = await setup(async () => { sent++; return { status: "failed", code: "authentication_failed" }; });
  try {
    await service.initial(booking);
    sent = 0;
    await Promise.allSettled([service.retry(booking, "customer_email", 1), service.retry(booking, "customer_email", 1)]);
    await assert.rejects(() => service.retry(booking, "customer_email", 1));
    assert.equal(sent, 1);
  } finally { await client.close(); }
});

test("uncertain sends and interrupted attempts are never automatically reclaimed", async () => {
  const { client, store, service } = await setup(async () => { throw new Error("raw provider detail must not persist"); });
  try {
    await service.initial(booking);
    assert.ok((await store.list()).every(r => r.status === "unknown" && r.code === "transport_unknown"));
    await assert.rejects(() => service.retry(booking, "customer_email", 1));
    assert.doesNotMatch(JSON.stringify(await store.list()), /raw provider/);
    await store.ensure({ ...booking, id: "2" });
    assert.ok(await store.claim(2, "customer_email", 0, false));
    const restarted = new BookingNotifications(store, async () => { assert.fail("interrupted send retried"); });
    await assert.rejects(() => restarted.retry({ ...booking, id: "2" }, "customer_email", 1));
  } finally { await client.close(); }
});

test("retries refuse changed, cancelled, expired and untracked bookings", async () => {
  const { client, service } = await setup(async () => ({ status: "suppressed" }));
  try {
    await service.initial(booking);
    for (const changed of [{ ...booking, appointmentTime: "6:30 PM" }, { ...booking, status: "cancelled" }, { ...booking, preferredDate: "2000-01-01" }, { ...booking, id: "99" }]) {
      await assert.rejects(() => service.retry(changed, "customer_email", 1));
    }
  } finally { await client.close(); }
});

test("an accepted send with a failed status write stays blocked after restart", async () => {
  let sends = 0;
  const { client, store, service } = await setup(async () => { sends++; return { status: "accepted" }; });
  const finish = store.finish.bind(store);
  let completed = 0;
  let bothFinished!: () => void;
  const finished = new Promise<void>(resolve => { bothFinished = resolve; });
  store.finish = async () => {
    if (++completed === 2) bothFinished();
    throw new Error("simulated database outage after SMTP acceptance");
  };
  try {
    await service.initial(booking).catch(() => {});
    // Wait for both independent channel tasks to settle before simulating restart.
    await finished;
    store.finish = finish;
    await assert.rejects(() => service.retry(booking, "customer_email", 1));
    assert.equal(sends, 2);
    assert.ok((await store.list()).every(row => row.status === "sending"));
  } finally { await client.close(); }
});

test("reviewed additive migration can be rerun without clearing delivery evidence", async () => {
  const { client, store, service } = await setup(async () => ({ status: "accepted" }));
  try {
    await service.initial(booking);
    await client.exec(readFileSync(new URL("../../scripts/migrate-booking-notifications.sql", import.meta.url), "utf8"));
    assert.ok((await store.list()).every(row => row.status === "accepted" && row.attempts === 1));
  } finally { await client.close(); }
});

test("missing tracking table never silences booking emails: each channel is sent once, untracked", async () => {
  const client = new PGlite(); // deliberately WITHOUT the migration: the production state before manual apply
  const sent: string[] = [];
  const service = new BookingNotifications(new DbNotificationStore(drizzle(client)), async (_b, channel) => { sent.push(channel); return { status: "accepted", code: "smtp_accepted" }; });
  try {
    const deliveries = await service.initial(booking);
    assert.deepEqual(sent.sort(), ["customer_email", "owner_email"]);
    assert.ok(deliveries.every(d => d.status === "accepted" && d.attempts === 1));
  } finally { await client.close(); }
});

test("untracked fallback reports a thrown transport as unknown instead of failing the booking", async () => {
  const client = new PGlite();
  const service = new BookingNotifications(new DbNotificationStore(drizzle(client)), async () => { throw new Error("socket closed"); });
  try {
    const deliveries = await service.initial(booking);
    assert.ok(deliveries.every(d => d.status === "unknown" && d.code === "transport_unknown"));
  } finally { await client.close(); }
});
