
# ContextKeeper

**A personal memory management web application for CSC 193A and ContextCon: Remember Everything.**

ContextKeeper helps users save, organize, protect, and retrieve information they want to remember. It combines a local browser-based memory library with optional Meko Cloud storage and search.

The application is built using HTML, CSS, JavaScript, and Node.js.

## Features

### Memory Management

- Create, edit, and delete memories.
- Organize memories using categories and tags.
- Pin important memories for easier access.
- Search saved memories using keyword-based retrieval.
- Filter saved memories by category.
- Preserve local memories between browser sessions.
- Import and export JSON backups.
- Load built-in example memories without creating duplicates.

### Meko Cloud Integration

ContextKeeper includes optional integration with the Meko Context Engine through the Model Context Protocol (MCP).

The unified memory form provides an **Also save to Meko Cloud** switch.

- When disabled, memories are saved only in the browser.
- When enabled, memories are saved locally and a separate copy is sent to Meko Cloud.
- The unified search interface retrieves local memories and relevant Meko Cloud results.
- Search results identify whether information came from the browser or Meko Cloud.
- The Meko API key remains on the Node.js backend.

Local and cloud memories are not automatically synchronized. Editing or deleting a local memory does not modify its existing Meko Cloud copy.

Meko search retrieves stored information. It is not a generative AI chatbot.

### Encrypted Local Memory Vault

ContextKeeper supports optional encryption of the local browser memory library.

The encrypted vault uses:

- **AES-256-GCM** for authenticated encryption.
- **PBKDF2-HMAC-SHA-256** with 600,000 iterations to derive encryption keys from a passphrase.
- A randomly generated 128-bit salt for key derivation.
- Random encryption nonces.
- The browser's Web Crypto API.

The derived encryption key is non-extractable and is kept in memory only while the vault is unlocked.

Encrypted data is stored in localStorage under:

`contextkeeper.memories.encrypted.v1`

The original unencrypted storage key is:

`contextkeeper.memories.v1`

After a successful encryption migration, ContextKeeper verifies that the encrypted data can be decrypted before removing the original plaintext storage entry.

#### Locking and Unlocking

Users can protect their local library with a passphrase of at least 12 characters.

When the vault is locked:

- Local memories are hidden.
- Local memory counts are hidden.
- Local memory editing and saving are unavailable.
- The passphrase is required to regain access.

The vault starts locked after refreshing or reopening the page.

Meko Cloud storage remains separate. **Local vault encryption does not encrypt memories sent to Meko Cloud.**

#### Encrypted Backups

Users can download an encrypted JSON backup of their vault.

An encrypted backup can be restored in another supported browser using the original passphrase.

Restoration replaces the current local library only after successful decryption and user confirmation.

Incorrect passphrases and invalid encrypted backups must not replace existing local memories.

**Important:** There is no passphrase reset or recovery service. Losing the passphrase can permanently prevent access to encrypted memories and encrypted backups.

## Security Considerations

Encryption protects local memory contents stored in the browser, but it does not make ContextKeeper immune to every security threat.

The encrypted vault does not protect against:

- Malware or compromised browser extensions.
- Malicious JavaScript executing within the application's origin.
- Someone accessing an already-unlocked vault.
- Previously exported plaintext JSON backups.
- Previously stored plaintext data that may remain in device or browser backups.
- Memories separately saved to Meko Cloud.

Removing the original plaintext localStorage entry does not guarantee secure physical erasure of previously stored bytes.

Encryption applies only to ContextKeeper's local library. It does not modify other websites' storage, Chrome bookmarks, saved browser passwords, or unrelated files.

Use a strong, unique passphrase and keep encrypted backups in a secure location.

The application is intended as a local development prototype. Its Node.js server binds to `127.0.0.1` and does not provide end-user authentication. Do not expose it publicly without additional security controls.

## Requirements

- Node.js 20 or newer (Node.js 24 recommended).
- npm.
- A modern browser supporting the Web Crypto API.
- Optional Meko API credentials for cloud functionality.

Web Crypto requires a secure context. Run ContextKeeper using `http://localhost:8000` or an appropriately configured HTTPS environment.

## Installation

Clone the repository:

```powershell
git clone https://github.com/Dfectv/ContextKeeper.git
cd ContextKeeper
```

Install dependencies:

```powershell
npm ci
```

Start the application:

```powershell
npm start
```

Open:

http://localhost:8000

### Windows ARM64 Devices

On Windows ARM64 devices, such as a Surface Pro 11, the `ffmpeg-static` development dependency may not provide a compatible binary.

To install only the dependencies required to run the website:

```powershell
npm ci --omit=dev
```

Then start the application normally:

```powershell
npm start
```

This configuration supports the website and its core tests. The automated video recorder requires additional compatible development tools.

## Meko Cloud Configuration

Meko Cloud is optional. ContextKeeper's local features work without Meko credentials.

Create a `.env` file in the project root:

```dotenv
MEKO_API_KEY=YOUR_PRIVATE_MEKO_API_KEY
MEKO_MCP_URL=https://mcp.mekodata.ai/mcp
MEKO_DATAPACK_ID=YOUR_DATAPACK_ID
```

Restart the server after creating or updating `.env`.

**Never commit `.env` or expose the API key in frontend code, screenshots, recordings, or GitHub.**

The Node.js backend communicates with Meko using the configured credentials.

## Enabling Local Encryption

Before encrypting an existing local library:

1. Open ContextKeeper and verify that your saved memories are present.
2. In **Saved memories**, select **Export JSON**.
3. Open the exported file and verify that it contains your memories.
4. Store the plaintext backup somewhere private.
5. Expand **Protect your local memories → Manage encryption and backups**.
6. Enter and confirm a strong passphrase of at least 12 characters.
7. Check the backup acknowledgement.
8. Select **Encrypt local library**.
9. Confirm that your saved memories are still available.
10. Lock the vault, refresh the page, and unlock it to verify persistence.
11. Download an encrypted vault backup and store it securely.

The initial JSON export is not encrypted. Do not share it publicly.

### Restoring an Encrypted Vault

1. Open ContextKeeper in the destination browser.
2. Expand **Protect your local memories → Manage encryption and backups**.
3. Expand **Restore an encrypted vault backup**.
4. Select the encrypted JSON backup.
5. Enter its original passphrase.
6. Confirm the replacement of the destination browser's local library.
7. Verify that the restored memories are present.
8. Lock, refresh, and unlock the vault to confirm recovery.

Restoration replaces the destination's local library. Back up any existing memories before restoring.

Local vaults do not automatically synchronize across computers.

## Automated Testing

ContextKeeper includes unit tests for local memory behavior, Meko response handling, and encryption.

Run the full Node.js test suite:

```powershell
npm test
```

The current suite contains 26 tests, including 10 encryption-focused tests.

These tests cover:

- Memory validation and keyword matching.
- JSON import handling.
- Meko memory formatting and result normalization.
- AES-GCM encryption and decryption.
- Incorrect passphrase rejection.
- Encrypted-data tampering detection.
- Random salts and encryption nonces.
- Encrypted updates and key properties.

### Browser Regression Tests

Start ContextKeeper in one terminal:

```powershell
npm start
```

In another terminal, run:

```powershell
node .\scripts\vault-browser-check.mjs
```

This Playwright-based regression script verifies:

- Existing plaintext memory migration.
- Backup acknowledgement requirements.
- Removal of the plaintext storage entry.
- Locking and unlocking.
- Incorrect passphrase rejection.
- Persistence after refreshing.
- Re-encryption after editing.
- Encrypted backup downloads.
- Preservation of existing data after failed restoration.
- Successful restoration in a separate browser context.
- Duplicate prevention when loading example memories.

The browser test uses isolated browser contexts and prevents Meko Cloud requests.

### Meko Testing

The existing Meko helper scripts support manual integration testing.

Example:

```powershell
node --env-file=.env .\scripts\meko-memory-smoke.mjs search
```

Cloud testing requires valid credentials. Avoid using sensitive information in test memories.

## Automated Demonstration

ContextKeeper includes a Playwright-based automated demonstration recorder.

Run:

```powershell
npm run demo:video
```

The recorder produces video output in the ignored `demo-output/` directory.

The recorder requires compatible Playwright and FFmpeg development dependencies.

The demonstration script may be updated separately as new application features are added.

## Main Project Files

| File | Purpose |
|---|---|
| `index.html` | Application interface |
| `styles.css` | Responsive layout and styling |
| `app.js` | Memory management, search, and vault interface logic |
| `memory-core.mjs` | Memory validation, filtering, and keyword ranking |
| `vault-crypto.mjs` | Encryption, decryption, and encrypted vault validation |
| `meko-core.mjs` | Meko result parsing and memory formatting |
| `meko-service.mjs` | Server-side Meko MCP integration |
| `server.mjs` | Local HTTP server and API routing |
| `tests/` | Automated unit tests |
| `scripts/vault-browser-check.mjs` | Encrypted vault browser regression tests |
| `scripts/record-demo.mjs` | Automated demonstration recorder |

## Project Background

ContextKeeper was developed for **CSC 193A (Web Programming)** as a prototype associated with participation in **ContextCon: Remember Everything**.

The project demonstrates browser-based storage, JavaScript application development, Node.js backend integration, cloud memory retrieval, automated testing, and optional client-side encryption.

## Repository

https://github.com/Dfectv/ContextKeeper
