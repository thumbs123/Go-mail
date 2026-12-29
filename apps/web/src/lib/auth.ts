import { argon2i, argon2d, argon2id, hash, verify } from 'argon2';

const ARGON2_TYPE_MAP = {
  argon2i,
  argon2d,
  argon2id,
} as const;

export interface Argon2Options {
  type?: keyof typeof ARGON2_TYPE_MAP;
  timeCost?: number;
  memoryCost?: number;
  parallelism?: number;
}

export async function hashPassword(password: string, options: Argon2Options = {}): Promise<string> {
  return hash(password, {
    type: ARGON2_TYPE_MAP[options.type || 'argon2id'],
    timeCost: options.timeCost ?? 3,
    memoryCost: options.memoryCost ?? 65536,
    parallelism: options.parallelism ?? 1,
  });
}

export async function verifyPassword(hashed: string, password: string): Promise<boolean> {
  try {
    return await verify(hashed, password);
  } catch {
    return false;
  }
}
