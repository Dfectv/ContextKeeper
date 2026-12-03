export const CATEGORIES = ["Fact", "Preference", "Decision", "Task"];
export const STORAGE_KEY = "contextkeeper.memories.v1";
export const MAX_MEMORIES = 250;

const STOP_WORDS = new Set(
  (
    "a an and are as at be been but by did do does for from had has have " +
    "how i in is it its me my of on or our that the their there they this " +
    "to was were what when where which who why will with would you your " +
    "about can could should into"
  ).split(" ")
);

export function words(text) {
  const normalized = String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");

  const terms = normalized
    .match(/[a-z0-9]+/g)
    ?.map(word =>
      word.length > 3 && word.endsWith("s") && !word.endsWith("ss")
        ? word.slice(0, -1)
        : word
    )
    .filter(word => word.length > 1 && !STOP_WORDS.has(word)) || [];

  return [...new Set(terms)];
}

export function tagsFromText(text) {
  return [
    ...new Set(
      String(text || "")
        .split(",")
        .map(tag => tag.trim().toLowerCase())
        .filter(Boolean)
    )
  ]
    .slice(0, 8)
    .map(tag => tag.slice(0, 24));
}

export function validateMemory(record) {
  if (!record || typeof record !== "object") return null;

  const title = typeof record.title === "string"
    ? record.title.trim().slice(0, 80)
    : "";
  const content = typeof record.content === "string"
    ? record.content.trim().slice(0, 2000)
    : "";

  if (!title || !content) return null;

  return {
    id: typeof record.id === "string" && record.id.length < 100
      ? record.id
      : crypto.randomUUID(),
    title,
    content,
    category: CATEGORIES.includes(record.category) ? record.category : "Fact",
    tags: Array.isArray(record.tags)
      ? record.tags
          .filter(tag => typeof tag === "string")
          .slice(0, 8)
          .map(tag => tag.trim().slice(0, 24))
      : [],
    pinned: record.pinned === true,
    createdAt: Number.isFinite(Date.parse(record.createdAt))
      ? record.createdAt
      : new Date().toISOString(),
    updatedAt: Number.isFinite(Date.parse(record.updatedAt))
      ? record.updatedAt
      : new Date().toISOString()
  };
}

export function rankMemories(memories, question, limit = 3) {
  const query = String(question || "").trim().toLowerCase();
  const queryWords = words(query);

  if (!queryWords.length) return [];

  return memories
    .map(memory => {
      const title = new Set(words(memory.title));
      const body = new Set(words(memory.content));
      const tags = new Set(words(memory.tags.join(" ")));
      let score = 0;
      const matched = [];

      for (const word of queryWords) {
        const hit = title.has(word) || body.has(word) || tags.has(word);
        if (hit) matched.push(word);
        if (title.has(word)) score += 4;
        if (tags.has(word)) score += 3;
        if (body.has(word)) score += 1;
      }

      if (memory.title.toLowerCase().includes(query)) score += 5;
      if (memory.content.toLowerCase().includes(query)) score += 3;
      if (memory.pinned && score > 0) score += 0.25;

      return { memory, score, matched };
    })
    .filter(item => item.score > 0)
    .sort(
      (a, b) => b.score - a.score ||
        b.memory.updatedAt.localeCompare(a.memory.updatedAt)
    )
    .slice(0, limit);
}

export function filterMemories(memories, search, category) {
  const terms = words(search);

  return memories
    .filter(memory =>
      (category === "All" || memory.category === category) &&
      terms.every(term =>
        words(
          `${memory.title} ${memory.content} ${memory.tags.join(" ")}`
        ).includes(term)
      )
    )
    .sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) ||
        b.updatedAt.localeCompare(a.updatedAt)
    );
}

export function parseImportedMemories(text) {
  const parsed = JSON.parse(text);
  const items = Array.isArray(parsed) ? parsed : parsed?.memories;

  if (!Array.isArray(items)) {
    throw new Error("File must contain a memories array.");
  }

  return items
    .slice(0, MAX_MEMORIES)
    .map(validateMemory)
    .filter(Boolean);
}
