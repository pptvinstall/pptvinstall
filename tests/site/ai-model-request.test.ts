import assert from "node:assert/strict";
import test from "node:test";

process.env.ANTHROPIC_API_KEY = "test-key-not-real";
delete process.env.ANTHROPIC_VISION_MODEL;
for (const key of ["OUTBOUND_MODE", "STAGING"]) delete process.env[key];

const { ANTHROPIC_MODEL, applyDeterministicPricing, requestAnthropicQuote, requestAnthropicText, requestAnthropicVision } = await import("../../server/services/aiQuoteService");

// Every request is answered by this stand-in. Nothing reaches the internet.
async function capture(run: () => Promise<string>, reply: unknown = { stop_reason: "end_turn", content: [{ type: "text", text: "{}" }] }) {
  const original = globalThis.fetch;
  const bodies: Array<Record<string, any>> = [];
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(reply), { status: 200 });
  }) as typeof fetch;
  try {
    return { text: await run(), body: bodies[0] };
  } finally {
    globalThis.fetch = original;
  }
}

const image = [{ id: "a", jpeg: Buffer.from("x") }];

test("no AI request uses the model Anthropic shut off on June 15, 2026", async () => {
  for (const run of [() => requestAnthropicQuote("Mount a 65 inch TV"), () => requestAnthropicText("s", "p", 1800), () => requestAnthropicVision("s", "p", image, 3000)]) {
    const { body } = await capture(run);
    assert.equal(body.model, ANTHROPIC_MODEL);
    assert.notEqual(body.model, "claude-sonnet-4-20250514");
  }
});

test("requests follow the current model's rules", async () => {
  for (const run of [() => requestAnthropicQuote("Mount a 65 inch TV"), () => requestAnthropicVision("s", "p", image, 3000)]) {
    const { body } = await capture(run);
    assert.deepEqual(body.thinking, { type: "between_tools" });
    assert.deepEqual(body.output_config, { effort: "low" });
    for (const removed of ["temperature", "top_p", "top_k"]) assert.equal(removed in body, false);
    assert.equal(body.messages.at(-1).role, "user");
  }
});

test("a photo model chosen in the host settings is not sent options it may not support", async () => {
  const { body } = await capture(() => requestAnthropicVision("s", "p", image, 3000, "some-other-model"));
  assert.equal(body.model, "some-other-model");
  assert.equal("thinking" in body, false);
  assert.equal("output_config" in body, false);
});

test("a cut-off or declined answer is an error, never a half-finished quote", async () => {
  for (const stop_reason of ["max_tokens", "refusal"]) {
    const reply = { stop_reason, content: [{ type: "text", text: '{"total":' }] };
    await assert.rejects(capture(() => requestAnthropicQuote("Mount a TV"), reply), /incomplete/);
    await assert.rejects(capture(() => requestAnthropicVision("s", "p", image, 3000), reply), /incomplete/);
  }
});

const goodQuote = '{"scope":{"form":{"tvs":[{"size":"32-55","exactInches":55}]}},"summary":"One {55} inch TV"}';

/** Answers each request with the next reply in line. */
async function withReplies(texts: string[][], run: () => Promise<string>) {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    const parts = texts[Math.min(calls++, texts.length - 1)];
    return new Response(JSON.stringify({ stop_reason: "end_turn", content: parts.map((text) => ({ type: "text", text })) }), { status: 200 });
  }) as typeof fetch;
  try {
    return { text: await run(), calls };
  } finally {
    globalThis.fetch = original;
  }
}

test("a quote with extra words around it, or split in pieces, still gets a price", async () => {
  for (const parts of [
    [goodQuote],
    ["Here is {the} quote:\n```json\n" + goodQuote + "\n```\nLet me know {if} that helps."],
    ["Let me read that.", goodQuote],
    [goodQuote.slice(0, 40), goodQuote.slice(40)],
  ]) {
    const { text, calls } = await withReplies([parts], () => requestAnthropicQuote("Mount a 55 inch TV"));
    assert.equal(calls, 1);
    const quote = JSON.parse(applyDeterministicPricing(text));
    assert.equal(quote.requiresReview, false);
    assert.equal(quote.total, 100);
  }
});

test("an unreadable answer is tried once more, then goes to review with no made-up price", async () => {
  const recovered = await withReplies([["Sorry, what size?"], [goodQuote]], () => requestAnthropicQuote("Mount a TV"));
  assert.equal(recovered.calls, 2);
  assert.equal(JSON.parse(applyDeterministicPricing(recovered.text)).total, 100);

  const failed = await withReplies([["Sorry, what size?"]], () => requestAnthropicQuote("Mount a TV"));
  assert.equal(failed.calls, 2);
  const quote = JSON.parse(applyDeterministicPricing(failed.text));
  assert.equal(quote.requiresReview, true);
  assert.equal(quote.total, 0);
});
