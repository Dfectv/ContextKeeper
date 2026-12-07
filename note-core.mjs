export const CATEGORIES = ["Fact", "Preference", "Decision", "Task"];
export const STORAGE_KEY = "contextkeeper.notes.v1";
export const MAX_NOTES = 250;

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

export function validateNote(record) {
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

export function rankNotes(notes, question, limit = 3) {
  const query = String(question || "").trim().toLowerCase();
  const queryWords = words(query);

  if (!queryWords.length) return [];

  return notes
    .map(note => {
      const title = new Set(words(note.title));
      const body = new Set(words(note.content));
      const tags = new Set(words(note.tags.join(" ")));
      let score = 0;
      const matched = [];

      for (const word of queryWords) {
        const hit = title.has(word) || body.has(word) || tags.has(word);
        if (hit) matched.push(word);
        if (title.has(word)) score += 4;
        if (tags.has(word)) score += 3;
        if (body.has(word)) score += 1;
      }

      if (note.title.toLowerCase().includes(query)) score += 5;
      if (note.content.toLowerCase().includes(query)) score += 3;
      if (note.pinned && score > 0) score += 0.25;

      return { note, score, matched };
    })
    .filter(item => item.score > 0)
    .sort(
      (a, b) => b.score - a.score ||
        b.note.updatedAt.localeCompare(a.note.updatedAt)
    )
    .slice(0, limit);
}

export function filterNotes(notes, search, category) {
  const terms = words(search);

  return notes
    .filter(note =>
      (category === "All" || note.category === category) &&
      terms.every(term =>
        words(
          `${note.title} ${note.content} ${note.tags.join(" ")}`
        ).includes(term)
      )
    )
    .sort(
      (a, b) => Number(b.pinned) - Number(a.pinned) ||
        b.updatedAt.localeCompare(a.updatedAt)
    );
}

export function parseImportedNotes(text) {
  const parsed = JSON.parse(text);
  if (parsed && !Array.isArray(parsed) &&
      Object.hasOwn(parsed, "notes") &&
      Object.hasOwn(parsed, "memories")) {
    throw new Error("Backup contains both notes and legacy memories fields.");
  }

  const items = Array.isArray(parsed)
    ? parsed
    : (parsed?.notes ?? parsed?.memories);

  if (!Array.isArray(items)) {
    throw new Error("File must contain a notes array.");
  }

  return items
    .slice(0, MAX_NOTES)
    .map(validateNote)
    .filter(Boolean);
}
