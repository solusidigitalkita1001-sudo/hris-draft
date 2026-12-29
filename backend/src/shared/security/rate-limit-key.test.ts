import type { Request } from 'express';
import { rateLimitKey } from './rate-limit-key';

function request(options: { cookies?: Record<string, unknown>; header?: string }): Request {
  return {
    cookies: options.cookies,
    headers: options.header ? { cookie: options.header } : {},
  } as unknown as Request;
}

describe('kunci rate limit', () => {
  it('menghitung per sesi, bukan per IP, saat pengguna sudah masuk', () => {
    const satu = rateLimitKey(request({ cookies: { at: 'token-satu' } }), '10.0.0.1');
    const dua = rateLimitKey(request({ cookies: { at: 'token-dua' } }), '10.0.0.1');

    // Dua karyawan di belakang IP kantor yang sama tidak lagi berbagi jatah.
    expect(satu).not.toBe(dua);
    expect(satu).toMatch(/^sesi:[0-9a-f]{32}$/);
  });

  it('memberi kunci yang sama untuk sesi yang sama meski IP berpindah', () => {
    const kantor = rateLimitKey(request({ cookies: { at: 'token' } }), '10.0.0.1');
    const seluler = rateLimitKey(request({ cookies: { at: 'token' } }), '103.9.9.9');
    expect(kantor).toBe(seluler);
  });

  it('tidak pernah memuat token sesi secara utuh', () => {
    const key = rateLimitKey(request({ cookies: { at: 'rahasia-sekali' } }), '10.0.0.1');
    expect(key).not.toContain('rahasia-sekali');
  });

  it('membaca cookie dari header mentah ketika cookie-parser belum berjalan', () => {
    const key = rateLimitKey(request({ header: 'csrf=abc; at=token-dari-header; other=1' }), '10.0.0.1');
    expect(key).toBe(rateLimitKey(request({ cookies: { at: 'token-dari-header' } }), '10.0.0.1'));
  });

  it('jatuh ke IP untuk request tanpa sesi — di sana per-IP memang benar', () => {
    expect(rateLimitKey(request({}), '10.0.0.1')).toBe('ip:10.0.0.1');
    expect(rateLimitKey(request({ header: 'csrf=abc' }), '10.0.0.1')).toBe('ip:10.0.0.1');
  });
});
