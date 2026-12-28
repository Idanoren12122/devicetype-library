import type { z } from 'zod';
import { ApiError, type Ctx } from './env';

const enc = new TextEncoder();

export const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function fromB64(s: string) {
  const binary = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i); // a callback per byte is slow for photos
  return bytes;
}
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export const randomToken = (bytes = 32) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));

// 32 symbols without i, l, o, u: 5 bits per character, readable aloud.
const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';
export const randomCode = (length: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => ALPHABET[b & 31]).join('');

export const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));

export async function hmac(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

/** Constant time for equal-length inputs; here both sides are always fixed-length HMACs. */
export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Reads a JSON body with a hard size limit, whether or not Content-Length is honest. */
export async function readJson(c: Ctx, maxBytes: number): Promise<unknown> {
  const tooLarge = () => new ApiError(413, 'too_large', 'The request is too large.');
  if (Number(c.req.header('content-length') ?? 0) > maxBytes) throw tooLarge();
  const reader = c.req.raw.body?.getReader();
  if (!reader) throw new ApiError(400, 'bad_json', 'Expected a JSON body.');
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(text + decoder.decode());
  } catch {
    throw new ApiError(400, 'bad_json', 'Expected a JSON body.');
  }
}

export async function parseBody<T extends z.ZodType>(c: Ctx, schema: T, maxBytes = 16_384): Promise<z.output<T>> {
  const result = schema.safeParse(await readJson(c, maxBytes));
  if (!result.success) {
    // Paths only: the offending values may be personal.
    const where = result.error.issues.slice(0, 5).map((i) => i.path.join('.') || '(root)').join(', ');
    throw new ApiError(400, 'bad_request', `Invalid fields: ${where}`);
  }
  return result.data;
}
