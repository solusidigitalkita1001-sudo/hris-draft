import { generateSystemCode } from './system-code';

/**
 * Kode yang dibuat sistem ikut dibaca manusia — ia muncul di daftar cabang,
 * departemen, dan jabatan. Temuan audit T-07: kode cabang keluar sebagai
 * `BR-AUDIT-202612-261227-60F4`, yang terbaca seperti dua tanggal bertumpuk.
 * Sebabnya pemotongan label di tengah token, bukan tanggalnya yang dobel.
 */
describe('generateSystemCode', () => {
  it('memotong label pada batas kata, bukan di tengah token', async () => {
    const code = await generateSystemCode({ prefix: 'BR', label: 'AUDIT-20261227 Cabang Uji' });

    // Yang dilarang: potongan angka tanggal yang menggantung di tengah kode.
    expect(code).not.toContain('AUDIT-202612-');
    expect(code.startsWith('BR-AUDIT-')).toBe(true);
  });

  it('tetap memotong satu kata panjang yang tidak punya pemisah', async () => {
    const code = await generateSystemCode({ prefix: 'DPT', label: 'SUMBERDAYAMANUSIAPERUSAHAAN' });

    // Tanpa pemisah tidak ada batas kata yang bisa dihormati; yang penting
    // kodenya tetap terbentuk dan tidak kosong.
    expect(code.startsWith('DPT-SUMBERDAYAMA')).toBe(true);
  });

  it('tidak meninggalkan label kosong saat namanya hanya tanda baca', async () => {
    const code = await generateSystemCode({ prefix: 'POS', label: '---' });

    expect(code.startsWith('POS-ITEM-')).toBe(true);
  });

  it('mencoba kandidat lain saat kodenya sudah terpakai', async () => {
    const taken = new Set<string>();
    let calls = 0;
    const code = await generateSystemCode({
      prefix: 'BR',
      label: 'Head Office',
      exists: async (candidate) => {
        calls += 1;
        if (calls === 1) { taken.add(candidate); return true; }
        return false;
      },
    });

    expect(calls).toBe(2);
    expect(taken.has(code)).toBe(false);
  });
});
