/**
 * ContextKeeper v6: silent demonstration of local memory,
 * optional Meko Cloud, and the encrypted browser vault.
 *
 * Start the server with npm start, then run npm run demo:video.
 *
 * The recorder uses an isolated Playwright browser context.
 * Meko may receive ONE harmless demo memory in "once" mode.
 *
 * DEMO_CLOUD_MODE=read-only prevents new Meko writes.
 * DEMO_VAULT_PASSPHRASE is a disposable demonstration password.
 * Never use your actual personal vault passphrase here.
 */

import { chromium } from "playwright";
import ffmpegPath from "ffmpeg-static";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.dirname(
  path.dirname(fileURLToPath(import.meta.url))
);

const OUT = path.join(ROOT, "demo-output");
const BASE = process.env.DEMO_URL || "http://localhost:8000";
const MODE = process.env.DEMO_CLOUD_MODE || "once";

const NAME = "ContextKeeper_Demo_v6";

const MARKER = path.join(
  OUT,
  ".nova-684-cloud-saved.json"
);

const PASSPHRASE =
  process.env.DEMO_VAULT_PASSPHRASE ||
  "Demo-only-vault-passphrase-684!";

const LOCAL_TITLE = "Demo - Project checkpoint";

const LOCAL_BODY =
  "The ContextKeeper demonstration uses a copper telescope named Polaris.";

const CLOUD_TITLE =
  "ContextKeeper Final Demo - Nova 684";

const CLOUD_BODY =
  "For this ContextKeeper demonstration, the blue paper airplane is named Nova 684.";

const CLOUD_QUERY =
  "What is the name of the blue paper airplane?";

const CLOUD_TERM = "Nova 684";

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

/**
 * Render a visible cursor.
 *
 * Playwright's video capture does not include the system
 * mouse pointer, so this is drawn inside the recording page.
 */
async function cursor(page) {
  await page.evaluate(() => {
    if (document.getElementById("demo-pointer")) return;

    const el = document.createElement("div");
    el.id = "demo-pointer";

    el.innerHTML = `
      <svg xmlns="http://www.w3.org/2000/svg"
           width="31" height="39" viewBox="0 0 31 39">
        <path
          d="M3 2V30L10 24L16 37L22 34L16 22H27Z"
          fill="white"
          stroke="#071625"
          stroke-width="2.5"
          stroke-linejoin="round"
        />
        <path
          d="M3 2V30L10 24L16 37L22 34L16 22H27Z"
          fill="none"
          stroke="#6fe2bd"
          stroke-width="0.9"
        />
      </svg>
    `;

    Object.assign(el.style, {
      position: "fixed",
      left: "0",
      top: "0",
      width: "31px",
      height: "39px",
      transform: "translate3d(70px, 190px, 0)",
      transition: "transform 430ms ease",
      pointerEvents: "none",
      zIndex: "2147483647",
      filter: "drop-shadow(2px 2px 3px black)"
    });

    document.body.append(el);
  });
}

async function move(page, selector) {
  const target = page.locator(selector);

  await target.scrollIntoViewIfNeeded();

  const b = await target.boundingBox();

  if (!b) {
    throw new Error(`Missing visible target: ${selector}`);
  }

  const x = Math.round(b.x + b.width / 2);
  const y = Math.round(b.y + b.height / 2);

  await page.evaluate(({ x, y }) => {
    const p = document.getElementById("demo-pointer");

    if (p) {
      p.style.transform =
        `translate3d(${x}px, ${y}px, 0)`;
    }
  }, { x, y });

  await page.mouse.move(x, y, { steps: 12 });
  await sleep(530);

  return target;
}

async function click(page, selector) {
  const target = await move(page, selector);

  await target.click();

  await page.evaluate(() => {
    const p = document.getElementById("demo-pointer");

    if (!p) return;

    const ring = document.createElement("span");

    Object.assign(ring.style, {
      position: "absolute",
      left: "-18px",
      top: "-18px",
      width: "39px",
      height: "39px",
      border: "3px solid #6fe2bd",
      borderRadius: "50%"
    });

    p.append(ring);

    ring.animate(
      [
        { transform: "scale(.4)", opacity: 1 },
        { transform: "scale(1.8)", opacity: 0 }
      ],
      {
        duration: 650,
        easing: "ease-out"
      }
    ).finished.finally(() => ring.remove());
  });

  await sleep(300);
}

async function type(page, selector, value, delay = 16) {
  const field = await move(page, selector);

  await field.click();
  await field.fill("");
  await field.pressSequentially(value, { delay });
}

async function select(page, selector, value) {
  await move(page, selector);
  await page.locator(selector).selectOption(value);
  await sleep(300);
}

async function section(page, selector) {
  await page.locator(selector).waitFor({
    state: "attached"
  });

  await page.evaluate(sel => {
    const el = document.querySelector(sel);

    const top =
      el.getBoundingClientRect().top +
      window.scrollY -
      145;

    window.scrollTo({
      top: Math.max(0, top),
      behavior: "smooth"
    });
  }, selector);

  await sleep(900);
}

async function caption(
  page,
  heading,
  details,
  duration = 3500
) {
  await page.evaluate(({ heading, details }) => {
    let panel = document.getElementById("demo-caption");

    if (!panel) {
      panel = document.createElement("aside");
      panel.id = "demo-caption";

      Object.assign(panel.style, {
        position: "fixed",
        zIndex: "999999",
        left: "50%",
        top: "14px",
        transform: "translateX(-50%)",
        width: "min(940px, calc(100vw - 48px))",
        background: "rgba(8,23,36,.98)",
        color: "white",
        padding: "17px 26px",
        border: "1px solid #6fe2bd",
        borderLeft: "5px solid #6fe2bd",
        borderRadius: "12px",
        textAlign: "center",
        fontFamily: "Arial, sans-serif",
        boxShadow: "0 14px 40px rgba(0,0,0,.5)",
        pointerEvents: "none"
      });

      document.body.append(panel);
    }

    const title = document.createElement("div");
    title.textContent = heading;

    Object.assign(title.style, {
      color: "#6fe2bd",
      fontSize: "24px",
      fontWeight: "bold",
      marginBottom: "8px"
    });

    const body = document.createElement("div");
    body.textContent = details;

    Object.assign(body.style, {
      fontSize: "17px",
      lineHeight: "1.4"
    });

    panel.replaceChildren(title, body);
  }, { heading, details });

  await sleep(duration);

  await page.locator("#demo-caption")
    .evaluate(el => el.remove());
}

/**
 * Check Meko before performing any cloud write.
 */
async function existingCloud(page) {
  const response = await page.request.post(
    `${BASE}/api/meko/search`,
    {
      data: {
        query:
          `${CLOUD_TERM} blue paper airplane ContextKeeper final demo`
      },
      timeout: 40000
    }
  );

  if (!response.ok()) {
    throw new Error(
      `Meko pre-check HTTP ${response.status()}; no cloud write attempted.`
    );
  }

  const data = await response.json();

  if (!Array.isArray(data.matches)) {
    throw new Error(
      "Unexpected Meko search response; no cloud write attempted."
    );
  }

  return data.matches.some(m =>
    typeof m.text === "string" &&
    m.text.includes(CLOUD_TITLE) &&
    m.text.includes(CLOUD_BODY)
  );
}

async function completeSearch(
  page,
  query,
  text,
  source
) {
  await type(page, "#recallQuery", query, 22);

  for (let attempt = 0; attempt < 3; attempt++) {
    await click(
      page,
      '#recallForm button[type="submit"]'
    );

    await page.waitForFunction(
      () =>
        !document.querySelector(
          '#recallForm button[type="submit"]'
        )?.disabled,
      undefined,
      { timeout: 45000 }
    );

    const hits = page
      .locator("#recallResults .recall-result")
      .filter({ hasText: text })
      .filter({ hasText: source });

    if (await hits.count()) return;

    await sleep(2500);
  }

  throw new Error(
    `Search failed to display ${text} as ${source}.`
  );
}

async function main() {
  if (!["once", "read-only"].includes(MODE)) {
    throw new Error(
      "DEMO_CLOUD_MODE must be once or read-only."
    );
  }

  if (PASSPHRASE.length < 12) {
    throw new Error(
      "Demo passphrase must be at least 12 characters."
    );
  }

  await mkdir(OUT, { recursive: true });

  const browser = await chromium.launch({
    headless: true
  });

  const context = await browser.newContext({
    viewport: {
      width: 1440,
      height: 900
    },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    acceptDownloads: true,
    recordVideo: {
      dir: OUT,
      size: {
        width: 1440,
        height: 900
      }
    }
  });

  const page = await context.newPage();
  page.setDefaultTimeout(25000);

  const video = page.video();
  const webm = path.join(OUT, `${NAME}.webm`);

  let finished = false;

  try {
    const response = await page.goto(BASE, {
      waitUntil: "networkidle"
    });

    if (!response?.ok()) {
      throw new Error(
        "Cannot open ContextKeeper. Start npm start first."
      );
    }

    await page.locator("#totalCount").waitFor();
    await cursor(page);

    await caption(
      page,
      "CONTEXTKEEPER",
      "A personal memory notebook with optional cloud storage and encryption.",
      5300
    );

    // 01 — Load examples.

    await section(page, "#seedButton");

    await caption(
      page,
      "01 / EXAMPLE MEMORIES",
      "Load three sample notes into an isolated browser library."
    );

    await click(page, "#seedButton");

    await page.waitForFunction(() =>
      document.querySelector("#totalCount")
        ?.textContent === "3"
    );

    await section(page, "#library");
    await sleep(2200);

    // 02 — Create a local memory.

    await section(page, "#editor");

    await caption(
      page,
      "02 / CREATE A NOTE",
      "One form organizes a memory by category, tags, and importance."
    );

    await type(page, "#memoryTitle", LOCAL_TITLE);

    await type(
      page,
      "#memoryContent",
      LOCAL_BODY,
      12
    );

    await select(
      page,
      "#memoryCategory",
      "Decision"
    );

    await type(
      page,
      "#memoryTags",
      "demo, project",
      28
    );

    await click(page, "#memoryPinned");
    await sleep(2200);
    await click(page, "#saveButton");

    await page.waitForFunction(() =>
      document.querySelector("#totalCount")
        ?.textContent === "4"
    );

    await section(page, "#library");

    await page
      .getByText(LOCAL_TITLE, { exact: true })
      .first()
      .waitFor();

    await sleep(2400);

    // 03 — Search local memories.

    await section(page, "#recallForm");

    await caption(
      page,
      "03 / RECALL",
      "Search saved information with one unified search field."
    );

    await completeSearch(
      page,
      "What is the name of the copper telescope?",
      "Polaris",
      "This browser"
    );

    await section(page, "#recallResults");
    await sleep(2200);

    // 04 — Verify browser persistence.

    await caption(
      page,
      "04 / LOCAL PERSISTENCE",
      "Refresh the page. The browser remembers previously saved notes."
    );

    await page.reload({
      waitUntil: "networkidle"
    });

    await cursor(page);

    await page.waitForFunction(() =>
      document.querySelector("#totalCount")
        ?.textContent === "4"
    );

    await section(page, "#library");
    await sleep(1700);

    // 05 — Save a separate cloud example.

    await section(page, "#editor");

    await page.waitForFunction(() =>
      /Meko connected|Meko unavailable/.test(
        document.querySelector("#mekoStatus")
          ?.textContent || ""
      )
    );

    const status = await page
      .locator("#mekoStatus")
      .innerText();

    if (!status.includes("Meko connected")) {
      throw new Error(
        "Meko is not configured. Check .env and restart npm start."
      );
    }

    await caption(
      page,
      "05 / OPTIONAL MEKO CLOUD",
      "The same form can send a separate online copy when you choose."
    );

    const exists = await existingCloud(page);

    let markerFound = false;

    try {
      const prior = JSON.parse(
        await readFile(MARKER, "utf8")
      );

      markerFound = prior.title === CLOUD_TITLE;
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw error;
      }
    }

    if (markerFound && !exists) {
      throw new Error(
        "A previous cloud write was marked, but search missed it. No duplicate will be sent."
      );
    }

    if (MODE === "read-only" && !exists) {
      throw new Error(
        "Cloud example missing; read-only mode prevents creating it."
      );
    }

    await type(page, "#memoryTitle", CLOUD_TITLE);
    await type(page, "#memoryContent", CLOUD_BODY, 12);

    await type(
      page,
      "#memoryTags",
      "demo, meko, cloud",
      22
    );

    await click(page, "#saveToMeko");

    if (
      !await page.locator("#saveToMeko").isChecked()
    ) {
      throw new Error(
        "Cloud toggle did not turn on."
      );
    }

    await sleep(2500);

    if (!exists && MODE === "once") {
      await click(page, "#saveButton");

      await page.waitForFunction(
        () =>
          document.querySelector("#toast")
            ?.textContent ===
          "Memory saved in this browser and Meko Cloud.",
        undefined,
        { timeout: 45000 }
      );

      await writeFile(
        MARKER,
        JSON.stringify(
          {
            title: CLOUD_TITLE,
            saved: true
          },
          null,
          2
        )
      );

      await caption(
        page,
        "SAVED TO BOTH PLACES",
        "The note is stored locally and in Meko Cloud.",
        3900
      );
    } else {
      await click(page, "#saveToMeko");
      await click(page, "#saveButton");

      await page.waitForFunction(() =>
        document.querySelector("#toast")
          ?.textContent ===
        "Memory saved in this browser."
      );

      await caption(
        page,
        "CLOUD COPY ALREADY EXISTS",
        "No duplicate online record is created. The existing copy remains searchable."
      );
    }

    await section(page, "#library");
    await sleep(1300);

    // Remove only the isolated local copy.
    // The saved Meko memory remains untouched.

    const cloudCard = page
      .locator("#memoryList .memory-card")
      .filter({ hasText: CLOUD_TITLE });

    page.once("dialog", dialog => dialog.accept());

    await click(
      page,
      `#memoryList .memory-card:has(h3:text-is('${CLOUD_TITLE}')) .delete-action`
    );

    await cloudCard.waitFor({
      state: "detached"
    });

    // 06 — Retrieve the independent cloud copy.

    await section(page, "#recallForm");

    await caption(
      page,
      "06 / ONLINE RECALL",
      "After the local copy is deleted, the same search finds its Meko Cloud copy."
    );

    await completeSearch(
      page,
      CLOUD_QUERY,
      CLOUD_TERM,
      "Meko Cloud"
    );

    await section(page, "#recallResults");
    await sleep(2600);

    // 07 — Export a backup before encryption.

    await section(page, "#library");

    await caption(
      page,
      "07 / BACKUP BEFORE ENCRYPTING",
      "Export existing notes before converting the local library into a protected vault."
    );

    const downloaded = page.waitForEvent("download");

    await click(page, "#exportButton");
    await downloaded;

    // 08 — Enable encryption.

    await section(page, "#vault");

    await caption(
      page,
      "08 / ENCRYPTED LOCAL VAULT",
      "Protect local notes with AES-256-GCM and a passphrase. Cloud copies remain separate.",
      4500
    );

    await click(page, "#vaultDetails > summary");

    // Fill the masked passphrase fields.
    // Never display or log a real personal passphrase.

    await move(page, "#vaultNewPassphrase");

    await page
      .locator("#vaultNewPassphrase")
      .fill(PASSPHRASE);

    await move(page, "#vaultConfirmPassphrase");

    await page
      .locator("#vaultConfirmPassphrase")
      .fill(PASSPHRASE);

    await click(page, "#vaultBackupConfirmed");

    await sleep(2300);
    await click(page, "#vaultSetupButton");

    await page.waitForFunction(
      () =>
        document.querySelector("#vaultStatus")
          ?.textContent.startsWith("Unlocked"),
      undefined,
      { timeout: 45000 }
    );

    const storageCheck = await page.evaluate(() => ({
      plain: localStorage.getItem(
        "contextkeeper.memories.v1"
      ),
      encrypted: localStorage.getItem(
        "contextkeeper.memories.encrypted.v1"
      )
    }));

    if (
      storageCheck.plain !== null ||
      !storageCheck.encrypted ||
      storageCheck.encrypted.includes("Polaris")
    ) {
      throw new Error(
        "Encrypted storage verification failed."
      );
    }

    await caption(
      page,
      "LOCAL ENCRYPTION VERIFIED",
      "The readable browser entry is gone; the encrypted vault preserves the notes.",
      4000
    );

    // 09 — Lock the vault.

    await section(page, "#vault");
    await click(page, "#vaultLockButton");

    await page.waitForFunction(() =>
      document.querySelector("#vaultStatus")
        ?.textContent.startsWith("Locked")
    );

    await caption(
      page,
      "09 / LOCK THE VAULT",
      "Local notes and counts are hidden until the correct passphrase is entered."
    );

    await section(page, "#library");
    await sleep(2300);

    // 10 — Refresh and demonstrate the locked state.

    await page.reload({
      waitUntil: "networkidle"
    });

    await cursor(page);

    await page.waitForFunction(() =>
      document.querySelector("#vaultStatus")
        ?.textContent.startsWith("Locked")
    );

    await section(page, "#vault");

    await caption(
      page,
      "10 / LOCKED AFTER REFRESH",
      "Refreshing the browser does not automatically unlock encrypted memories."
    );

    // Unlock using the disposable demo passphrase.

    await move(page, "#vaultUnlockPassphrase");

    await page
      .locator("#vaultUnlockPassphrase")
      .fill(PASSPHRASE);

    await click(page, "#vaultUnlockButton");

    await page.waitForFunction(
      () =>
        document.querySelector("#vaultStatus")
          ?.textContent.startsWith("Unlocked"),
      undefined,
      { timeout: 45000 }
    );

    await section(page, "#library");

    await page
      .getByText(LOCAL_TITLE, { exact: true })
      .first()
      .waitFor();

    await caption(
      page,
      "11 / UNLOCK AND RECOVER",
      "The correct passphrase restores the local library without exposing its stored plaintext.",
      4300
    );

    // Final local retrieval.

    await section(page, "#recallForm");

    await completeSearch(
      page,
      "What is the name of the copper telescope?",
      "Polaris",
      "This browser"
    );

    await section(page, "#recallResults");
    await sleep(2400);

    await caption(
      page,
      "CONTEXTKEEPER / CSC 193A",
      "Local memories · Meko Cloud · Optional encryption · Backup and recovery",
      5400
    );

    finished = true;
  } finally {
    // Save video before closing the browser connection.

    try {
      await page.close();

      if (video) {
        await video.saveAs(webm);
      }
    } finally {
      await context.close();
      await browser.close();
    }
  }

  if (!finished) {
    throw new Error(
      "Demo did not reach its final step."
    );
  }

  const mp4 = path.join(OUT, `${NAME}.mp4`);

  if (!ffmpegPath) {
    console.log(`Recorded WebM: ${webm}`);
    console.log(
      "FFmpeg unavailable; MP4 conversion skipped."
    );
    return;
  }

  const result = spawnSync(
    ffmpegPath,
    [
      "-y",
      "-i", webm,
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      "-an",
      mp4
    ],
    {
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024
    }
  );

  if (result.status !== 0) {
    throw new Error(
      `MP4 conversion failed: ${result.stderr?.slice(-1200)}`
    );
  }

  console.log(`Finished MP4: ${mp4}`);
  console.log(`WebM backup: ${webm}`);
}

main().catch(error => {
  console.error(
    `Recording failed: ${error.message}`
  );
  process.exitCode = 1;
});
