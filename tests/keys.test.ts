/**
 * API keys typed into the dashboard (api/_lib/keys.ts): stored encrypted, never sent back, the server's environment
 * variable always wins, owner only, and the Test button never leaks the key.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { deleteDoc, getDoc } from '../api/_lib/store.js';
import { KEYS_PATH, deleteKey, keyEnv, keyList, keyValue, refreshKeys, resetKeysCacheForTests, saveKey, testKeys } from '../api/_lib/keys.js';
import { assistantKey } from '../api/_lib/outreach/assistant.js';
import { decide, rolePerms } from '../shared/users.js';

const SECRET = 'sk-ant-test-0123456789-abcdefWXYZ';
const before = { setup: process.env.ADMIN_SETUP_KEY, anth: process.env.ANTHROPIC_API_KEY, stripe: process.env.STRIPE_SECRET_KEY };
after(async () => {
  process.env.ADMIN_SETUP_KEY = before.setup;
  if (before.anth === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = before.anth;
  if (before.stripe === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = before.stripe;
  await deleteDoc(KEYS_PATH).catch(() => undefined);
  resetKeysCacheForTests();
});

test('a key saved in the dashboard is encrypted at rest, used by the code, and never listed in full', async () => {
  process.env.ADMIN_SETUP_KEY = 'test-setup-key-for-keys';
  delete process.env.ANTHROPIC_API_KEY;
  await deleteDoc(KEYS_PATH).catch(() => undefined);
  resetKeysCacheForTests();
  await saveKey('ANTHROPIC_API_KEY', `  ${SECRET}  `);
  const raw = JSON.stringify((await getDoc(KEYS_PATH))!.data);
  assert.ok(!raw.includes(SECRET) && !raw.includes('0123456789'), 'no plain text in the store');
  assert.equal(keyValue('ANTHROPIC_API_KEY'), SECRET);
  assert.equal(assistantKey(keyEnv()), SECRET, 'the assistant reads it');
  const list = await keyList();
  assert.ok(!JSON.stringify(list).includes(SECRET), 'the list never carries the value');
  const k = list.keys.find(x => x.name === 'ANTHROPIC_API_KEY')!;
  assert.equal(k.set, true);
  assert.equal(k.source, 'dashboard');
  assert.equal(k.hint, '••••WXYZ');
});

test('the server’s environment variable wins; removing the dashboard key leaves it unset', async () => {
  process.env.ANTHROPIC_API_KEY = 'sk-from-hpanel-1111';
  assert.equal(keyValue('ANTHROPIC_API_KEY'), 'sk-from-hpanel-1111');
  assert.equal(keyEnv().ANTHROPIC_API_KEY, 'sk-from-hpanel-1111');
  const k = (await keyList()).keys.find(x => x.name === 'ANTHROPIC_API_KEY')!;
  assert.equal(k.source, 'server');
  assert.equal(k.hint, '', 'a secret from the server is not hinted either');
  delete process.env.ANTHROPIC_API_KEY;
  await deleteKey('ANTHROPIC_API_KEY');
  assert.equal(keyValue('ANTHROPIC_API_KEY'), '');
});

test('bad input is refused, and keys cannot be read without the same ADMIN_SETUP_KEY', async () => {
  await assert.rejects(saveKey('NOT_A_KEY', 'x'), /Unknown key/);
  await assert.rejects(saveKey('STRIPE_SECRET_KEY', 'two\nlines'), /one line/);
  await assert.rejects(saveKey('SSLCZ_SANDBOX', 'yes'), /one line/);
  await saveKey('STRIPE_SECRET_KEY', 'sk_test_abcdefgh1234');
  process.env.ADMIN_SETUP_KEY = 'a-different-setup-key';
  resetKeysCacheForTests();
  await refreshKeys(true);
  assert.equal(keyValue('STRIPE_SECRET_KEY'), '', 'unreadable with another master secret');
  assert.deepEqual((await keyList()).unreadable, ['STRIPE_SECRET_KEY']);
  delete process.env.ADMIN_SETUP_KEY;
  await assert.rejects(saveKey('STRIPE_SECRET_KEY', 'sk_test_x'), /ADMIN_SETUP_KEY/);
  assert.equal((await keyList()).storable, false);
  process.env.ADMIN_SETUP_KEY = 'test-setup-key-for-keys';
});

test('Test button: the key goes only to the provider, the answer never contains it', async () => {
  process.env.ADMIN_SETUP_KEY = 'test-setup-key-for-keys';
  await deleteDoc(KEYS_PATH).catch(() => undefined);
  resetKeysCacheForTests();
  await saveKey('ANTHROPIC_API_KEY', SECRET);
  const seen: string[] = [];
  const ok = await testKeys('ai', (async (url: string, init: any) => { seen.push(`${url} ${init.headers['x-api-key']}`); return new Response('{}', { status: 200 }); }) as any);
  assert.deepEqual(ok, { ok: true, message: 'Claude: the key works.' });
  assert.equal(seen[0], `https://api.anthropic.com/v1/models ${SECRET}`);
  const bad = await testKeys('ai', (async () => new Response('{}', { status: 401 })) as any);
  assert.equal(bad.ok, false);
  assert.ok(!JSON.stringify(bad).includes(SECRET));
  assert.equal((await testKeys('whatsapp')).ok, false, 'nothing set: no request');
});

test('only the owner manages keys (staff roles, even a Manager, are refused)', () => {
  for (const role of ['manager', 'teacher', 'accountant', 'staff'] as const) {
    for (const a of ['key_list', 'key_save', 'key_delete', 'key_test']) assert.equal(decide(rolePerms(role), 'admin', a, a === 'key_list' ? 'GET' : 'POST').ok, false, `${role} ${a}`);
  }
});

test('two first saves at the same time keep both keys', async () => {
  process.env.ADMIN_SETUP_KEY = 'test-setup-key-for-keys';
  await deleteDoc(KEYS_PATH).catch(() => undefined);
  resetKeysCacheForTests();
  await Promise.all([saveKey('WA_TOKEN', 'wa-token-123456'), saveKey('WA_PHONE_ID', '1234567890')]);
  await refreshKeys(true);
  assert.equal(keyValue('WA_TOKEN'), 'wa-token-123456');
  assert.equal(keyValue('WA_PHONE_ID'), '1234567890');
});

test('a request that arrives while the keys are still loading waits for them (cold start)', async () => {
  process.env.ADMIN_SETUP_KEY = 'test-setup-key-for-keys';
  await saveKey('STRIPE_SECRET_KEY', 'sk_test_cold_start_1');
  resetKeysCacheForTests();
  const first = refreshKeys();
  await refreshKeys();
  assert.equal(keyValue('STRIPE_SECRET_KEY'), 'sk_test_cold_start_1', 'the second request sees the loaded keys');
  await first;
});
