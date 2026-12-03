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

test("prioritizes Orion over a semantically scored but unrelated memory", () => {
  const response = {
    structuredContent: {
      result: JSON.stringify({
        results: [
          {
            id: "background",
            memory: "The app uses navy blue and mint green colors.",
            score: 0.287
          },
          {
            id: "orion",
            memory: "Title: Test\nMemory: A purple spaceship named Orion.",
            score: 0.247
          }
        ]
      })
    }
  };

  const matches = normalizeMekoMatches(
    response,
    "What is the name of the purple spaceship?"
  );

  assert.deepEqual(matches.map(item => item.id), ["orion", "background"]);
  assert.deepEqual(matches[0].matchedTerms, ["purple", "spaceship"]);
  assert.equal(matches[0].score, 0.247);
});

test("preserves Meko relevance ordering for semantic-only results", () => {
  const response = {
    structuredContent: {
      result: JSON.stringify({
        results: [
          { id: "weaker", memory: "feline", score: 0.2 },
          { id: "stronger", memory: "domestic feline", score: 0.7 }
        ]
      })
    }
  };

  const matches = normalizeMekoMatches(response, "cats");
  assert.deepEqual(matches.map(item => item.id), ["stronger", "weaker"]);
});

test("reranks the entire returned candidate list before limiting to five", () => {
  const results = Array.from({ length: 6 }, (_, index) => ({
    id: `other-${index}`,
    memory: "Ordinary notes",
    score: 0.9 - index * 0.1
  }));
  results.push({
    id: "relevant",
    memory: "A purple spaceship named Orion",
    score: 0.1
  });

  const response = { structuredContent: { result: JSON.stringify({ results }) } };
  const matches = normalizeMekoMatches(response, "purple spaceship");
  assert.equal(matches.length, 5);
  assert.equal(matches[0].id, "relevant");
});
