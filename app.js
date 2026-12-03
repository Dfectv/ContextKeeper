import {
  CATEGORIES,
  STORAGE_KEY,
  MAX_MEMORIES,
  filterMemories,
  parseImportedMemories,
  rankMemories,
  tagsFromText,
  validateMemory
} from "./memory-core.mjs";
const $ = id => document.getElementById(id);
let memories = [];
let editingId = null;
let toastTimer;
function notify(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-visible"), 3200);
}
function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    memories = Array.isArray(data)
      ? data.slice(0, MAX_MEMORIES).map(validateMemory).filter(Boolean)
      : [];
  }
  catch {
    memories = [];
    notify("Saved data couldn't be read. Starting with an empty library.");
  }
  render();
}
function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memories));
  }
  catch {
    notify("Storage is unavailable or full. Export your memories to keep a copy.");
  }
  render();
}
function node(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls)
    el.className = cls;
  if (text !== undefined)
    el.textContent = String(text);
  return el;
}
function button(label, className, handler) {
  const el = node("button", className, label);
  el.type = "button";
  el.addEventListener("click", handler);
  return el;
}
function fmtDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "Unknown"
    : date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric"
      });
}
function render() {
  $("totalCount").textContent = memories.length;
  $("pinnedCount").textContent = memories.filter(x => x.pinned).length;
  $("categoryCount").textContent = new Set(memories.map(x => x.category)).size;
  const list = $("memoryList");
  list.replaceChildren();
  const visible = filterMemories(memories, $("filterQuery").value, $("filterCategory").value);
  if (!visible.length) {
    const empty = node("div", "empty-list");
    empty.append(
      node("div", "empty-symbol", "✧"),
      node("strong", "", "Nothing here yet"),
      node(
        "p",
        "",
        memories.length
          ? "Try a different search or category."
          : "Save your first memory or load examples above."
      )
    );
    list.append(empty);
    return;
  }
  visible.forEach(m => {
    const card = node("article", "memory-card");
    const header = node("div", "memory-header");
    header.append(
      node("span", `category-pill category-${m.category.toLowerCase()}`, m.category)
    );
    header.append(
      button(m.pinned ? "★ Pinned" : "☆ Pin", "pin-button", () => {
        m.pinned = !m.pinned;
        m.updatedAt = new Date().toISOString();
        persist();
      })
    );
    card.append(header, node("h3", "", m.title), node("p", "memory-text", m.content));
    if (m.tags.length) {
      const tags = node("div", "tag-list");
      m.tags.forEach(t => tags.append(node("span", "tag", `#${t}`)));
      card.append(tags);
    }
    const footer = node("div", "memory-footer");
    const actions = node("div", "memory-actions");
    actions.append(
      button("Edit", "small-action", () => beginEdit(m.id)),
      button("Delete", "small-action delete-action", () => removeMemory(m.id))
    );
    footer.append(node("small", "", `Updated ${fmtDate(m.updatedAt)}`), actions);
    card.append(footer);
    list.append(card);
  });
}
function resetEditor() {
  $("memoryForm").reset();
  editingId = null;
  $("saveButton").textContent = "Save memory →";
  $("cancelButton").hidden = true;
  $("editor-title").textContent = "Remember something";
}
function beginEdit(id) {
  const m = memories.find(x => x.id === id);
  if (!m)
    return;
  editingId = id;
  $("memoryTitle").value = m.title;
  $("memoryContent").value = m.content;
  $("memoryCategory").value = m.category;
  $("memoryTags").value = m.tags.join(", ");
  $("memoryPinned").checked = m.pinned;
  $("saveButton").textContent = "Update memory →";
  $("cancelButton").hidden = false;
  $("editor-title").textContent = "Edit memory";
  $("editor").scrollIntoView({ behavior: "smooth" });
  $("memoryTitle").focus({ preventScroll: true });
}
function removeMemory(id) {
  const m = memories.find(x => x.id === id);
  if (!m || !confirm(`Delete “${m.title}”? This can't be undone.`))
    return;
  memories = memories.filter(x => x.id !== id);
  if (editingId === id)
    resetEditor();
  persist();
  notify("Memory deleted.");
}
$("memoryForm").addEventListener("submit", event => {
  event.preventDefault();
  const title = $("memoryTitle").value.trim();
  const content = $("memoryContent").value.trim();
  if (!title || !content) {
    notify("Add both a title and the information to remember.");
    return;
  }
  if (!editingId && memories.length >= MAX_MEMORIES) {
    notify("Memory limit reached. Export or delete some memories.");
    return;
  }
  const now = new Date().toISOString();
  const previous = memories.find(x => x.id === editingId);
  const m = validateMemory({
    id: editingId || crypto.randomUUID(), title, content,
    category: $("memoryCategory").value, tags: tagsFromText($("memoryTags").value),
    pinned: $("memoryPinned").checked, createdAt: previous?.createdAt || now, updatedAt: now
  });
  if (!m)
    return;
  if (editingId)
    memories = memories.map(x => x.id === editingId ? m : x);
  else
    memories.unshift(m);
  const updated = Boolean(editingId);
  resetEditor();
  persist();
  notify(updated ? "Memory updated." : "Memory saved to this browser.");
});
$("cancelButton").addEventListener("click", resetEditor);
$("filterQuery").addEventListener("input", render);
$("filterCategory").addEventListener("change", render);
$("recallForm").addEventListener("submit", event => {
  event.preventDefault();
  const query = $("recallQuery").value.trim();
  const results = $("recallResults");
  results.replaceChildren();
  const ranked = rankMemories(memories, query, 3);
  if (!ranked.length) {
    const empty = node("div", "empty-recall");
    empty.append(
      node("span", "empty-symbol", "⌁"),
      node("strong", "", "No matching memories yet."),
      node("p", "", "Try different keywords, or save a note about this topic.")
    );
    results.append(empty);
    return;
  }
  const countLabel = ranked.length === 1 ? "memory" : "memories";
  const label = node(
    "div",
    "recall-label",
    `${ranked.length} relevant ${countLabel} found`
  );
  results.append(label);
  for (const { memory, matched } of ranked) {
    const card = node("div", "recall-result");
    const top = node("div", "recall-result-top");
    top.append(
      node("strong", "", memory.title),
      node("span", "category-pill", memory.category)
    );
    card.append(
      top,
      node("p", "", memory.content),
      node("small", "", `Matched: ${matched.join(", ")} · Saved ${fmtDate(memory.createdAt)}`)
    );
    results.append(card);
  }
});
$("seedButton").addEventListener("click", () => {
  if (memories.length > MAX_MEMORIES - 3) {
    notify("Not enough room for sample memories.");
    return;
  }
  const samples = [
    {
      title: "CSC 193A final project",
      content:
        "My final assignment is due December 11, 2026. I registered for " +
        "ContextCon: Remember Everything and will demonstrate an original " +
        "web programming prototype.",
      category: "Fact",
      tags: ["school", "deadline"],
      pinned: true
    },
    {
      title: "Preferred frontend tools",
      content:
        "For small web prototypes, I prefer vanilla HTML, CSS, and " +
        "JavaScript so the project is easy to run and explain.",
      category: "Preference",
      tags: ["web", "tools"],
      pinned: false
    },
    {
      title: "Memory project decision",
      content:
        "The first version will use localStorage for persistence and " +
        "transparent keyword-based recall. Meko integration is a future extension.",
      category: "Decision",
      tags: ["contextcon", "architecture"],
      pinned: false
    }
  ];
  const now = new Date().toISOString();
  memories = [
    ...samples.map(sample =>
      validateMemory({
        ...sample,
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now
      })
    ),
    ...memories
  ];
  persist();
  notify("Three sample memories added.");
});
$("exportButton").addEventListener("click", () => {
  if (!memories.length) {
    notify("Save some memories before exporting.");
    return;
  }
  const payload = {
    app: "ContextKeeper",
    version: 1,
    exportedAt: new Date().toISOString(),
    memories
  };
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json"
    })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "contextkeeper-memories.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  notify("Memory backup downloaded.");
});
$("importFile").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file)
    return;
  if (file.size > 1000000) {
    notify("Please choose a JSON file under 1 MB.");
    event.target.value = "";
    return;
  }
  try {
    const incoming = parseImportedMemories(await file.text());
    const existing = new Set(memories.map(x => x.id));
    const unique = incoming
      .filter(item => !existing.has(item.id))
      .slice(0, MAX_MEMORIES - memories.length);
    memories.push(...unique);
    persist();
    notify(`Imported ${unique.length} memories.`);
  }
  catch {
    notify("Couldn't import the JSON file. Check its format.");
  }
  event.target.value = "";
});
$("clearButton").addEventListener("click", () => {
  if (!memories.length)
    return;
  if (!confirm(
    "Delete every saved memory from this browser? Export a backup first if needed."
  ))
    return;
  memories = [];
  resetEditor();
  persist();
  notify("All saved memories deleted.");
});
load();


// Meko Cloud is intentionally separate from the browser's localStorage.
// The Node.js backend makes MCP requests so the API key never reaches Chrome.
async function mekoRequest(route, payload) {
  const response = await fetch(route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Meko request failed.");
  }

  return data;
}

async function checkMekoStatus() {
  const status = $("mekoStatus");

  try {
    const response = await fetch("/api/meko/status");
    const data = await response.json();

    status.textContent = data.configured
      ? "Meko configured"
      : "Meko not configured";

    status.classList.toggle("is-connected", data.configured);
  } catch {
    status.textContent = "Meko unavailable";
  }
}

$("mekoSaveForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = $("mekoSaveButton");
  button.disabled = true;

  try {
    await mekoRequest("/api/meko/memories", {
      title: $("mekoTitle").value,
      content: $("mekoContent").value
    });

    $("mekoSaveForm").reset();
    notify("Memory saved to Meko Cloud.");
  } catch (error) {
    notify(error.message);
  } finally {
    button.disabled = false;
  }
});

$("mekoSearchForm").addEventListener("submit", async event => {
  event.preventDefault();

  const button = $("mekoSearchButton");
  const container = $("mekoResults");

  button.disabled = true;
  container.textContent = "Searching Meko...";

  try {
    const data = await mekoRequest("/api/meko/search", {
      query: $("mekoQuery").value
    });

    container.replaceChildren();

    if (!data.matches.length) {
      container.textContent = "No matching memories found in Meko.";
      return;
    }

    for (const item of data.matches) {
      const card = node("article", "meko-match");
      card.append(node("p", "", item.text));

      if (typeof item.score === "number") {
        card.append(
          node("small", "", `Meko relevance score: ${item.score.toFixed(3)}`)
        );
      }

      container.append(card);
    }
  } catch (error) {
    container.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

checkMekoStatus();
