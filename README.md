# ContextKeeper — CSC 193A / ContextCon Prototype

An original web-programming prototype for **ContextCon: Remember Everything**, developed as a final project for CSC 193A (Web Programming).

## What works

- Add a memory with a title, detailed text, category, and tags.
- Pin important memories.
- Edit and delete memories.
- Search/filter the saved-memory library.
- Ask a natural-language question and receive ranked matching memories with their original text.
- Preserve memories between browser sessions using `localStorage`.
- Export memories to JSON and import them later.
- Load three example memories to demonstrate the app.
- Responsive layout suitable for desktop and mobile.

## What this is (and is not)

This **is a functional local memory prototype**. It demonstrates client-side data storage, DOM manipulation, event handling, responsive design, filtering, and a basic transparent retrieval algorithm.

It **is not a generative AI assistant**, **is not connected to the Meko Context Engine**, and **does not meet all ContextCon competition submission requirements yet**. Keyword-based ranking is not semantic search. The README describes a follow-on Meko integration below.

## How to run (Windows, macOS, or Linux)

1. Install Node.js 20 or newer, if needed.
2. Open this folder in VS Code.
3. Open a terminal in this folder and run:

   ```powershell
   npm start
   ```
4. Open **http://localhost:8000** in Chrome, Edge, or Firefox.
5. Click **Load sample memories**, then type `When is my project due?` in **Ask your memory** and click **Find memories**.
6. Add a memory of your own. Refresh the page; it should still be present.
7. To end the server, press `Ctrl + C` in the terminal.

`npm start` uses only Node's built-in HTTP module; no packages need to be installed and there are no API keys.

## Automated tests

```powershell
npm test
```

Tests check text normalization, keyword ranking, tag parsing, record validation, category filtering, and backup import handling.

## Suggested screenshot evidence for CSC 193A

1. HackerEarth registration confirmation for **ContextCon: Remember Everything**.
2. ContextKeeper dashboard with at least three memories saved.
3. A successful **Ask your memory** search demonstrating retrieval.
4. An edited or pinned memory (optional).

Capture screenshots from your own actual browser run. Do not describe Meko, AI generation, or semantic search as implemented unless you actually build and test those features.

## Future Meko integration (optional)

Meko is the hackathon's memory/context engine. The official docs explain how to connect an agent to a datapack and use `memory_add` and `context_search`. A genuine Meko-backed version would need to:

1. Create or select a Meko datapack.
2. Install/connect the Meko client using the official docs: https://docs.mekodata.ai/quick-start/ .
3. Add memory to the Meko datapack through its MCP tools or a safely authenticated backend.
4. Replace the browser's local keyword lookup with Meko retrieval.
5. Verify memory recall across different sessions and document actual results.

Do **not** embed API tokens in browser JavaScript. The hosted Meko REST API is not a drop-in replacement for its MCP memory tools; check the official integration guide before writing an adapter.

## Storage/privacy

- Browser data is local to your browser profile, not synchronized across devices.
- The **Delete all memories** option removes the saved list from localStorage.
- Avoid entering sensitive personal or client data in a demonstration.
- For a backup, use **Export JSON** and store the file securely.

## Files

- `index.html` — semantic form and interface.
- `styles.css` — responsive dark theme.
- `app.js` — browser interactions and localStorage.
- `memory-core.mjs` — ranking/filtering utilities.
- `server.mjs` — dependency-free local HTTP server.
- `tests/memory-core.test.mjs` — unit tests using Node's built-in test runner.
