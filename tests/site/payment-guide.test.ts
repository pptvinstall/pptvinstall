import assert from "node:assert/strict";
import { test } from "node:test";
import { paymentGuide } from "../../shared/payment-guide";

test("the guide gives cash and conditional Zelle and Venmo instructions", () => {
  const methods = Object.fromEntries(paymentGuide.methods.map((method) => [method.id, method]));
  assert.equal(methods.cash.status, "in-person");
  assert.equal(methods.zelle.status, "confirm-first");
  assert.equal(methods.zelle.recipientPhone, "404-702-4748");
  assert.match(methods.zelle.instructions, /business account/);
  assert.equal(methods.venmo.status, "confirm-first");
  assert.equal(methods.venmo.profileUrl, "https://venmo.com/u/PPTVInstall");
  assert.equal(methods.venmo.profileHandle, "@PPTVInstall");
  assert.equal(methods.venmo.recipientName, "Justin Woodard");
  assert.equal(methods.zelle.recipientName, "Justin Woodard");
  assert.match(methods.venmo.instructions, /goods and services/);
  assert.equal(methods.applePay.status, "ask-technician");
  assert.equal(methods.venmo.recipientPhone, undefined);
  assert.equal(methods.applePay.recipientPhone, undefined);
  assert.ok(!JSON.stringify(paymentGuide).includes("Apple Cash"));
});

test("the guide requires recipient and invoice amount verification, and a receipt", () => {
  assert.match(paymentGuide.beforePayment, /exact amount/);
  assert.match(paymentGuide.beforePayment, /recipient/);
  assert.match(paymentGuide.beforePayment, /unsolicited fees/);
  assert.match(paymentGuide.afterPayment, /receipt/);
});
