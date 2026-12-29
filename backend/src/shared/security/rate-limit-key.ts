import { createHash } from 'crypto';
import type { Request } from 'express';

/**
 * Kunci penghitung rate limit.
 *
 * Sebelumnya limiter global memakai alamat IP, dan itu mematikan pemakaian
 * normal: satu kantor duduk di belakang satu IP publik, sehingga seluruh
 * karyawannya berbagi satu jatah. Audit 27 Des 2026 kena 429 hanya dengan
 * menyusuri ±15 halaman, karena satu halaman memicu 5-8 request.
 *
 * Sesi yang sudah masuk dihitung per sesi — cookie akses `at` di-hash supaya
 * tidak pernah ikut tersimpan utuh di penghitung. Request tanpa sesi (login,
 * reset password, halaman karier publik) tetap dihitung per IP: di sanalah
 * pembatasan per-IP memang masuk akal, dan rute auth punya limiter ketatnya
 * sendiri.
 */
export const SESSION_COOKIE = 'at';

export function rateLimitKey(req: Request, fallbackIp: string): string {
  const parsed = (req as Request & { cookies?: Record<string, unknown> }).cookies;
  const fromParsed = typeof parsed?.[SESSION_COOKIE] === 'string' ? (parsed[SESSION_COOKIE] as string) : '';
  const token = fromParsed || readCookieFromHeader(req.headers.cookie, SESSION_COOKIE);
  if (!token) return `ip:${fallbackIp}`;
  return `sesi:${createHash('sha256').update(token).digest('hex').slice(0, 32)}`;
}

/**
 * Limiter boleh terpasang sebelum `cookie-parser`; dalam hal itu cookie hanya
 * tersedia sebagai header mentah, jadi ia dibaca manual di sini.
 */
function readCookieFromHeader(header: string | undefined, name: string): string {
  if (!header) return '';
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    return decodeURIComponent(part.slice(separator + 1).trim());
  }
  return '';
}
