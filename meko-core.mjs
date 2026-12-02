/**
 * Meko response parsing and text formatting.
 * Pure functions are kept separate from the network connection for testing.
 */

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

  // Meko may wrap JSON inside a "result" string one or more levels deep.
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

export function normalizeMekoMatches(response) {
  const data = unwrapMekoResponse(response);
  if (!Array.isArray(data.results)) {
    throw new Error("Meko did not return a results array.");
  }

  return data.results
    .filter(item => item && typeof item.memory === "string")
    .slice(0, 5)
    .map(item => ({
      id: String(item.id || ""),
      text: item.memory,
      score: typeof item.score === "number" ? item.score : null
    }));
}
