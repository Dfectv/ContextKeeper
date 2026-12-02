import test from "node:test";
import assert from "node:assert/strict";

import {
  formatMekoMemory,
  normalizeMekoMatches,
  unwrapMekoResponse
} from "../meko-core.mjs";

const testResult = {
  structuredContent: {
    result: JSON.stringify({
      results: [{
        id: "example-id",
        memory: "The app has a navy background.",
        score: 0.418
      }]
    })
  }
};

test("formats a memory for cloud storage", () => {
  assert.equal(
    formatMekoMemory({ title: "Theme", content: "Navy and mint" }),
    "Title: Theme\nMemory: Navy and mint"
  );
});

test("rejects empty cloud memories", () => {
  assert.throws(() => {
    formatMekoMemory({ title: " ", content: "Navy" });
  });
});

test("parses Meko's nested result JSON", () => {
  const data = unwrapMekoResponse(testResult);
  assert.equal(data.results[0].id, "example-id");
});

test("normalizes returned cloud search results", () => {
  const matches = normalizeMekoMatches(testResult);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].score, 0.418);
  assert.equal(matches[0].text, "The app has a navy background.");
});

test("raises an error for Meko tool errors", () => {
  assert.throws(() => {
    unwrapMekoResponse({ isError: true });
  });
});
