/**
 * ContextKeeper encrypted-vault browser regression checks.
 *
 * Run: node scripts/vault-browser-check.mjs
 *
 * Requires npm start and Playwright/Chromium.
 *
 * Tests use isolated browser contexts.
 * Meko Cloud requests are mocked to prevent cloud writes.
 */

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const BASE_URL = process.env.DEMO_URL || "http://localhost:8000";

const TEST_PASSPHRASE = "temporary-vault-test-passphrase-2026";

const PLAIN_KEY = "contextkeeper.memories.v1";
const VAULT_KEY = "contextkeeper.memories.encrypted.v1";

async function newTestPage(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();

  page.setDefaultTimeout(15000);

  // Prevent this test from modifying Meko Cloud.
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

  const response = await page.goto(BASE_URL, {
    waitUntil: "networkidle"
  });

  assert.equal(
    response?.ok(),
    true,
    "Start the ContextKeeper server first."
  );

  await page.waitForFunction(() =>
    document.querySelector("#vaultStatus")
      ?.textContent.includes("Not encrypted")
  );

  return { context, page };
}

async function waitForCount(page, expected) {
  await page.waitForFunction(
    expectedCount =>
      document.querySelectorAll("#memoryList .memory-card")
        .length === expectedCount,
    expected
  );
}

async function saveMemory(page, title, content) {
  await page.locator("#memoryTitle").fill(title);
  await page.locator("#memoryContent").fill(content);

  assert.equal(
    await page.locator("#saveToMeko").isChecked(),
    false,
    "Cloud saving must remain disabled during testing."
  );

  await page.locator("#saveButton").click();

  await page.waitForFunction(() =>
    document.querySelector("#memoryTitle")?.value === ""
  );
}

async function unlock(page, passphrase) {
  await page.locator("#vaultUnlockPassphrase").fill(passphrase);
  await page.locator("#vaultUnlockButton").click();
}

async function waitForVaultStatus(page, status) {
  await page.waitForFunction(
    prefix =>
      document.querySelector("#vaultStatus")
        ?.textContent.trim().startsWith(prefix),
    status
  );
}

async function main() {
  const browser = await chromium.launch({ headless: true });

  let source;
  let target;

  try {
    source = await newTestPage(browser);

    const page = source.page;

    // TEST 1: Verify plaintext storage before migration.

    await saveMemory(
      page,
      "Vault Regression",
      "The private number is 7281."
    );

    await waitForCount(page, 1);

    let storage = await page.evaluate(
      ({ plain, vault }) => ({
        plain: localStorage.getItem(plain),
        vault: localStorage.getItem(vault)
      }),
      { plain: PLAIN_KEY, vault: VAULT_KEY }
    );

    assert.match(storage.plain, /private number is 7281/);
    assert.equal(storage.vault, null);

    console.log("PASS: Plaintext storage before migration");

    // TEST 2: Verify backup acknowledgement is required.

    await page.locator("#vaultDetails > summary").click();

    await page.locator("#vaultNewPassphrase")
      .fill(TEST_PASSPHRASE);

    await page.locator("#vaultConfirmPassphrase")
      .fill(TEST_PASSPHRASE);

    await page.locator("#vaultSetupButton").click();

    assert.match(
      await page.locator("#toast").innerText(),
      /confirm the backup/i
    );

    assert.equal(
      await page.evaluate(
        key => localStorage.getItem(key),
        VAULT_KEY
      ),
      null
    );

    console.log("PASS: Backup confirmation is required");

    // TEST 3: Migrate and verify encrypted localStorage.

    await page.locator("#vaultBackupConfirmed").check();
    await page.locator("#vaultSetupButton").click();

    await waitForVaultStatus(page, "Unlocked");

    storage = await page.evaluate(
      ({ plain, vault }) => ({
        plain: localStorage.getItem(plain),
        vault: localStorage.getItem(vault)
      }),
      { plain: PLAIN_KEY, vault: VAULT_KEY }
    );

    assert.equal(
      storage.plain,
      null,
      "Plaintext key must be removed after migration."
    );

    assert.ok(storage.vault, "Encrypted vault must exist.");

    assert.ok(
      !storage.vault.includes("private number is 7281"),
      "Encrypted storage must not expose note content."
    );

    await waitForCount(page, 1);

    console.log("PASS: Encryption migration and plaintext removal");

    // TEST 4: Lock, reload, and reject an incorrect passphrase.

    await page.locator("#vaultLockButton").click();
    await waitForVaultStatus(page, "Locked");

    assert.equal(
      await page.locator("#memoryList .memory-card").count(),
      0
    );

    assert.equal(
      await page.locator("#saveButton").isDisabled(),
      true
    );

    await page.reload({ waitUntil: "networkidle" });
    await waitForVaultStatus(page, "Locked");

    await unlock(page, "this-is-the-wrong-passphrase");

    await page.waitForFunction(() =>
      document.querySelector("#toast")
        ?.textContent.includes("Could not unlock")
    );

    await waitForVaultStatus(page, "Locked");

    await unlock(page, TEST_PASSPHRASE);
    await waitForVaultStatus(page, "Unlocked");

    await waitForCount(page, 1);

    console.log("PASS: Lock, refresh, and wrong-passphrase rejection");

    // TEST 5: Editing a memory must re-encrypt its contents.

    const beforeEdit = JSON.parse(
      await page.evaluate(
        key => localStorage.getItem(key),
        VAULT_KEY
      )
    );

    await page.locator("#memoryList .memory-card")
      .filter({ hasText: "Vault Regression" })
      .getByRole("button", { name: "Edit" })
      .click();

    await page.locator("#memoryContent")
      .fill("The private number is 7282.");

    await page.locator("#saveButton").click();

    await page.waitForFunction(() =>
      document.querySelector("#memoryList")
        ?.textContent.includes("7282")
    );

    const afterEdit = JSON.parse(
      await page.evaluate(
        key => localStorage.getItem(key),
        VAULT_KEY
      )
    );

    assert.notEqual(
      afterEdit.iv,
      beforeEdit.iv,
      "Each encrypted update should use a fresh IV."
    );

    assert.ok(
      !JSON.stringify(afterEdit).includes("7282")
    );

    console.log("PASS: Encrypted editing uses a fresh IV");

    // TEST 6: Download an encrypted backup through the UI.

    const downloadEvent = page.waitForEvent("download");

    await page.locator("#vaultBackupButton").click();

    const download = await downloadEvent;

    const backup = JSON.parse(
      await readFile(await download.path(), "utf8")
    );

    assert.ok(
      !JSON.stringify(backup).includes("7282")
    );

    console.log("PASS: Encrypted backup download");

    // TEST 7: Wrong backup passphrase must preserve existing data.

    target = await newTestPage(browser);

    const other = target.page;

    await saveMemory(
      other,
      "Keep Me",
      "Restore failures must preserve this note."
    );

    await waitForCount(other, 1);

    await other.locator("#vaultDetails > summary").click();

    await other.locator(".vault-restore-details > summary")
      .click();

    await other.locator("#vaultRestoreFile")
      .setInputFiles({
        name: "contextkeeper-encrypted-vault.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(backup))
      });

    await other.locator("#vaultRestorePassphrase")
      .fill("wrong-backup-passphrase");

    await other.locator("#vaultRestoreButton").click();

    await other.waitForFunction(() =>
      document.querySelector("#toast")
        ?.textContent.startsWith("Restore failed")
    );

    assert.match(
      await other.locator("#memoryList").innerText(),
      /Keep Me/
    );

    assert.equal(
      await other.evaluate(
        key => localStorage.getItem(key),
        VAULT_KEY
      ),
      null
    );

    console.log("PASS: Failed restore preserves existing memories");

    // TEST 8: Restore the valid backup to another browser context.

    await other.locator("#vaultRestorePassphrase")
      .fill(TEST_PASSPHRASE);

    other.once("dialog", dialog => {
      void dialog.accept();
    });

    await other.locator("#vaultRestoreButton").click();

    await waitForVaultStatus(other, "Unlocked");
    await waitForCount(other, 1);

    const restored = await other.locator("#memoryList")
      .innerText();

    assert.match(restored, /private number is 7282/);

    assert.ok(
      !restored.includes("Keep Me"),
      "Successful restore should replace the target library."
    );

    assert.equal(
      await other.evaluate(
        key => localStorage.getItem(key),
        PLAIN_KEY
      ),
      null
    );

    await other.locator("#vaultLockButton").click();

    await other.reload({ waitUntil: "networkidle" });

    await waitForVaultStatus(other, "Locked");

    await unlock(other, TEST_PASSPHRASE);

    await waitForVaultStatus(other, "Unlocked");
    await waitForCount(other, 1);

    console.log("PASS: Restored vault survives lock and reload");

    // TEST 9: Loading examples twice must not duplicate them.

    await other.locator("#seedButton").click();
    await waitForCount(other, 4);

    await other.locator("#seedButton").click();
    await waitForCount(other, 4);

    assert.match(
      await other.locator("#toast").innerText(),
      /already loaded/i
    );

    console.log("PASS: Example memories are not duplicated");

    console.log(
      "\nALL ENCRYPTED-VAULT BROWSER CHECKS PASSED"
    );

  } finally {
    await target?.context.close();
    await source?.context.close();
    await browser.close();
  }
}

main().catch(error => {
  console.error("\nENCRYPTED-VAULT CHECK FAILED:");
  console.error(error);
  process.exitCode = 1;
});
