/**
 * Pure Meko response parsing, cloud memory formatting, and search reranking.
 * Meko's original similarity scores are preserved for display.
 */
import { words } from "./memory-core.mjs";

export function formatMekoMemory({ title, content }) {
  const safeTitle = typeof title === "string" ? title.trim().slice(0, 80) : "";
  const safeContent = typeof content === "string"
    ? content.trim().slice(0, 2000)
    : "";

  if (!safeTitle || !safeContent) {
    throw new Error("Both a title and memory content are required.");
  }

  return `Title: ${safeTitle}\nMemory: ${safeContent}`;
}

export function unwrapMekoResponse(response) {
  if (response?.isError) {
    throw new Error("Meko reported an error.");
  }

  let value = response?.structuredContent;

  if (value == null) {
    value = response?.content
      ?.filter(item => item.type === "text")
      .map(item => item.text)
      .join("\n");
  }

  // Meko can wrap JSON inside a 'result' string several levels deep.
  for (let i = 0; i < 4; i++) {
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        return { message: value };
      }
    } else if (value && typeof value === "object" && "result" in value) {
      value = value.result;
    } else {
      break;
    }
  }

  if (!value || typeof value !== "object") {
    throw new Error("Meko returned an empty or invalid response.");
  }

  if (value.error || value.status === "error") {
    throw new Error("Meko rejected the request.");
  }

  return value;
}

/**
 * Prefer matches containing more of the question's actual keywords.
 * Use Meko's relevance score to order ties, including purely semantic matches.
 * Never replace or modify Meko's original score.
 */
export function normalizeMekoMatches(response, query = "") {
  const data = unwrapMekoResponse(response);

  if (!Array.isArray(data.results)) {
    throw new Error("Meko did not return a results array.");
  }

  const queryWords = words(query);

  return data.results
    .filter(item => item && typeof item.memory === "string")
    .map((item, index) => {
      const memoryWords = new Set(words(item.memory));
      const matchedTerms = queryWords.filter(word => memoryWords.has(word));

      return {
        id: String(item.id || ""),
        text: item.memory,
        score: typeof item.score === "number" ? item.score : null,
        matchedTerms,
        originalIndex: index
      };
    })
    .sort((a, b) => {
      const lexicalDifference = b.matchedTerms.length - a.matchedTerms.length;
      if (lexicalDifference) return lexicalDifference;

      // When no keywords distinguish records, keep Meko's semantic ordering.
      const scoreDifference = (b.score ?? -1) - (a.score ?? -1);
      if (scoreDifference) {
        return scoreDifference;
      }

      return a.originalIndex - b.originalIndex;
    })
    .slice(0, 5)
    .map(({ originalIndex, ...item }) => item);
}
