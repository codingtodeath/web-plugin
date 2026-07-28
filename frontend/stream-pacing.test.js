const assert = require("node:assert/strict");
const { createTextPacer, takeTextChunk } = require("./stream-pacing.js");

function testBurstIsPaced() {
  const scheduled = [];
  const scheduledDelays = [];
  const chunks = [];
  let idleCalls = 0;
  const pacer = createTextPacer({
    intervalMs: 48,
    maxChars: 12,
    schedule(callback, delay) {
      scheduled.push({ callback, delay });
      scheduledDelays.push(delay);
      return scheduled.length;
    },
    cancel() {},
    onChunk(chunk) { chunks.push(chunk); },
    onIdle() { idleCalls += 1; },
  });
  const source = "网页助手".repeat(250);
  pacer.push(source);
  while (scheduled.length) scheduled.shift().callback();

  assert.equal(chunks.join(""), source);
  assert.ok(chunks.length > 50);
  assert.ok(chunks.every((chunk) => chunk.length <= 12));
  assert.equal(scheduledDelays[0], 0);
  assert.ok(scheduledDelays.slice(1).every((delay) => delay === 48));
  assert.equal(idleCalls, 1);
  assert.equal(pacer.hasPending(), false);
}

function testSurrogatePairIsNotSplit() {
  const result = takeTextChunk("12345678901😊尾", 12);
  assert.equal(result.chunk, "12345678901");
  assert.equal(result.rest, "😊尾");
}

testBurstIsPaced();
testSurrogatePairIsNotSplit();
console.log("stream pacing tests passed");
