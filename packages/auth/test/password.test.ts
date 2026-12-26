import { describe, expect, test } from 'vitest';
import { hashPassword, verifyPassword } from '../src/password';

describe('password hashing', () => {
  test('hash and verify round-trip', async () => {
    const hash = await hashPassword('una-password-lunga');
    expect(await verifyPassword('una-password-lunga', hash)).toBe(true);
  });

  test('wrong password is rejected', async () => {
    const hash = await hashPassword('una-password-lunga');
    expect(await verifyPassword('sbagliata', hash)).toBe(false);
  });

  test('hashes are salted (two hashes of the same password differ)', async () => {
    const first = await hashPassword('stessa');
    const second = await hashPassword('stessa');
    expect(first).not.toBe(second);
  });

  test('malformed stored hashes are rejected, not thrown', async () => {
    expect(await verifyPassword('x', 'garbage')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$16384$8$1$notbase64')).toBe(false);
  });
});
