# ContextKeeper — CSC 193A / ContextCon Prototype

An original web application for **ContextCon: Remember Everything**, developed as a final project for CSC 193A (Web Programming). It can save and retrieve memories either locally in the browser or through a separate Meko Cloud demonstration section.

## Local browser features

- Create, edit, delete, categorize, tag, and pin memories.
- Filter your library and retrieve notes with transparent keyword ranking.
- Keep memories between browser sessions in `localStorage`.
- Import and export JSON backups.
- Use the responsive HTML/CSS/JavaScript interface.

## Meko Cloud features

The separate **04 / CLOUD MEMORY** panel uses the Node.js backend to send memory
records to Meko's `memory_add` tool and retrieve matches with `memory_search`.

Cloud memories are **not automatically synchronized** with localStorage.
The browser never receives the Meko API key; the backend holds it in `.env`.
Meko memory search is not a generative AI chat response.

## Run locally

Requires Node.js 24+ and an installed MCP client:

```powershell
npm install
npm start
```

Open http://localhost:8000.

To use the Meko panel, create an ignored `.env` file in this directory:

```dotenv
MEKO_API_KEY=YOUR_PRIVATE_MEKO_KEY
MEKO_MCP_URL=https://mcp.mekodata.ai/mcp
MEKO_DATAPACK_ID=YOUR_DATAPACK_ID
```

Use `node --env-file-if-exists=.env server.mjs` (the updated `npm start` script
does this automatically). Without `.env`, the **local library** continues to work.

**Never commit `.env` or paste the key into frontend code, logs, screenshots,
or GitHub.** This proof-of-concept server binds to `127.0.0.1` and has no
end-user authentication. Do not expose it publicly without adding authentication
and authorization.

## Automated tests

Run:

```powershell
npm test
```

The suite contains local memory tests and Meko response-format unit tests.
It does not contact Meko.

You can also manually verify Meko using your existing
`scripts/meko-memory-smoke.mjs` helper:

```powershell
node --env-file=.env .\scripts\meko-memory-smoke.mjs search
```

## Evidence for CSC 193A

- Registration confirmation for ContextCon: Remember Everything.
- Local library screenshot showing saved memories.
- Local keyword-based retrieval screenshot.
- Meko Cloud screenshot showing an actual saved memory and a search result,
  once you've tested the new UI against your own account.
- A short, truthful reflection explaining the technology used and what you built.

## Source files

- `index.html` — page markup and interface.
- `styles.css` — responsive layout and styling.
- `app.js` — local UI behavior and Meko UI requests.
- `memory-core.mjs` — pure local-memory validation and search helpers.
- `meko-core.mjs` — pure Meko result parsing and cloud memory formatting.
- `meko-service.mjs` — server-side MCP connection and tool calls.
- `server.mjs` — local HTTP server and protected server-side API routing.
- `tests/` — unit tests using Node's built-in test runner.
