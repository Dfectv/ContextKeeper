/**
 * ContextKeeper legacy note-storage migration browser tests.
 *
 * Run:
 *   node scripts/note-storage-browser-check.mjs
 *
 * Requires the updated ContextKeeper server on localhost:8000.
 *
 * Uses isolated Playwright browser contexts.
 * Does not modify normal Chrome or Edge browser profiles.
 * Meko Cloud requests are mocked to prevent cloud writes.
 */

import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { chromium } from "playwright";

import { createVault } from "../vault-crypto.mjs";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

const BASE = process.env.DEMO_URL || "http://localhost:8000";

const OLD_PLAIN = "contextkeeper.memories.v1";
const NEW_PLAIN = "contextkeeper.notes.v1";

const OLD_VAULT = "contextkeeper.memories.encrypted.v1";
const NEW_VAULT = "contextkeeper.notes.encrypted.v1";

const PASSPHRASE = "temporary-migration-test-2026";

function exampleNote(title, content) {
  return {
    id: crypto.randomUUID(),
    title,
    content,
    category: "Fact",
    tags: ["migration", "test"],
    pinned: false,
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-01T12:00:00.000Z"
  };
}

async function createPage(browser) {
  const context = await browser.newContext();

  const page = await context.newPage();

  page.setDefaultTimeout(15000);

  // No requests to the real Meko service.
  await page.route("**/api/meko/**", route => {
    if (route.request().url().endsWith("/status")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ configured: false })
      });
    }

    return route.abort();
  });

  const response = await page.goto(BASE, {
    waitUntil: "networkidle"
  });

  assert.equal(
    response?.ok(),
    true,
    "Could not load ContextKeeper. Start npm start first."
  );

  await page.waitForFunction(() =>
    document.querySelector("#vaultStatus")
      ?.textContent.includes("Not encrypted")
  );

  return { context, page };
}

async function readStorage(page, keys) {
  return page.evaluate(keys => {
    return Object.fromEntries(
      keys.map(key => [key, localStorage.getItem(key)])
    );
  }, keys);
}

async function waitForStatus(page, prefix) {
  await page.waitForFunction(expected =>
    document.querySelector("#vaultStatus")
      ?.textContent.trim().startsWith(expected),
    prefix
  );
}

async function main() {
  const browser = await chromium.launch({
    headless: true
  });

  const contexts = [];

  try {
    // TEST 1 — Existing unencrypted notes.

    const plain = await createPage(browser);
    contexts.push(plain.context);

    const legacyNote = exampleNote(
      "Legacy Local Note",
      "The original notebook is named Maple 731."
    );

    const originalJSON = JSON.stringify([legacyNote]);

    await plain.page.evaluate(
      ({ key, value }) => {
        localStorage.setItem(key, value);
      },
      { key: OLD_PLAIN, value: originalJSON }
    );

    // Reload triggers the actual application migration.
    await plain.page.reload({
      waitUntil: "networkidle"
    });

    await plain.page.waitForFunction(() =>
      document.querySelector("#totalCount")
        ?.textContent === "1"
    );

    let stored = await readStorage(plain.page, [
      OLD_PLAIN,
      NEW_PLAIN
    ]);

    assert.equal(stored[OLD_PLAIN], null);
    assert.equal(stored[NEW_PLAIN], originalJSON);

    assert.match(
      await plain.page.locator("#noteList").innerText(),
      /Maple 731/
    );

    console.log(
      "PASS: Legacy plaintext notes migrated and displayed"
    );

    // TEST 2 — Migration remains stable after refreshing.

    await plain.page.reload({
      waitUntil: "networkidle"
    });

    await plain.page.waitForFunction(() =>
      document.querySelector("#totalCount")
        ?.textContent === "1"
    );

    stored = await readStorage(plain.page, [
      OLD_PLAIN,
      NEW_PLAIN
    ]);

    assert.equal(stored[OLD_PLAIN], null);
    assert.equal(stored[NEW_PLAIN], originalJSON);

    assert.equal(
      await plain.page.locator("#noteList .note-card").count(),
      1
    );

    console.log(
      "PASS: Plaintext migration survives repeated page loads"
    );

    // TEST 3 — Existing encrypted vault.

    const encrypted = await createPage(browser);
    contexts.push(encrypted.context);

    const privateNote = exampleNote(
      "Legacy Encrypted Note",
      "The protected telescope is named Orion 826."
    );

    // Generate a genuine pre-refactor encrypted envelope.
    // The encryption format is intentionally unchanged.
    const { envelope } = await createVault(
      PASSPHRASE,
      [privateNote]
    );

    const originalVaultJSON = JSON.stringify(envelope);

    await encrypted.page.evaluate(
      ({ key, value }) => {
        localStorage.setItem(key, value);
      },
      {
        key: OLD_VAULT,
        value: originalVaultJSON
      }
    );

    await encrypted.page.reload({
      waitUntil: "networkidle"
    });

    await waitForStatus(encrypted.page, "Locked");

    stored = await readStorage(encrypted.page, [
      OLD_VAULT,
      NEW_VAULT,
      NEW_PLAIN
    ]);

    assert.equal(stored[OLD_VAULT], null);
    assert.equal(stored[NEW_VAULT], originalVaultJSON);
    assert.equal(stored[NEW_PLAIN], null);

    assert.equal(
      await encrypted.page.locator("#noteList .note-card").count(),
      0
    );

    console.log(
      "PASS: Legacy encrypted vault migrated without altering ciphertext"
    );

    // TEST 4 — Original passphrase still unlocks the vault.

    await encrypted.page.locator("#vaultUnlockPassphrase")
      .fill(PASSPHRASE);

    await encrypted.page.locator("#vaultUnlockButton")
      .click();

    await waitForStatus(encrypted.page, "Unlocked");

    assert.match(
      await encrypted.page.locator("#noteList").innerText(),
      /Orion 826/
    );

    console.log(
      "PASS: Migrated vault unlocks with its original passphrase"
    );

    // TEST 5 — Editing still encrypts into the new storage key.

    const beforeEdit = JSON.parse(
      (await readStorage(encrypted.page, [NEW_VAULT]))[NEW_VAULT]
    );

    await encrypted.page.locator("#noteList .note-card")
      .filter({ hasText: "Legacy Encrypted Note" })
      .getByRole("button", { name: "Edit" })
      .click();

    await encrypted.page.locator("#noteContent")
      .fill("The protected telescope is named Orion 827.");

    await encrypted.page.locator("#saveButton")
      .click();

    await encrypted.page.waitForFunction(() =>
      document.querySelector("#noteList")
        ?.textContent.includes("Orion 827")
    );

    const afterEdit = JSON.parse(
      (await readStorage(encrypted.page, [NEW_VAULT]))[NEW_VAULT]
    );

    assert.notEqual(
      afterEdit.iv,
      beforeEdit.iv,
      "Encrypted updates should use a new IV."
    );

    assert.equal(
      (await readStorage(encrypted.page, [OLD_VAULT]))[OLD_VAULT],
      null
    );

    assert.ok(
      !JSON.stringify(afterEdit).includes("Orion 827")
    );

    console.log(
      "PASS: Migrated vault saves encrypted edits using the new key"
    );

    // TEST 6 — Lock, refresh, and unlock the migrated vault.

    await encrypted.page.locator("#vaultLockButton").click();
    await waitForStatus(encrypted.page, "Locked");

    await encrypted.page.reload({
      waitUntil: "networkidle"
    });

    await waitForStatus(encrypted.page, "Locked");

    await encrypted.page.locator("#vaultUnlockPassphrase")
      .fill(PASSPHRASE);

    await encrypted.page.locator("#vaultUnlockButton")
      .click();

    await waitForStatus(encrypted.page, "Unlocked");

    assert.match(
      await encrypted.page.locator("#noteList").innerText(),
      /Orion 827/
    );

    console.log(
      "PASS: Migrated vault retains encrypted edits after refresh"
    );

    // TEST 7 — Conflicting storage entries must not overwrite data.

    const conflict = await createPage(browser);
    contexts.push(conflict.context);

    const oldData = JSON.stringify([
      exampleNote("Old Note", "Keep this original note.")
    ]);

    const newData = JSON.stringify([
      exampleNote("Different Note", "Keep this different note.")
    ]);

    await conflict.page.evaluate(
      ({ oldKey, newKey, oldData, newData }) => {
        localStorage.setItem(oldKey, oldData);
        localStorage.setItem(newKey, newData);
      },
      {
        oldKey: OLD_PLAIN,
        newKey: NEW_PLAIN,
        oldData,
        newData
      }
    );

    const errorPromise = conflict.page.waitForEvent(
      "pageerror",
      { timeout: 15000 }
    );

    await conflict.page.reload({
      waitUntil: "networkidle"
    });

    const migrationError = await errorPromise;

    assert.match(
      migrationError.message,
      /storage migration conflict/i
    );

    stored = await readStorage(conflict.page, [
      OLD_PLAIN,
      NEW_PLAIN
    ]);

    assert.equal(stored[OLD_PLAIN], oldData);
    assert.equal(stored[NEW_PLAIN], newData);

    console.log(
      "PASS: Conflicting entries are preserved instead of overwritten"
    );

    console.log(
      "\nALL NOTE-STORAGE BROWSER MIGRATION CHECKS PASSED"
    );

  } finally {
    for (const context of contexts) {
      await context.close();
    }

    await browser.close();
  }
}

main().catch(error => {
  console.error("\nNOTE-STORAGE MIGRATION CHECK FAILED:");
  console.error(error);
  process.exitCode = 1;
});
