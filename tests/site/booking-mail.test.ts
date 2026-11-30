import assert from "node:assert/strict";
import test from "node:test";
import { sendTrackedMail } from "../../server/services/bookingMail";

test("credentials alone, empty acceptance and suppression never imply SMTP acceptance", async () => {
  const mail = { to: "local@example.invalid", subject: "test" };
  const forbidden = { sendMail: async () => { assert.fail("must not send"); } };
  assert.equal((await sendTrackedMail(forbidden, mail, { suppressed: true, configured: true })).status, "suppressed");
  assert.equal((await sendTrackedMail(forbidden, mail, { suppressed: false, configured: false })).status, "not_configured");
  for (const response of [{ accepted: [], rejected: [mail.to] }, { accepted: ["other@example.invalid"] }, { messageId: "only-an-id" }]) {
    assert.notEqual((await sendTrackedMail({ sendMail: async () => response }, mail, { suppressed: false, configured: true })).status, "accepted");
  }
  assert.equal((await sendTrackedMail({ sendMail: async () => ({ accepted: [mail.to] }) }, mail, { suppressed: false, configured: true })).status, "accepted");
});

test("SMTP failures distinguish definite rejection from ambiguous post-send disconnect", async () => {
  for (const [code, status] of [["EAUTH", "failed"], ["ECONNECTION", "unknown"], ["EENVELOPE", "failed"], ["ETIMEDOUT", "unknown"], ["ESOCKET", "unknown"]]) {
    const result = await sendTrackedMail({ sendMail: async () => { throw Object.assign(new Error("sensitive raw SMTP data"), { code }); } }, { to: "local@example.invalid" }, { suppressed: false, configured: true });
    assert.equal(result.status, status);
    assert.doesNotMatch(JSON.stringify(result), /sensitive/);
  }
});
