import test from "node:test";
import assert from "node:assert/strict";

import {
  migrateNoteStorage,
  LEGACY_NOTES_KEY,
  NOTES_STORAGE_KEY,
  LEGACY_VAULT_KEY,
  NOTES_VAULT_KEY
} from "../note-storage-migration.mjs";

class TestStorage {
  constructor(initial = {}) {
    this.entries = new Map(Object.entries(initial));
    this.failSetFor = null;
    this.failRemoveFor = null;
  }

  getItem(key) {
    return this.entries.has(key)
      ? this.entries.get(key)
      : null;
  }

  setItem(key, value) {
    if (key === this.failSetFor) {
      throw new Error("Simulated storage write failure.");
    }

    this.entries.set(key, String(value));
  }

  removeItem(key) {
    if (key === this.failRemoveFor) {
      throw new Error("Simulated storage removal failure.");
    }

    this.entries.delete(key);
  }
}

const exampleNotes = JSON.stringify([
  {
    id: "note-one",
    title: "Project deadline",
    content: "Submit the assignment on Friday.",
    category: "Fact",
    tags: ["school"],
    pinned: false
  }
]);

// Structurally valid envelope used only for migration tests.
// No decryption is performed or claimed in these tests.
const exampleVault = JSON.stringify({
  format: "contextkeeper.encrypted.v1",
  version: 1,
  kdf: "PBKDF2-SHA-256",
  iterations: 600000,
  cipher: "AES-256-GCM",
  salt: Buffer.alloc(16, 1).toString("base64"),
  iv: Buffer.alloc(12, 2).toString("base64"),
  data: Buffer.alloc(32, 3).toString("base64")
});

test("migrates legacy plaintext notes without changing data", () => {
  const storage = new TestStorage({
    [LEGACY_NOTES_KEY]: exampleNotes
  });

  const result = migrateNoteStorage(storage);

  assert.deepEqual(result, ["unencrypted notes"]);
  assert.equal(storage.getItem(NOTES_STORAGE_KEY), exampleNotes);
  assert.equal(storage.getItem(LEGACY_NOTES_KEY), null);
});

test("migrates legacy encrypted vault without changing ciphertext", () => {
  const storage = new TestStorage({
    [LEGACY_VAULT_KEY]: exampleVault
  });

  const result = migrateNoteStorage(storage);

  assert.deepEqual(result, ["encrypted vault"]);
  assert.equal(storage.getItem(NOTES_VAULT_KEY), exampleVault);
  assert.equal(storage.getItem(LEGACY_VAULT_KEY), null);
});

test("rejects simultaneous legacy plaintext and encrypted vault data", () => {
  const storage = new TestStorage({
    [LEGACY_NOTES_KEY]: exampleNotes,
    [LEGACY_VAULT_KEY]: exampleVault
  });

  assert.throws(
    () => migrateNoteStorage(storage),
    /conflicting unencrypted notes and encrypted vault/i
  );

  assert.equal(storage.getItem(LEGACY_NOTES_KEY), exampleNotes);
  assert.equal(storage.getItem(LEGACY_VAULT_KEY), exampleVault);
  assert.equal(storage.getItem(NOTES_STORAGE_KEY), null);
  assert.equal(storage.getItem(NOTES_VAULT_KEY), null);
});

test("rejects a new plaintext library alongside a legacy vault", () => {
  const storage = new TestStorage({
    [NOTES_STORAGE_KEY]: exampleNotes,
    [LEGACY_VAULT_KEY]: exampleVault
  });

  assert.throws(
    () => migrateNoteStorage(storage),
    /conflicting/i
  );

  assert.equal(storage.getItem(NOTES_STORAGE_KEY), exampleNotes);
  assert.equal(storage.getItem(LEGACY_VAULT_KEY), exampleVault);
  assert.equal(storage.getItem(NOTES_VAULT_KEY), null);
});

test("rejects legacy plaintext alongside a new encrypted vault", () => {
  const storage = new TestStorage({
    [LEGACY_NOTES_KEY]: exampleNotes,
    [NOTES_VAULT_KEY]: exampleVault
  });

  assert.throws(
    () => migrateNoteStorage(storage),
    /conflicting/i
  );

  assert.equal(storage.getItem(LEGACY_NOTES_KEY), exampleNotes);
  assert.equal(storage.getItem(NOTES_VAULT_KEY), exampleVault);
  assert.equal(storage.getItem(NOTES_STORAGE_KEY), null);
});

test("does nothing when there are no legacy keys", () => {
  const storage = new TestStorage({
    [NOTES_STORAGE_KEY]: exampleNotes
  });

  assert.deepEqual(migrateNoteStorage(storage), []);
  assert.equal(storage.getItem(NOTES_STORAGE_KEY), exampleNotes);
});

test("can be run repeatedly without duplicating data", () => {
  const storage = new TestStorage({
    [LEGACY_NOTES_KEY]: exampleNotes
  });

  assert.deepEqual(migrateNoteStorage(storage), ["unencrypted notes"]);
  assert.deepEqual(migrateNoteStorage(storage), []);
  assert.equal(storage.entries.size, 1);
});

test("rejects conflicting destination data", () => {
  const differentNotes = JSON.stringify([
    { title: "Other note", content: "Different information." }
  ]);

  const storage = new TestStorage({
    [LEGACY_NOTES_KEY]: exampleNotes,
    [NOTES_STORAGE_KEY]: differentNotes
  });

  assert.throws(
    () => migrateNoteStorage(storage),
    /conflict/i
  );

  assert.equal(storage.getItem(LEGACY_NOTES_KEY), exampleNotes);
  assert.equal(storage.getItem(NOTES_STORAGE_KEY), differentNotes);
});

test("does not delete original notes when writing fails", () => {
  const storage = new TestStorage({
    [LEGACY_NOTES_KEY]: exampleNotes
  });

  storage.failSetFor = NOTES_STORAGE_KEY;

  assert.throws(
    () => migrateNoteStorage(storage),
    /write failure/
  );

  assert.equal(storage.getItem(LEGACY_NOTES_KEY), exampleNotes);
  assert.equal(storage.getItem(NOTES_STORAGE_KEY), null);
});

test("retains source when legacy key removal fails", () => {
  const storage = new TestStorage({
    [LEGACY_NOTES_KEY]: exampleNotes
  });

  storage.failRemoveFor = LEGACY_NOTES_KEY;

  assert.throws(
    () => migrateNoteStorage(storage),
    /removal failure/
  );

  assert.equal(storage.getItem(LEGACY_NOTES_KEY), exampleNotes);
  assert.equal(storage.getItem(NOTES_STORAGE_KEY), exampleNotes);
});

test("rejects malformed plaintext without deleting it", () => {
  const invalid = "{not-valid-json";

  const storage = new TestStorage({
    [LEGACY_NOTES_KEY]: invalid
  });

  assert.throws(
    () => migrateNoteStorage(storage),
    /invalid JSON/
  );

  assert.equal(storage.getItem(LEGACY_NOTES_KEY), invalid);
  assert.equal(storage.getItem(NOTES_STORAGE_KEY), null);
});

test("rejects unsupported encrypted vault formats", () => {
  const invalidVault = JSON.stringify({
    format: "unknown.format",
    version: 99
  });

  const storage = new TestStorage({
    [LEGACY_VAULT_KEY]: invalidVault
  });

  assert.throws(
    () => migrateNoteStorage(storage),
    /unsupported encrypted vault/i
  );

  assert.equal(storage.getItem(LEGACY_VAULT_KEY), invalidVault);
  assert.equal(storage.getItem(NOTES_VAULT_KEY), null);
});

test("preflights both keys before changing either one", () => {
  const storage = new TestStorage({
    [LEGACY_NOTES_KEY]: exampleNotes,
    [LEGACY_VAULT_KEY]: exampleVault,
    [NOTES_VAULT_KEY]: "conflicting encrypted data"
  });

  assert.throws(
    () => migrateNoteStorage(storage),
    /conflict/i
  );

  assert.equal(storage.getItem(LEGACY_NOTES_KEY), exampleNotes);
  assert.equal(storage.getItem(NOTES_STORAGE_KEY), null);
  assert.equal(storage.getItem(LEGACY_VAULT_KEY), exampleVault);
});
