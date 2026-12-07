import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import {
  createVault, unlockVault, encryptVault, parseVaultEnvelope,
  VAULT_FORMAT, VAULT_KDF_ITERATIONS
} from '../vault-crypto.mjs';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const passphrase = 'long unique test passphrase 123';
const example = [{
  id: 'test-id', title: 'Private appointment',
  content: 'Meet at 10 AM on Thursday',
  category: 'Fact', tags: ['test'], pinned: false,
  createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z'
}];

test('round-trip: encrypted storage preserves notes and hides plaintext', async () => {
  const { envelope } = await createVault(passphrase, example);
  assert.equal(envelope.format, VAULT_FORMAT);
  assert.equal(envelope.iterations, VAULT_KDF_ITERATIONS);
  assert.ok(!JSON.stringify(envelope).includes('Private appointment'));
  assert.deepEqual((await unlockVault(passphrase, envelope)).notes, example);
});

test('different vaults have randomized salt and nonce', async () => {
  const a = (await createVault(passphrase, example)).envelope;
  const b = (await createVault(passphrase, example)).envelope;
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
});

test('vault key is not extractable', async () => {
  const { key } = await createVault(passphrase, example);
  assert.equal(key.extractable, false);
});

test('incorrect passphrase rejects without revealing content', async () => {
  const { envelope } = await createVault(passphrase, example);
  await assert.rejects(unlockVault('incorrect passphrase', envelope));
});

test('tampering with the ciphertext is detected', async () => {
  const { envelope } = await createVault(passphrase, example);
  const edited = { ...envelope, data: envelope.data.replace(/^./, envelope.data[0] === 'A' ? 'B' : 'A') };
  await assert.rejects(unlockVault(passphrase, edited));
});

test('tampering with the nonce is detected', async () => {
  const { envelope } = await createVault(passphrase, example);
  const edited = { ...envelope, iv: envelope.iv.replace(/^./, envelope.iv[0] === 'A' ? 'B' : 'A') };
  await assert.rejects(unlockVault(passphrase, edited));
});

test('rejects malformed and unsupported vault backups', async () => {
  assert.throws(() => parseVaultEnvelope('{"bad":true}'));
  const { envelope } = await createVault(passphrase, example);
  assert.throws(() => parseVaultEnvelope({ ...envelope, version: 99 }));
  assert.throws(() => parseVaultEnvelope({ ...envelope, salt: 'bad!' }));
});

test('requires a passphrase of at least twelve characters for setup', async () => {
  await assert.rejects(createVault('short', example), /12 characters/);
});

test('encrypted updates preserve salt but use a fresh nonce', async () => {
  const { envelope, key } = await createVault(passphrase, example);
  const edited = [{ ...example[0], content: 'Changed while unlocked' }];
  const next = await encryptVault(key, edited, envelope);
  assert.equal(next.salt, envelope.salt);
  assert.notEqual(next.iv, envelope.iv);
  assert.deepEqual((await unlockVault(passphrase, next)).notes, edited);
});

test('empty vault can be encrypted and decrypted', async () => {
  const { envelope } = await createVault(passphrase, []);
  assert.deepEqual((await unlockVault(passphrase, envelope)).notes, []);
});

test("decrypts legacy vault backups containing memories", async () => {
  const { key, envelope } = await createVault(passphrase, example);

  const iv = webcrypto.getRandomValues(new Uint8Array(12));

  const oldPayload = new TextEncoder().encode(
    JSON.stringify({ version: 1, memories: example })
  );

  const data = await webcrypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: new TextEncoder().encode(VAULT_FORMAT),
      tagLength: 128
    },
    key,
    oldPayload
  );

  const legacyEnvelope = {
    ...envelope,
    iv: Buffer.from(iv).toString("base64"),
    data: Buffer.from(data).toString("base64")
  };

  assert.deepEqual(
    (await unlockVault(passphrase, legacyEnvelope)).notes,
    example
  );
});

test("new vault payloads use notes rather than memories", async () => {
  const { key, envelope } = await createVault(passphrase, example);

  const decrypted = await webcrypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: new Uint8Array(Buffer.from(envelope.iv, "base64")),
      additionalData: new TextEncoder().encode(VAULT_FORMAT),
      tagLength: 128
    },
    key,
    new Uint8Array(Buffer.from(envelope.data, "base64"))
  );

  const data = JSON.parse(
    new TextDecoder().decode(decrypted)
  );

  assert.deepEqual(data.notes, example);
  assert.equal(Object.hasOwn(data, "memories"), false);
});
