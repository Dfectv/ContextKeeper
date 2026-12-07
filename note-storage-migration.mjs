/**
 * ContextKeeper note storage-key migration.
 *
 * Renames browser storage keys without modifying the stored data.
 * The encrypted vault envelope and its encryption format are preserved.
 *
 * No existing storage entry is removed until the destination has
 * been written and verified.
 */

import { parseVaultEnvelope } from "./vault-crypto.mjs";

export const LEGACY_NOTES_KEY = "contextkeeper.memories.v1";
export const NOTES_STORAGE_KEY = "contextkeeper.notes.v1";

export const LEGACY_VAULT_KEY = "contextkeeper.memories.encrypted.v1";
export const NOTES_VAULT_KEY = "contextkeeper.notes.encrypted.v1";

function validatePlainNotes(raw) {
  let notes;

  try {
    notes = JSON.parse(raw);
  } catch {
    throw new Error("Existing unencrypted notes contain invalid JSON.");
  }

  if (
    !Array.isArray(notes) ||
    notes.length > 250 ||
    notes.some(note =>
      !note ||
      typeof note !== "object" ||
      Array.isArray(note) ||
      typeof note.title !== "string" ||
      !note.title.trim() ||
      typeof note.content !== "string" ||
      !note.content.trim()
    )
  ) {
    throw new Error("Existing unencrypted notes have an invalid format.");
  }
}

function validateEncryptedVault(raw) {
  // Validate the envelope without changing ciphertext, salt, or IV.
  // The user's passphrase is still required to decrypt the vault.
  parseVaultEnvelope(raw);
}

const migrations = [
  {
    name: "unencrypted notes",
    from: LEGACY_NOTES_KEY,
    to: NOTES_STORAGE_KEY,
    validate: validatePlainNotes
  },
  {
    name: "encrypted vault",
    from: LEGACY_VAULT_KEY,
    to: NOTES_VAULT_KEY,
    validate: validateEncryptedVault
  }
];

/**
 * Migrate storage keys in the provided Storage-compatible object.
 *
 * Returns names of migrated entries.
 *
 * Important:
 * - Does not decrypt or re-encrypt existing notes.
 * - Does not overwrite conflicting destination data.
 * - Verifies copied data before deleting a source key.
 * - Can safely be run again after a successful migration.
 */
export function migrateNoteStorage(storage) {
  if (
    !storage ||
    typeof storage.getItem !== "function" ||
    typeof storage.setItem !== "function" ||
    typeof storage.removeItem !== "function"
  ) {
    throw new TypeError("A Storage-compatible object is required.");
  }

  // Never silently use an encrypted vault while a separate
  // readable note library also exists. Preserve both entries and
  // require the user to resolve the conflicting storage state.
  const hasPlaintext = [
    LEGACY_NOTES_KEY,
    NOTES_STORAGE_KEY
  ].some(key => storage.getItem(key) !== null);

  const hasEncryptedVault = [
    LEGACY_VAULT_KEY,
    NOTES_VAULT_KEY
  ].some(key => storage.getItem(key) !== null);

  if (hasPlaintext && hasEncryptedVault) {
    throw new Error(
      "Conflicting unencrypted notes and encrypted vault entries detected. " +
      "No data was changed. Back up both entries before resolving the conflict."
    );
  }

  // Preflight all migrations before modifying any keys.
  const pending = [];

  for (const migration of migrations) {
    const original = storage.getItem(migration.from);

    if (original === null) continue;

    migration.validate(original);

    const destination = storage.getItem(migration.to);

    if (destination !== null && destination !== original) {
      throw new Error(
        `Storage migration conflict for ${migration.name}. ` +
        "Both old and new keys contain different data. " +
        "No existing entry was overwritten."
      );
    }

    pending.push({
      ...migration,
      original,
      destinationExists: destination !== null
    });
  }

  const migrated = [];

  for (const item of pending) {
    // Copy first. An existing identical destination needs no rewrite.
    if (!item.destinationExists) {
      storage.setItem(item.to, item.original);
    }

    // Verify exact contents. Encrypted bytes must remain unchanged.
    if (storage.getItem(item.to) !== item.original) {
      throw new Error(
        `Could not verify migration of ${item.name}. ` +
        "The original storage entry was retained."
      );
    }

    // Only now remove the legacy entry.
    storage.removeItem(item.from);

    if (storage.getItem(item.from) !== null) {
      throw new Error(
        `Could not remove the legacy key for ${item.name}. ` +
        "Check browser storage before continuing."
      );
    }

    migrated.push(item.name);
  }

  return migrated;
}
