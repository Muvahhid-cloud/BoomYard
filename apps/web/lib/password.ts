import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

// scrypt is slow and needs 64 MB on purpose. That makes guessing millions of stolen passwords very expensive.
const COST = { N: 2 ** 16, r: 8, p: 2 };
const LENGTH = 32;
const run = (password: string, salt: Buffer, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    // the same letters can be typed in different ways, so they are brought to one form first
    scrypt(password.normalize('NFKC'), salt, LENGTH, { ...options, maxmem: 2 ** 28 }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

/** The cost is saved too, so it can be raised later without breaking old passwords */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await run(password, salt, COST);
  return ['scrypt', COST.N, COST.r, COST.p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function checkPassword(password: string, saved: string): Promise<boolean> {
  const [, N, r, p, salt, key] = saved.split('$');
  const right = Buffer.from(key, 'base64url');
  return timingSafeEqual(await run(password, Buffer.from(salt, 'base64url'), { N: +N, r: +r, p: +p }), right);
}
