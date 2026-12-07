import {
  CATEGORIES,
  STORAGE_KEY,
  MAX_NOTES,
  filterNotes,
  parseImportedNotes,
  rankNotes,
  tagsFromText,
  validateNote
} from "./note-core.mjs";
import {
  VAULT_STORAGE_KEY, createVault, encryptVault, unlockVault, parseVaultEnvelope
} from "./vault-crypto.mjs";
import { migrateNoteStorage } from "./note-storage-migration.mjs";

const $ = id => document.getElementById(id);
let notes = [];
let editingId = null;
let toastTimer;
let mekoConnected = false;
let saveInProgress = false;
let persistenceBusy = false;
let vaultTransitionBusy = false;
// Migrate legacy storage before deciding whether the vault is enabled.
// On conflicts or invalid storage, fail closed rather than lose data.
migrateNoteStorage(localStorage);
let vaultEnabled = localStorage.getItem(VAULT_STORAGE_KEY) !== null;
let vaultKey = null; // In-note only; never save to localStorage.
let searchGeneration = 0;

const vaultLocked = () => vaultEnabled && vaultKey === null;
const localReadAllowed = () => !vaultLocked() && !vaultTransitionBusy;
const localWriteAllowed = () => localReadAllowed() && !persistenceBusy && !saveInProgress;

function notify(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-visible"), 3200);
}

function load() {
  if (vaultEnabled) {
    // An encrypted vault is always locked after reloading the page.
    notes = [];
  } else {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      notes = Array.isArray(data)
        ? data.slice(0, MAX_NOTES).map(validateNote).filter(Boolean)
        : [];
    } catch {
      notes = [];
      notify("Saved data couldn't be read. No existing data was deleted.");
    }
  }
  render();
  syncVaultUI();
}

/** Persist a replacement snapshot before changing the in-note collection. */
async function commitNotes(next) {
  if (!localWriteAllowed()) {
    notify(vaultLocked() ? "Unlock your vault first." : "Finish the current action first.");
    return false;
  }
  persistenceBusy = true;
  syncVaultUI();
  try {
    if (vaultEnabled) {
      const previousEnvelope = parseVaultEnvelope(localStorage.getItem(VAULT_STORAGE_KEY));
      const envelope = await encryptVault(vaultKey, next, previousEnvelope);
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
      // The legacy plaintext key must never be used after vault activation.
      if (localStorage.getItem(STORAGE_KEY) !== null) {
        throw new Error("A plaintext storage entry still exists; review your local data.");
      }
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
    notes = next;
    render();
    return true;
  } catch (error) {
    notify(`Note changes could not be saved: ${error.message}`);
    return false;
  } finally {
    persistenceBusy = false;
    syncVaultUI();
  }
}

function downloadJSON(data, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json"
  }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function resetRecallResults() {
  searchGeneration++;
  const container = $("recallResults");
  container.replaceChildren();
  const info = node("div", "empty-recall");
  info.append(node("strong", "", vaultLocked() ? "Your local vault is locked." : "Your notes are ready."));
  info.append(node("p", "", vaultLocked()
    ? "Unlock the vault to search local notes. Meko Cloud search is separate."
    : "Search your saved notes above."));
  container.append(info);
}

function syncVaultUI() {
  const locked = vaultLocked();
  if (locked) $("vaultDetails").open = true;
  $("vaultSetupForm").hidden = vaultEnabled;
  $("vaultUnlockForm").hidden = !locked;
  $("vaultActiveControls").hidden = !vaultEnabled || locked;
  $("vaultBackupControls").hidden = !vaultEnabled;
  $("vaultStatus").textContent = !vaultEnabled
    ? "Not encrypted — local notes are readable in this browser's storage."
    : locked ? "Locked — local notes are encrypted and hidden."
    : "Unlocked — local notes are encrypted when stored.";
  $("vaultStatus").classList.toggle("is-connected", vaultEnabled && !locked);
  $("vaultSetupButton").disabled = vaultTransitionBusy || persistenceBusy || saveInProgress;
  $("vaultUnlockButton").disabled = vaultTransitionBusy;
  $("vaultLockButton").disabled = vaultTransitionBusy || persistenceBusy || saveInProgress;
  $("vaultBackupButton").disabled = vaultTransitionBusy || persistenceBusy;
  $("vaultRestoreButton").disabled = vaultTransitionBusy || persistenceBusy || saveInProgress;
  const disabled = locked || vaultTransitionBusy || persistenceBusy;
  ["noteTitle", "noteContent", "noteCategory", "noteTags", "notePinned",
    "filterCategory", "seedButton", "importFile", "clearButton"].forEach(id => {
    $(id).disabled = disabled;
  });
  $("saveButton").disabled = disabled || saveInProgress;
  $("saveToMeko").disabled = disabled || !mekoConnected || editingId !== null;
  $("cancelButton").disabled = disabled;
  $("clearFormButton").disabled = disabled || saveInProgress;
  $("exportButton").hidden = vaultEnabled;
  $("exportButton").disabled = disabled;
  $("libraryStorageNote").textContent = !vaultEnabled
    ? "Your library is stored in this browser without encryption. Cloud copies are separate."
    : locked
      ? "Local notes are encrypted and locked. Cloud copies are managed separately."
      : "Your local library is encrypted. Meko Cloud copies are not protected by this vault.";
  updateClearFormButton();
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
  const locked = vaultLocked();
  $("totalCount").textContent = locked ? "—" : notes.length;
  $("pinnedCount").textContent = locked ? "—" : notes.filter(x => x.pinned).length;
  $("categoryCount").textContent = locked ? "—" : new Set(notes.map(x => x.category)).size;
  const list = $("noteList");
  list.replaceChildren();
  if (locked) {
    const info = node("div", "empty-list");
    info.append(node("strong", "", "Encrypted local vault is locked"),
      node("p", "", "Unlock your vault above to view your saved notes."));
    list.append(info);
    return;
  }
  const visible = filterNotes(notes, "", $("filterCategory").value);
  if (!visible.length) {
    const empty = node("div", "empty-list");
    empty.append(
      node("div", "empty-symbol", "✧"),
      node("strong", "", "Nothing here yet"),
      node(
        "p",
        notes.length
          ? "Try a different search or category."
          : "Save your first note or load examples above."
      )
    );
    list.append(empty);
    return;
  }
  visible.forEach(m => {
    const card = node("article", "note-card");
    const header = node("div", "note-header");
    header.append(
      node("span", `category-pill category-${m.category.toLowerCase()}`, m.category)
    );
    header.append(
      button(m.pinned ? "★ Pinned" : "☆ Pin", "pin-button", async () => {
        if (!localWriteAllowed()) return;
        const next = notes.map(x => x.id === m.id
          ? { ...x, pinned: !x.pinned, updatedAt: new Date().toISOString() }
          : x);
        await commitNotes(next);
      })
    );
    card.append(header, node("h3", "", m.title), node("p", "note-text", m.content));
    if (m.tags.length) {
      const tags = node("div", "tag-list");
      m.tags.forEach(t => tags.append(node("span", "tag", `#${t}`)));
      card.append(tags);
    }
    const footer = node("div", "note-footer");
    const actions = node("div", "note-actions");
    actions.append(
      button("Edit", "small-action", () => beginEdit(m.id)),
      button("Delete", "small-action delete-action", () => removeNote(m.id))
    );
    footer.append(node("small", "", `Updated ${fmtDate(m.updatedAt)}`), actions);
    card.append(footer);
    list.append(card);
  });
}

// A clear action is helpful only for an unsaved draft. A change to any
// editor field (including category, pin, or cloud setting) counts as a draft.
function updateClearFormButton() {
  const hasDraft = $("noteTitle").value !== "" ||
    $("noteContent").value !== "" ||
    $("noteTags").value !== "" ||
    $("noteCategory").selectedIndex !== 0 ||
    $("notePinned").checked ||
    $("saveToMeko").checked;
  $("clearFormButton").hidden = editingId !== null || !hasDraft;
  $("clearFormButton").disabled = saveInProgress || persistenceBusy || vaultLocked();
}

function resetEditor() {
  $("noteForm").reset();
  editingId = null;
  $("saveButton").textContent = "Save note →";
  $("cancelButton").hidden = true;
  $("editor-title").textContent = "Write a note";
  $("saveToMeko").disabled = !mekoConnected;
  $("cloudHelp").textContent = "Cloud storage is separate: editing or deleting a local note will not change its cloud copy.";
  updateClearFormButton();
  syncVaultUI();
}

function beginEdit(id) {
  if (!localReadAllowed()) return;
  const m = notes.find(x => x.id === id);
  if (!m)
    return;
  editingId = id;
  $("noteTitle").value = m.title;
  $("noteContent").value = m.content;
  $("noteCategory").value = m.category;
  $("noteTags").value = m.tags.join(", ");
  $("notePinned").checked = m.pinned;
  $("saveButton").textContent = "Update note →";
  $("cancelButton").hidden = false;
  $("editor-title").textContent = "Edit note";
  $("saveToMeko").checked = false;
  $("saveToMeko").disabled = true;
  $("cloudHelp").textContent = "Edits affect this browser only. To avoid duplicate cloud notes, cloud saving is unavailable while editing.";
  updateClearFormButton();
  $("editor").scrollIntoView({ behavior: "smooth" });
  $("noteTitle").focus({ preventScroll: true });
}

async function removeNote(id) {
  if (!localWriteAllowed()) return;
  const m = notes.find(x => x.id === id);
  if (!m || !confirm(`Delete “${m.title}”? This can't be undone.`)) return;
  const next = notes.filter(x => x.id !== id);
  if (await commitNotes(next)) {
    if (editingId === id) resetEditor();
    notify("Note deleted from this browser.");
  }
}

$("noteForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!localWriteAllowed()) {
    notify(vaultLocked() ? "Unlock your vault first." : "Finish the current action first.");
    return;
  }

  const title = $("noteTitle").value.trim();
  const content = $("noteContent").value.trim();
  if (!title || !content) {
    notify("Enter a title and note details.");
    return;
  }
  if (!editingId && notes.length >= MAX_NOTES) {
    notify("Note limit reached. Export or delete some notes.");
    return;
  }

  const cloudRequested = !editingId && $("saveToMeko").checked;
  const now = new Date().toISOString();
  const previous = notes.find(x => x.id === editingId);
  const m = validateNote({
    id: editingId || crypto.randomUUID(), title, content,
    category: $("noteCategory").value, tags: tagsFromText($("noteTags").value),
    pinned: $("notePinned").checked,
    createdAt: previous?.createdAt || now, updatedAt: now
  });
  if (!m) return;

  const updated = Boolean(editingId);
  const next = updated
    ? notes.map(x => x.id === editingId ? m : x)
    : [m, ...notes];

  if (!(await commitNotes(next))) return;
  saveInProgress = true;
  syncVaultUI();

  // A browser save succeeds independently of the online copy.
  // Never retry cloud writes automatically, since a timeout can occur after a save.
  let message = updated ? "Note updated in this browser." : "Note saved in this browser.";
  if (cloudRequested) {
    try {
      if (!mekoConnected) throw new Error("Meko is not connected.");
      await mekoRequest("/api/meko/notes", { title, content });
      message = "Note saved in this browser and Meko Cloud.";
    } catch (error) {
      message = `Saved in this browser, but cloud save was not confirmed: ${error.message}`;
    }
  }

  resetEditor();
  saveInProgress = false;
  syncVaultUI();
  notify(message);
});
$("cancelButton").addEventListener("click", resetEditor);
$("clearFormButton").addEventListener("click", () => {
  if (editingId !== null || !localWriteAllowed()) return;
  resetEditor();
  $("noteTitle").focus();
});
$("noteForm").addEventListener("input", updateClearFormButton);
$("noteForm").addEventListener("change", updateClearFormButton);
$("filterCategory").addEventListener("change", render);
$("saveToMeko").addEventListener("change", () => {
  if (vaultEnabled && $("saveToMeko").checked && !confirm(
    "Meko Cloud copies are NOT protected by your local vault encryption. Send this note to Meko Cloud anyway?"
  )) $("saveToMeko").checked = false;
  updateClearFormButton();
});
$("recallForm").addEventListener("submit", async event => {
  event.preventDefault();
  const query = $("recallQuery").value.trim();
  if (!query) return;
  const results = $("recallResults");
  const submit = $("recallForm").querySelector('button[type="submit"]');
  const generation = ++searchGeneration;
  const local = vaultLocked() ? [] : rankNotes(notes, query, 3);
  results.textContent = "Searching your notes...";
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

  if (generation !== searchGeneration) {
    submit.disabled = false;
    return;
  }
  results.replaceChildren();
  const known = new Set();
  for (const { note, matched } of local) {
    const card = node("div", "recall-result");
    const top = node("div", "recall-result-top");
    top.append(node("strong", "", note.title), node("span", "category-pill", "This browser"));
    card.append(top, node("p", "", note.content),
      node("small", "", `Matched: ${matched.join(", ")} · Saved ${fmtDate(note.createdAt)}`));
    results.append(card);
    known.add(`${note.title.trim().toLowerCase()}\n${note.content.trim().toLowerCase()}`);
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
    top.append(node("strong", "", title || "Cloud note"), node("span", "category-pill", "Meko Cloud"));
    card.append(top, node("p", "", content || text));
    results.append(card);
    if (title && content) known.add(`${title.toLowerCase()}\n${content.toLowerCase()}`);
  }

  if (!results.children.length) {
    const empty = node("div", "empty-recall");
    empty.append(node("strong", "", "No matching notes yet."),
      node("p", "", "Try different keywords, or save a note about this topic."));
    results.append(empty);
  }
  if (cloudError) results.append(node("p", "cloud-search-warning", `Local results are shown. Meko Cloud search failed: ${cloudError}`));
  submit.disabled = false;
});

$("seedButton").addEventListener("click", async () => {
  if (!localWriteAllowed()) return;
  const samples = [
    {
      title: "CSC 193A final project",
      content:
        "My final assignment is due December 11, 2026. I registered for " +
        "ContextCon: Remember Everything and will demonstrate an original " +
        "web programming prototype.",
      category: "Fact", tags: ["school", "deadline"], pinned: true
    },
    {
      title: "Preferred frontend tools",
      content:
        "For small web prototypes, I prefer vanilla HTML, CSS, and " +
        "JavaScript so the project is easy to run and explain.",
      category: "Preference", tags: ["web", "tools"], pinned: false
    },
    {
      title: "ContextKeeper project decision",
      content:
        "The first version will use localStorage for persistence and " +
        "keyword-based recall, with optional Meko Cloud storage and search.",
      category: "Decision", tags: ["contextcon", "architecture"], pinned: false
    }
  ];

  // Recognize both titles of the project-decision example so existing
  // browser libraries don't receive a duplicate after the terminology change.
  // Do not rename or overwrite a note that the user has already saved.
  const existingTitles = new Set(notes.map(m => m.title.trim().toLowerCase()));
  const missing = samples.filter(s => {
    const title = s.title.trim().toLowerCase();
    if (existingTitles.has(title)) return false;
    if (title === "contextkeeper project decision") {
      return !existingTitles.has("note project decision");
    }
    return true;
  });

  if (!missing.length) {
    notify("Example notes are already loaded.");
    return;
  }
  if (notes.length + missing.length > MAX_NOTES) {
    notify("Not enough room for the remaining example notes.");
    return;
  }
  const now = new Date().toISOString();
  const additions = missing.map(s => validateNote({
    ...s, id: crypto.randomUUID(), createdAt: now, updatedAt: now
  }));
  if (await commitNotes([...additions, ...notes])) {
    notify(`${additions.length} example ${additions.length === 1 ? "note" : "notes"} added.`);
  }
});

$("exportButton").addEventListener("click", () => {
  if (vaultEnabled) {
    notify("Use Download encrypted backup in the Security section.");
    return;
  }
  if (!notes.length) {
    notify("Save some notes before exporting.");
    return;
  }
  downloadJSON({ app: "ContextKeeper", version: 1,
    exportedAt: new Date().toISOString(), notes },
  "contextkeeper-notes.json");
  notify("Unencrypted JSON backup downloaded. Store this file securely.");
});

$("importFile").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file || !localWriteAllowed()) return;
  if (file.size > 1_000_000) {
    notify("Please choose a JSON file under 1 MB.");
    return;
  }
  try {
    const incoming = parseImportedNotes(await file.text());
    const ids = new Set(notes.map(x => x.id));
    const unique = [];
    for (const item of incoming) {
      if (!ids.has(item.id) && unique.length < MAX_NOTES - notes.length) {
        ids.add(item.id);
        unique.push(item);
      }
    }
    if (await commitNotes([...notes, ...unique])) {
      notify(`Imported ${unique.length} notes${vaultEnabled ? " into your encrypted vault" : ""}.`);
    }
  } catch {
    notify("Couldn't import the JSON file. Check its format.");
  }
});

$("clearButton").addEventListener("click", async () => {
  if (!localWriteAllowed() || !notes.length) return;
  if (!confirm("Delete every local note? Meko Cloud copies will not be deleted. Export a backup first if needed.")) return;
  if (await commitNotes([])) {
    resetEditor();
    resetRecallResults();
    notify("All local notes deleted.");
  }
});

// Local vault setup: encrypt, verify, then remove legacy plaintext.
$("vaultSetupForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (vaultEnabled || !localWriteAllowed()) return;
  const passphrase = $("vaultNewPassphrase").value;
  const confirmation = $("vaultConfirmPassphrase").value;
  if (passphrase !== confirmation) {
    notify("Passphrases do not match.");
    return;
  }
  if (notes.length && !$("vaultBackupConfirmed").checked) {
    notify("Export your existing notes and confirm the backup first.");
    return;
  }
  vaultTransitionBusy = true;
  syncVaultUI();
  try {
    const { key, envelope } = await createVault(passphrase, notes);
    const restored = await unlockVault(passphrase, envelope);
    if (JSON.stringify(restored.notes) !== JSON.stringify(notes)) {
      throw new Error("Encrypted backup verification failed. No plaintext was deleted.");
    }
    // Never remove plaintext until ciphertext exists AND was decrypted successfully.
    localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
    localStorage.removeItem(STORAGE_KEY);
    if (localStorage.getItem(STORAGE_KEY) !== null) {
      throw new Error("Plaintext removal was not confirmed. Review browser storage.");
    }
    vaultKey = key;
    vaultEnabled = true;
    $("vaultSetupForm").reset();
    resetEditor();
    notify("Encrypted vault enabled. Keep your passphrase and backup safe.");
  } catch (error) {
    // If plaintext remains, roll back the new vault rather than claiming success.
    if (localStorage.getItem(STORAGE_KEY) !== null) {
      try { localStorage.removeItem(VAULT_STORAGE_KEY); } catch { /* show error below */ }
    }
    notify(`Vault setup failed: ${error.message}`);
  } finally {
    vaultTransitionBusy = false;
    syncVaultUI();
    render();
  }
});

$("vaultUnlockForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!vaultLocked() || vaultTransitionBusy) return;
  vaultTransitionBusy = true;
  syncVaultUI();
  try {
    const decrypted = await unlockVault(
      $("vaultUnlockPassphrase").value,
      localStorage.getItem(VAULT_STORAGE_KEY)
    );
    const validated = decrypted.notes.map(validateNote);
    if (validated.some(x => !x)) throw new Error("The vault contains invalid notes.");
    vaultKey = decrypted.key;
    notes = validated;
    $("vaultUnlockForm").reset();
    resetRecallResults();
    notify("Encrypted vault unlocked.");
  } catch {
    notify("Could not unlock vault. Check the passphrase and backup integrity.");
  } finally {
    vaultTransitionBusy = false;
    syncVaultUI();
    render();
  }
});

$("vaultLockButton").addEventListener("click", () => {
  if (!vaultEnabled || vaultLocked() || !localWriteAllowed()) return;
  vaultKey = null;
  notes = [];
  resetEditor();
  resetRecallResults();
  render();
  syncVaultUI();
  notify("Encrypted vault locked.");
});

$("vaultBackupButton").addEventListener("click", () => {
  if (!vaultEnabled || vaultTransitionBusy) return;
  try {
    const data = parseVaultEnvelope(localStorage.getItem(VAULT_STORAGE_KEY));
    downloadJSON(data, "contextkeeper-encrypted-vault.json");
    notify("Encrypted vault backup downloaded. Keep it and your passphrase safe.");
  } catch {
    notify("Unable to read the encrypted vault backup.");
  }
});

// Restore only after the supplied passphrase successfully decrypts the selected file.
$("vaultRestoreForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (vaultTransitionBusy || persistenceBusy || saveInProgress) return;
  const file = $("vaultRestoreFile").files?.[0];
  const passphrase = $("vaultRestorePassphrase").value;
  if (!file || !passphrase || file.size > 3_000_000) {
    notify("Choose an encrypted backup under 3 MB and enter its passphrase.");
    return;
  }
  vaultTransitionBusy = true;
  syncVaultUI();
  try {
    const envelope = parseVaultEnvelope(await file.text());
    const decrypted = await unlockVault(passphrase, envelope);
    const validated = decrypted.notes.map(validateNote);
    if (validated.some(x => !x)) throw new Error("Invalid notes in encrypted backup.");
    if (!confirm("Replace ALL local ContextKeeper notes with this encrypted backup? Back up your current library first. Meko Cloud is unchanged.")) return;
    const oldVault = localStorage.getItem(VAULT_STORAGE_KEY);
    const oldPlain = localStorage.getItem(STORAGE_KEY);
    try {
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
      localStorage.removeItem(STORAGE_KEY);
      if (localStorage.getItem(STORAGE_KEY) !== null) throw new Error("Plaintext cleanup failed.");
    } catch (error) {
      try {
        if (oldVault === null) localStorage.removeItem(VAULT_STORAGE_KEY);
        else localStorage.setItem(VAULT_STORAGE_KEY, oldVault);
        if (oldPlain !== null) localStorage.setItem(STORAGE_KEY, oldPlain);
      } catch { /* Failed rollback must be reported. */ }
      throw error;
    }
    vaultEnabled = true;
    vaultKey = decrypted.key;
    notes = validated;
    $("vaultRestoreForm").reset();
    resetEditor();
    resetRecallResults();
    notify("Encrypted backup restored and unlocked.");
  } catch (error) {
    notify(`Restore failed; check your backup and passphrase: ${error.message}`);
  } finally {
    vaultTransitionBusy = false;
    syncVaultUI();
    render();
  }
});

load();

// Another tab may update or restore the encrypted vault. Never keep editing
// from a stale unlocked snapshot; require a fresh unlock instead.
window.addEventListener("storage", event => {
  if (event.key === VAULT_STORAGE_KEY) {
    vaultEnabled = event.newValue !== null;
    vaultKey = null;
    notes = [];
    resetEditor();
    resetRecallResults();
    render();
    syncVaultUI();
    notify("Local vault changed in another tab. Unlock it again to continue.");
  } else if (event.key === STORAGE_KEY && !vaultEnabled) {
    load();
  }
});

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
  syncVaultUI();
}

checkMekoStatus();
