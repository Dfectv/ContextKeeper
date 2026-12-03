/**
 * ContextKeeper: automated silent demonstration (version 5, unified interface).
 *
 * Run `npm run demo:video` with `npm start` running on localhost:8000.
 * Only the isolated Playwright browser's localStorage is modified.
 * The first run saves ONE harmless Meko cloud demo memory if it does not
 * already exist. Subsequent runs reuse it instead of saving duplicates.
 * Set DEMO_CLOUD_MODE=read-only to prohibit Meko writes altogether.
 */

import { chromium } from "playwright";
import ffmpegPath from "ffmpeg-static";
import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const PROJECT_ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUTPUT_DIR = path.join(PROJECT_ROOT, "demo-output");
const BASE_URL = process.env.DEMO_URL || "http://localhost:8000";
const CLOUD_MODE = process.env.DEMO_CLOUD_MODE || "once";
const OUTPUT_NAME = "ContextKeeper_Demo_v5";
const CLOUD_MARKER_PATH = path.join(OUTPUT_DIR, ".comet-826-cloud-saved.json");

const VIDEO_SIZE = { width: 1440, height: 900 };
const INTRO_MS = 5400;
const CAPTION_MS = 3800;
const FORM_REVIEW_MS = 3300;
const RESULT_MS = 4400;
const TRANSITION_MS = 850;

const LOCAL_TITLE = "Demo - Project checkpoint";
const LOCAL_CONTENT =
  "The ContextKeeper demonstration uses a copper telescope named Polaris.";

const CLOUD_TITLE = "ContextKeeper Unified Demo - Comet 826";
const CLOUD_CONTENT =
  "For this unified ContextKeeper demonstration, the silver bicycle is named Comet 826.";
const CLOUD_QUESTION = "What is the name of the silver bicycle?";
const CLOUD_MARKER = "Comet 826";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Chromium's video capture does not include the system mouse pointer.
 * Render a separate, non-interactive cursor so clicks are visible in the MP4.
 * This affects only the isolated recording page, never application files.
 */
async function installDemoCursor(page) {
  await page.evaluate(() => {
    if (document.getElementById("contextkeeper-demo-cursor")) return;

    const cursor = document.createElement("div");
    cursor.id = "contextkeeper-demo-cursor";
    cursor.setAttribute("aria-hidden", "true");
    cursor.innerHTML = `
      <svg width="32" height="40" viewBox="0 0 32 40"
           xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M3 2V30L10 24L16 37L22 34L16 22H27Z"
              fill="#ffffff" stroke="#071625" stroke-width="2.5"
              stroke-linecap="round" stroke-linejoin="round" />
        <path d="M3 2V30L10 24L16 37L22 34L16 22H27Z"
              fill="none" stroke="#6fe2bd" stroke-width="0.9"
              stroke-linejoin="round" />
      </svg>
    `;

    Object.assign(cursor.style, {
      position: "fixed",
      left: "0",
      top: "0",
      width: "32px",
      height: "40px",
      transform: "translate3d(75px, 200px, 0)",
      transition: "transform 440ms cubic-bezier(.22,.70,.25,1)",
      pointerEvents: "none",
      zIndex: "2147483647",
      filter: "drop-shadow(1px 2px 3px rgba(0,0,0,.8))"
    });

    document.body.append(cursor);
  });
}

/** Move the visible pointer to the actual center of the target control. */
async function moveDemoCursor(page, selector) {
  const target = page.locator(selector);
  await target.scrollIntoViewIfNeeded();

  const bounds = await target.boundingBox();
  if (!bounds) {
    throw new Error(`Cannot locate demo cursor target: ${selector}`);
  }

  const x = Math.round(bounds.x + bounds.width / 2);
  const y = Math.round(bounds.y + bounds.height / 2);

  await page.evaluate(({ x, y }) => {
    const cursor = document.getElementById("contextkeeper-demo-cursor");
    if (!cursor) throw new Error("The demonstration cursor is missing.");
    cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }, { x, y });

  // Trigger the usual hover behavior. Playwright does not record this
  // native pointer, so the visible cursor above represents its position.
  await page.mouse.move(x, y, { steps: 14 });
  await pause(540);
  return target;
}

/** A mint click ring communicates the action in the silent recording. */
async function pulseDemoCursor(page) {
  await page.evaluate(() => {
    const cursor = document.getElementById("contextkeeper-demo-cursor");
    if (!cursor) return;

    const ring = document.createElement("span");
    Object.assign(ring.style, {
      position: "absolute",
      left: "-18px",
      top: "-18px",
      width: "38px",
      height: "38px",
      border: "3px solid #6fe2bd",
      borderRadius: "50%",
      boxShadow: "0 0 0 2px rgba(7,22,37,.65)",
      pointerEvents: "none"
    });
    cursor.append(ring);

    const animation = ring.animate([
      { transform: "scale(.4)", opacity: 1 },
      { transform: "scale(1.8)", opacity: 0 }
    ], {
      duration: 650,
      easing: "ease-out",
      fill: "forwards"
    });
    animation.finished.then(() => ring.remove()).catch(() => ring.remove());
  });
  await pause(260);
}

async function clickWithDemoCursor(page, selector) {
  const target = await moveDemoCursor(page, selector);
  await target.click();
  await pulseDemoCursor(page);
}

async function chooseWithDemoCursor(page, selector, value) {
  const target = await moveDemoCursor(page, selector);
  await target.selectOption(value);
  await pulseDemoCursor(page);
}

/** Keep the caption entirely separate from the app's HTML and scripts. */
async function showCaption(page, heading, body, duration = CAPTION_MS) {
  await page.evaluate(({ heading, body }) => {
    let panel = document.getElementById("contextkeeper-video-caption");

    if (!panel) {
      panel = document.createElement("aside");
      panel.id = "contextkeeper-video-caption";
      panel.setAttribute("aria-label", "Demonstration caption");
      Object.assign(panel.style, {
        position: "fixed",
        zIndex: "99999",
        left: "50%",
        top: "14px",
        transform: "translateX(-50%)",
        width: "min(950px, calc(100vw - 48px))",
        padding: "18px 27px",
        background: "rgba(8, 23, 36, 0.98)",
        border: "1px solid #6fe2bd",
        borderLeft: "5px solid #6fe2bd",
        borderRadius: "13px",
        boxShadow: "0 14px 44px rgba(0, 0, 0, .44)",
        color: "#f4f8ff",
        textAlign: "center",
        fontFamily: "Arial, sans-serif",
        pointerEvents: "none"
      });
      document.body.append(panel);
    }

    const title = document.createElement("div");
    title.textContent = heading;
    Object.assign(title.style, {
      fontSize: "25px",
      lineHeight: "1.2",
      fontWeight: "800",
      letterSpacing: ".4px",
      color: "#6fe2bd",
      marginBottom: "9px"
    });

    const description = document.createElement("div");
    description.textContent = body;
    Object.assign(description.style, {
      fontSize: "18px",
      lineHeight: "1.45"
    });

    panel.replaceChildren(title, description);
  }, { heading, body });

  await pause(duration);
}

async function clearCaption(page) {
  await page.evaluate(() => {
    document.getElementById("contextkeeper-video-caption")?.remove();
  });
}

/** Smooth movement with breathing room above the target section. */
async function focusSection(page, selector) {
  await page.locator(selector).waitFor({ state: "attached" });
  await page.evaluate(target => {
    const element = document.querySelector(target);
    if (!element) return;

    const top = element.getBoundingClientRect().top + window.scrollY - 135;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, selector);
  await pause(TRANSITION_MS);
}

/** Small deliberate typing delays make each demonstration easier to follow. */
async function typeInto(page, selector, text, delay = 18) {
  const field = await moveDemoCursor(page, selector);
  await field.click();
  await pulseDemoCursor(page);
  await field.fill("");
  await field.pressSequentially(text, { delay });
}

/**
 * Check before writing to the cloud. Failure to check means NO write;
 * we must not accidentally duplicate cloud memories after network errors.
 */
async function findExistingCloudRecord(page) {
  const response = await page.request.post(`${BASE_URL}/api/meko/search`, {
    data: { query: `${CLOUD_MARKER} silver bicycle unified demo` },
    timeout: 40000
  });

  if (!response.ok()) {
    throw new Error(
      `Cloud pre-check failed (HTTP ${response.status()}). No cloud data was written.`
    );
  }

  const data = await response.json();
  if (!Array.isArray(data.matches)) {
    throw new Error("Unexpected cloud search response. No cloud data was written.");
  }

  return data.matches.some(match =>
    typeof match.text === "string" &&
    match.text.includes(CLOUD_TITLE) &&
    match.text.includes(CLOUD_CONTENT)
  );
}

async function record() {
  if (!["once", "read-only"].includes(CLOUD_MODE)) {
    throw new Error("DEMO_CLOUD_MODE must be 'once' or 'read-only'.");
  }

  await mkdir(OUTPUT_DIR, { recursive: true });
  console.log("Recording the improved silent ContextKeeper demo...");

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: VIDEO_SIZE,
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    recordVideo: { dir: OUTPUT_DIR, size: VIDEO_SIZE }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);

  const video = page.video();
  const webmPath = path.join(OUTPUT_DIR, `${OUTPUT_NAME}.webm`);
  let completed = false;

  try {
    const response = await page.goto(BASE_URL, { waitUntil: "networkidle" });
    if (!response?.ok()) {
      throw new Error(`Cannot load ${BASE_URL}. Run npm start first.`);
    }

    await page.locator("#totalCount").waitFor();
    await installDemoCursor(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await showCaption(
      page,
      "CONTEXTKEEPER",
      "One editor, one search, and optional Meko Cloud memory.",
      INTRO_MS
    );
    await clearCaption(page);
    await pause(1000);

    console.log("Local memories: examples, creation, and retrieval.");
    // 01: Create example local data in this isolated browser session only.
    await focusSection(page, "#seedButton");
    await showCaption(
      page,
      "01 / BROWSER MEMORY",
      "Start with three example notes stored in this browser."
    );
    await clearCaption(page);
    await clickWithDemoCursor(page, "#seedButton");
    await page.waitForFunction(() =>
      document.querySelector("#totalCount")?.textContent === "3"
    );
    await focusSection(page, "#library");
    await pause(3100);

    // 02: Explicitly show the COMPLETED local form before saving.
    await focusSection(page, "#editor");
    await showCaption(
      page,
      "02 / CREATE A MEMORY",
      "One simple form captures an organized note; cloud backup is optional."
    );
    await clearCaption(page);
    await typeInto(page, "#memoryTitle", LOCAL_TITLE, 23);
    await typeInto(page, "#memoryContent", LOCAL_CONTENT, 13);
    await chooseWithDemoCursor(page, "#memoryCategory", "Decision");
    await typeInto(page, "#memoryTags", "demo, project", 33);
    await clickWithDemoCursor(page, "#memoryPinned");
    await focusSection(page, "#editor");
    await pause(FORM_REVIEW_MS);
    await clickWithDemoCursor(page, "#saveButton");
    await page.waitForFunction(() =>
      document.querySelector("#totalCount")?.textContent === "4"
    );
    await focusSection(page, "#library");
    await page.getByText(LOCAL_TITLE, { exact: true }).first().waitFor();
    await pause(RESULT_MS);

    // 03: Show retrieval and the actual displayed answer.
    await focusSection(page, "#recallForm");
    await showCaption(
      page,
      "03 / FIND INFORMATION",
      "Find saved notes using the unified memory search."
    );
    await clearCaption(page);
    await typeInto(
      page,
      "#recallQuery",
      "What is the name of the copper telescope?",
      25
    );
    await clickWithDemoCursor(page, '#recallForm button[type="submit"]');
    await page.locator("#recallResults").getByText("Polaris", {
      exact: false
    }).waitFor();
    await focusSection(page, "#recallResults");
    await pause(RESULT_MS);

    console.log("Verifying browser persistence.");
    // 04: Reload the isolated context; saved data still exists.
    await showCaption(
      page,
      "04 / PERSISTENT STORAGE",
      "Local notes remain available after a page refresh."
    );
    await clearCaption(page);
    await page.reload({ waitUntil: "networkidle" });
    await installDemoCursor(page);
    await page.waitForFunction(() =>
      document.querySelector("#totalCount")?.textContent === "4"
    );
    await focusSection(page, "#library");
    await page.getByText(LOCAL_TITLE, { exact: true }).first().waitFor();
    await pause(RESULT_MS);

    console.log("Checking the Meko cloud demonstration record.");
    // 05: The SAME editor optionally stores a separate cloud copy.
    await focusSection(page, "#editor");
    await page.waitForFunction(() => {
      const status = document.querySelector("#mekoStatus")?.textContent || "";
      return status.includes("Meko connected") || status.includes("Meko unavailable");
    });
    const status = await page.locator("#mekoStatus").innerText();
    if (!status.includes("Meko connected")) {
      throw new Error("Meko is unavailable. Check .env and restart npm start.");
    }

    await showCaption(
      page,
      "05 / OPTIONAL CLOUD COPY",
      "The same memory form can save in this browser and Meko Cloud."
    );
    await clearCaption(page);

    // Check remote storage before deciding to create anything.
    const recordAlreadySaved = await findExistingCloudRecord(page);
    let earlierCloudWrite = false;
    try {
      const previous = JSON.parse(await readFile(CLOUD_MARKER_PATH, "utf8"));
      earlierCloudWrite = previous.title === CLOUD_TITLE;
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw new Error("Could not verify previous cloud write marker.");
      }
    }

    if (earlierCloudWrite && !recordAlreadySaved) {
      throw new Error(
        "Comet 826 was saved previously, but Meko did not return it. " +
        "Refusing a possible duplicate write. Verify cloud storage manually."
      );
    }

    if (CLOUD_MODE === "read-only" && !recordAlreadySaved) {
      throw new Error(
        "No Comet 826 cloud demo memory exists. " +
        "Use 'once' mode for the initial cloud save."
      );
    }

    await typeInto(page, "#memoryTitle", CLOUD_TITLE, 18);
    await typeInto(page, "#memoryContent", CLOUD_CONTENT, 14);
    await chooseWithDemoCursor(page, "#memoryCategory", "Fact");
    await typeInto(page, "#memoryTags", "demo, meko, cloud", 28);
    await clickWithDemoCursor(page, "#saveToMeko");
    if (!await page.locator("#saveToMeko").isChecked()) {
      throw new Error("Cloud toggle could not be enabled.");
    }
    await focusSection(page, "#editor");
    await pause(FORM_REVIEW_MS);

    if (!recordAlreadySaved && CLOUD_MODE === "once") {
      await clickWithDemoCursor(page, "#saveButton");
      await page.waitForFunction(
        () => document.querySelector("#toast")?.textContent ===
          "Memory saved in this browser and Meko Cloud.",
        undefined,
        { timeout: 45000 }
      );
      await writeFile(
        CLOUD_MARKER_PATH,
        JSON.stringify({ title: CLOUD_TITLE, saved: true }, null, 2),
        "utf8"
      );
      await showCaption(
        page,
        "MEMORY SAVED IN BOTH PLACES",
        "One click stored the bicycle note in the browser and Meko Cloud.",
        4200
      );
      await clearCaption(page);
      console.log("Created one cloud demonstration memory: Comet 826.");
    } else {
      // Prior cloud record exists. Store ONLY locally for the rest of this
      // isolated demo; do not click Save with the cloud toggle enabled.
      await clickWithDemoCursor(page, "#saveToMeko");
      await clickWithDemoCursor(page, "#saveButton");
      await page.waitForFunction(
        () => document.querySelector("#toast")?.textContent ===
          "Memory saved in this browser.",
        undefined,
        { timeout: 20000 }
      );
      await showCaption(
        page,
        "CLOUD COPY ALREADY EXISTS",
        "Comet 826 is already in Meko. No duplicate cloud write was made.",
        4300
      );
      await clearCaption(page);
      console.log("Existing cloud demonstration memory reused; no cloud write.");
    }

    await focusSection(page, "#library");
    await page.locator("#memoryList .memory-card")
      .filter({ has: page.getByRole("heading", { name: CLOUD_TITLE }) })
      .first().waitFor();
    await pause(RESULT_MS);

    // 06: Remove ONLY the isolated browser copy so cloud retrieval is
    // clearly labeled Meko Cloud instead of deduplicated with a local hit.
    await showCaption(
      page,
      "06 / INDEPENDENT CLOUD MEMORY",
      "Remove the browser copy. The online copy remains available."
    );
    await clearCaption(page);
    const cloudLocalCard = page.locator("#memoryList .memory-card")
      .filter({ has: page.getByRole("heading", { name: CLOUD_TITLE }) })
      .first();
    page.once("dialog", async dialog => dialog.accept());
    await clickWithDemoCursor(page, "#memoryList .memory-card:has(h3:text-is('" + CLOUD_TITLE + "')) .delete-action");
    await cloudLocalCard.waitFor({ state: "detached" });
    await pause(1200);

    // 07: Search the single unified search form and verify actual cloud result.
    await focusSection(page, "#recallForm");
    await showCaption(
      page,
      "07 / FIND IN MEKO CLOUD",
      "The unified search also retrieves memories saved online."
    );
    await clearCaption(page);
    await typeInto(page, "#recallQuery", CLOUD_QUESTION, 23);

    let found = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      await clickWithDemoCursor(page, '#recallForm button[type="submit"]');
      await page.waitForFunction(
        () => !document.querySelector('#recallForm button[type="submit"]')?.disabled,
        undefined,
        { timeout: 45000 }
      );
      found = await page.locator("#recallResults .recall-result")
        .filter({ hasText: CLOUD_MARKER })
        .filter({ hasText: "Meko Cloud" })
        .count() > 0;
      if (found) break;
      if (attempt < 3) await pause(2600);
    }
    if (!found) {
      throw new Error(
        "Comet 826 was not returned as Meko Cloud. Demo was not marked successful."
      );
    }

    await focusSection(page, "#recallResults");
    await pause(RESULT_MS);
    await showCaption(
      page,
      "CLOUD RETRIEVAL VERIFIED",
      "Comet 826 was retrieved from Meko after removing the browser copy.",
      4700
    );
    await clearCaption(page);
    await pause(950);

    console.log("Finishing the recording and MP4 export.");
    // 07: End with a focused project summary (no voiceover commentary).
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    await pause(TRANSITION_MS);
    await showCaption(
      page,
      "CONTEXTKEEPER / CSC 193A",
      "HTML · CSS · JavaScript · Node.js · Meko MCP",
      6000
    );
    await clearCaption(page);
    completed = true;
  } finally {
    // Finalize and save the recording BEFORE disconnecting the browser.
    // Playwright's video.saveAs() needs an active browser connection.
    try {
      await page.close();
      if (video) {
        await video.saveAs(webmPath);
      }
    } finally {
      await context.close();
      await browser.close();
    }
  }

  if (!completed || !video) {
    throw new Error("The recorder did not finish all demonstration steps.");
  }

  const mp4Path = path.join(OUTPUT_DIR, `${OUTPUT_NAME}.mp4`);

  if (!ffmpegPath) {
    console.log(`Recorded WebM: ${webmPath}`);
    console.log("FFmpeg was unavailable; MP4 conversion was skipped.");
    return;
  }

  const conversion = spawnSync(ffmpegPath, [
    "-y",
    "-i", webmPath,
    "-c:v", "libx264",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    "-an",
    mp4Path
  ], { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });

  if (conversion.status !== 0) {
    throw new Error(
      `MP4 conversion failed. WebM is available. ${conversion.stderr?.slice(-1200) || ""}`
    );
  }

  console.log(`Finished MP4: ${mp4Path}`);
  console.log(`WebM backup: ${webmPath}`);
  console.log("Review the new video before sharing its URL.");
}

record().catch(error => {
  console.error(`Recording failed: ${error.message}`);
  process.exitCode = 1;
});
