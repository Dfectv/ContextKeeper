/**
 * ContextKeeper encrypted local vault (v1).
 * AES-256-GCM, authenticated with a fixed app-specific AAD string.
 * PBKDF2-HMAC-SHA-256 derives a NON-EXTRACTABLE key from the passphrase.
 * Do not persist the passphrase or CryptoKey.
 */
export const VAULT_STORAGE_KEY = "contextkeeper.memories.encrypted.v1";
export const VAULT_FORMAT = "contextkeeper.encrypted.v1";
export const VAULT_KDF_ITERATIONS = 600_000;
const AAD = new TextEncoder().encode(VAULT_FORMAT);
const utf8 = new TextEncoder();
const utf8Decode = new TextDecoder("utf-8", { fatal: true });

const getCrypto = () => {
  if (!globalThis.crypto?.subtle || !globalThis.crypto?.getRandomValues) {
    throw new Error("Secure browser cryptography is unavailable. Open ContextKeeper on localhost or HTTPS.");
  }
  return globalThis.crypto;
};

function bytesToBase64(bytes) {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}
function base64ToBytes(value, expectedLength = null) {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 !== 0) {
    throw new Error("Invalid encrypted-vault encoding.");
  }
  const decoded = Uint8Array.from(atob(value), char => char.charCodeAt(0));
  if (expectedLength !== null && decoded.length !== expectedLength) {
    throw new Error("Invalid encrypted-vault format.");
  }
  return decoded;
}
function randomBytes(length) {
  const bytes = new Uint8Array(length);
  getCrypto().getRandomValues(bytes);
  return bytes;
}

export function parseVaultEnvelope(raw) {
  const data = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      data.format !== VAULT_FORMAT || data.version !== 1 ||
      data.kdf !== "PBKDF2-SHA-256" || data.cipher !== "AES-256-GCM" ||
      data.iterations !== VAULT_KDF_ITERATIONS) {
    throw new Error("Unrecognized or unsupported encrypted vault backup.");
  }
  base64ToBytes(data.salt, 16);
  base64ToBytes(data.iv, 12);
  const ciphertext = base64ToBytes(data.data);
  if (ciphertext.length < 17 || ciphertext.length > 2_000_000) {
    throw new Error("Invalid encrypted-vault contents.");
  }
  return data;
}

async function derive(passphrase, salt) {
  if (typeof passphrase !== "string" || !passphrase.length) {
    throw new Error("Enter the vault passphrase.");
  }
  const crypto = getCrypto();
  const base = await crypto.subtle.importKey(
    "raw", utf8.encode(passphrase), "PBKDF2", false, ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: VAULT_KDF_ITERATIONS, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}

async function encryptWithSalt(key, memories, salt) {
  if (!Array.isArray(memories)) throw new Error("Invalid vault memory collection.");
  const iv = randomBytes(12);
  const plaintext = utf8.encode(JSON.stringify({ version: 1, memories }));
  const encrypted = await getCrypto().subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: AAD, tagLength: 128 }, key, plaintext
  );
  return {
    format: VAULT_FORMAT, version: 1,
    kdf: "PBKDF2-SHA-256", iterations: VAULT_KDF_ITERATIONS,
    cipher: "AES-256-GCM", salt: bytesToBase64(salt),
    iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(encrypted))
  };
}

export async function encryptVault(key, memories, existingEnvelope) {
  const envelope = parseVaultEnvelope(existingEnvelope);
  return encryptWithSalt(key, memories, base64ToBytes(envelope.salt, 16));
}

export async function createVault(passphrase, memories) {
  if (typeof passphrase !== "string" || passphrase.length < 12) {
    throw new Error("Use a passphrase of at least 12 characters.");
  }
  const salt = randomBytes(16);
  const key = await derive(passphrase, salt);
  const envelope = await encryptWithSalt(key, memories, salt);
  return { key, envelope };
}

export async function unlockVault(passphrase, rawEnvelope) {
  const envelope = parseVaultEnvelope(rawEnvelope);
  const key = await derive(passphrase, base64ToBytes(envelope.salt, 16));
  const data = base64ToBytes(envelope.data);
  const decrypted = await getCrypto().subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(envelope.iv, 12), additionalData: AAD, tagLength: 128 },
    key, data
  );
  const parsed = JSON.parse(utf8Decode.decode(decrypted));
  if (parsed?.version !== 1 || !Array.isArray(parsed.memories) || parsed.memories.length > 250 ||
      parsed.memories.some(m => !m || typeof m !== "object" ||
        typeof m.id !== "string" || !m.id ||
        typeof m.title !== "string" || !m.title.trim() ||
        typeof m.content !== "string" || !m.content.trim())) {
    throw new Error("The decrypted vault contains invalid memories.");
  }
  return { key, memories: parsed.memories };
}
