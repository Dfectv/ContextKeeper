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
let mekoConnected = false;
let saveInProgress = false;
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
    render();
    return true;
  } catch {
    notify("Browser storage is unavailable or full. Export your memories to keep a copy.");
    render();
    return false;
  }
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
  const visible = filterMemories(memories, "", $("filterCategory").value);
  if (!visible.length) {
    const empty = node("div", "empty-list");
    empty.append(
      node("div", "empty-symbol", "✧"),
      node("strong", "Nothing here yet"),
      node(
        "p",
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
// A clear action is helpful only for an unsaved draft. A change to any
// editor field (including category, pin, or cloud setting) counts as a draft.
function updateClearFormButton() {
  const hasDraft = $("memoryTitle").value !== "" ||
    $("memoryContent").value !== "" ||
    $("memoryTags").value !== "" ||
    $("memoryCategory").selectedIndex !== 0 ||
    $("memoryPinned").checked ||
    $("saveToMeko").checked;
  $("clearFormButton").hidden = editingId !== null || !hasDraft;
  $("clearFormButton").disabled = saveInProgress;
}
function resetEditor() {
  $("memoryForm").reset();
  editingId = null;
  $("saveButton").textContent = "Save memory →";
  $("cancelButton").hidden = true;
  $("editor-title").textContent = "Remember something";
  $("saveToMeko").disabled = !mekoConnected;
  $("cloudHelp").textContent = "Cloud storage is separate: editing or deleting a local note will not change its cloud copy.";
  updateClearFormButton();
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
  $("saveToMeko").checked = false;
  $("saveToMeko").disabled = true;
  $("cloudHelp").textContent = "Edits affect this browser only. To avoid duplicate cloud memories, cloud saving is unavailable while editing.";
  updateClearFormButton();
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
$("memoryForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (saveInProgress) return;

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

  const cloudRequested = !editingId && $("saveToMeko").checked;
  const now = new Date().toISOString();
  const previous = memories.find(x => x.id === editingId);
  const m = validateMemory({
    id: editingId || crypto.randomUUID(), title, content,
    category: $("memoryCategory").value, tags: tagsFromText($("memoryTags").value),
    pinned: $("memoryPinned").checked,
    createdAt: previous?.createdAt || now, updatedAt: now
  });
  if (!m) return;

  const oldMemories = memories;
  const updated = Boolean(editingId);
  memories = updated
    ? memories.map(x => x.id === editingId ? m : x)
    : [m, ...memories];

  saveInProgress = true;
  $("saveButton").disabled = true;
  updateClearFormButton();
  if (!persist()) {
    memories = oldMemories;
    render();
    $("saveButton").disabled = false;
    saveInProgress = false;
    updateClearFormButton();
    return;
  }

  // A browser save succeeds independently of the online copy.
  // Never retry cloud writes automatically, since a timeout can occur after a save.
  let message = updated ? "Memory updated in this browser." : "Memory saved in this browser.";
  if (cloudRequested) {
    try {
      if (!mekoConnected) throw new Error("Meko is not connected.");
      await mekoRequest("/api/meko/memories", { title, content });
      message = "Memory saved in this browser and Meko Cloud.";
    } catch (error) {
      message = `Saved in this browser, but cloud save was not confirmed: ${error.message}`;
    }
  }

  resetEditor();
  $("saveButton").disabled = false;
  saveInProgress = false;
  updateClearFormButton();
  notify(message);
});
$("cancelButton").addEventListener("click", resetEditor);
$("clearFormButton").addEventListener("click", () => {
  if (editingId !== null || saveInProgress) return;
  resetEditor();
  $("memoryTitle").focus();
});
$("memoryForm").addEventListener("input", updateClearFormButton);
$("memoryForm").addEventListener("change", updateClearFormButton);
$("filterCategory").addEventListener("change", render);
$("recallForm").addEventListener("submit", async event => {
  event.preventDefault();
  const query = $("recallQuery").value.trim();
  if (!query) return;
  const results = $("recallResults");
  const submit = $("recallForm").querySelector('button[type="submit"]');
  const local = rankMemories(memories, query, 3);
  results.textContent = "Searching your memories...";
  submit.disabled = true;

  let cloud = [];
  let cloudError = null;
  if (mekoConnected) {
    try {
      const data = await mekoRequest("/api/meko/search", { query });
      cloud = Array.isArray(data.matches) ? data.matches : [];
    } catch (error) {
      cloudError = error.message;
    }
  }

  results.replaceChildren();
  const known = new Set();
  for (const { memory, matched } of local) {
    const card = node("div", "recall-result");
    const top = node("div", "recall-result-top");
    top.append(node("strong", "", memory.title), node("span", "category-pill", "This browser"));
    card.append(top, node("p", "", memory.content),
      node("small", "", `Matched: ${matched.join(", ")} · Saved ${fmtDate(memory.createdAt)}`));
    results.append(card);
    known.add(`${memory.title.trim().toLowerCase()}\n${memory.content.trim().toLowerCase()}`);
  }

  for (const match of cloud) {
    if (typeof match.text !== "string") continue;
    const text = match.text.trim();
    if (!text) continue;
    const format = /^Title:\s*(.*?)\s*\nMemory:\s*([\s\S]*)$/i.exec(text);
    const title = format?.[1]?.trim();
    const content = format?.[2]?.trim();
    if (title && content && known.has(`${title.toLowerCase()}\n${content.toLowerCase()}`)) continue;
    const card = node("div", "recall-result");
    const top = node("div", "recall-result-top");
    top.append(node("strong", "", title || "Cloud memory"), node("span", "category-pill", "Meko Cloud"));
    card.append(top, node("p", "", content || text));
    results.append(card);
    if (title && content) known.add(`${title.toLowerCase()}\n${content.toLowerCase()}`);
  }

  if (!results.children.length) {
    const empty = node("div", "empty-recall");
    empty.append(node("strong", "", "No matching memories yet."),
      node("p", "", "Try different keywords, or save a note about this topic."));
    results.append(empty);
  }
  if (cloudError) results.append(node("p", "cloud-search-warning", `Local results are shown. Meko Cloud search failed: ${cloudError}`));
  submit.disabled = false;
});
$("seedButton").addEventListener("click", () => {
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
        "keyword-based recall, with optional Meko Cloud storage and search.",
      category: "Decision",
      tags: ["contextcon", "architecture"],
      pinned: false
    }
  ];

  // Existing sample titles are never added a second time.
  // Keep existing records unchanged, including user edits.
  const existingTitles = new Set(
    memories.map(memory => memory.title.trim().toLowerCase())
  );

  const missing = samples.filter(
    sample => !existingTitles.has(sample.title.toLowerCase())
  );

  if (missing.length === 0) {
    notify("Example memories are already loaded.");
    return;
  }

  if (memories.length + missing.length > MAX_MEMORIES) {
    notify("Not enough room for the remaining example memories.");
    return;
  }

  const now = new Date().toISOString();

  const additions = missing.map(sample =>
    validateMemory({
      ...sample,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now
    })
  );

  memories = [...additions, ...memories];

  if (persist()) {
    notify(
      `${additions.length} example ${additions.length === 1 ? "memory" : "memories"} added.`
    );
  }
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


// Meko API requests always go through the Node.js backend; the secret key
// is never sent to this browser.
async function mekoRequest(route, payload) {
  const response = await fetch(route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Meko request failed.");
  return data;
}

async function checkMekoStatus() {
  const status = $("mekoStatus");
  try {
    const response = await fetch("/api/meko/status");
    const data = await response.json();
    mekoConnected = Boolean(response.ok && data.configured);
  } catch {
    mekoConnected = false;
  }
  status.textContent = mekoConnected
    ? "Meko connected — optional cloud saving available"
    : "Meko unavailable — saving to this browser only";
  status.classList.toggle("is-connected", mekoConnected);
  if (!mekoConnected) $("saveToMeko").checked = false;
  $("saveToMeko").disabled = !mekoConnected || Boolean(editingId);
}

checkMekoStatus();
