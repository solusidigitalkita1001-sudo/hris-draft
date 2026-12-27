# Skenario audit end-to-end — sudut pandang kelayakan jual

Tanggal: 27 Desember 2026 · Target: produksi `srv540825.hstgr.cloud`
(SPA `:8083`, API `:8084`) · Keadaan data: kosong/demo.

## 1. Tujuan

Menjawab satu pertanyaan, menu per menu: **kalau calon pembeli membuka sistem
ini hari ini, apa yang dia lihat?** Bukan apakah kodenya benar — itu urusan
test — melainkan apakah tiap halaman hidup, menjelaskan dirinya saat kosong,
punya jalan masuk membuat data pertama, dan tidak membuat orang ragu lewat
bahasa campur aduk atau angka yang salah format.

Audit ini **tidak** menggantikan suite test. Ia menangkap kelas cacat yang
lolos dari test: halaman yang tak pernah dirender di browser nyata, empty
state yang bisu, tombol yang membuka dialog kosong, enum mentah yang tampil ke
pengguna.

## 2. Lingkungan dan prasyarat

- Browser nyata (Playwright) terhadap produksi, bukan server lokal: yang
  diaudit adalah apa yang benar-benar dilayani ke pembeli, termasuk hasil
  build, konfigurasi CORS/CSRF, dan data yang ada di sana.
- Dua akun diperlukan:
  - **A1 — pengelola**: SUPER_ADMIN atau COMPANY_ADMIN. Dipakai untuk Ring 1–3.
  - **A2 — karyawan biasa**: role EMPLOYEE yang tertaut ke satu data karyawan.
    Dipakai untuk memeriksa sisi self-service dan untuk membuktikan bahwa menu
    pengelola memang tertutup baginya. Bila A2 belum ada, ia DIBUAT dari A1
    selama audit (dengan penanda, lihat §3) — pembuatannya sendiri menjadi
    bagian uji.
- Bila akun A1 masih berstatus `mustChangePassword`, langkah paksa-ganti-
  password adalah temuan pertama yang dicatat (bukan penghalang): alurnya
  dijalani, lalu audit lanjut.

## 3. Aturan data di produksi

Audit boleh menulis, dengan tiga aturan mengikat:

1. **Semua data buatan audit diberi penanda `AUDIT-20261227`** pada nama/kode/
   deskripsinya (mis. cabang `AUDIT-20261227 Cabang Uji`, karyawan dengan
   nomor `AUDIT-20261227-001`, email `audit+20261227@example.test`).
2. **Tidak menyentuh data yang sudah ada.** Tidak ada edit, tidak ada hapus,
   tidak ada pembatalan terhadap baris yang bukan buatan audit — termasuk saat
   sebuah form memuat data lama secara default.
3. **Dibersihkan di akhir**, berurutan terbalik dari pembuatannya. Yang
   TIDAK bisa dibersihkan dicatat terbuka di laporan: baris audit log (memang
   immutable), nomor urut yang sudah terpakai, notifikasi yang terkirim, dan
   entri yang ditolak dihapus oleh aturan bisnis (mis. periode yang sudah
   dipakai run).

Jalur uang boleh dieksekusi sampai tahap yang reversibel: payroll run boleh
dibuat dan di-void (void mengembalikan klaimnya — jalur itu justru yang
menarik diuji), tetapi **approve/disburse/pembayaran nyata tidak dieksekusi**,
karena tidak ada jalan mundur yang bersih dan uang sungguhan bisa terkirim.

## 4. Enam sumbu penilaian

Tiap halaman dinilai pada sumbu yang sama, supaya temuan bisa dibandingkan
antar modul:

| # | Sumbu | Lulus bila |
|---|---|---|
| S1 | **Hidup** | Route termuat < 10 detik, tidak ada layar putih, 404 palsu, 500, atau spinner yang tak pernah selesai. Console browser tanpa error merah. |
| S2 | **Empty state bicara** | Saat kosong, halaman menjelaskan apa isinya dan langkah berikutnya — bukan tabel kosong tanpa kata atau angka 0 tanpa konteks. |
| S3 | **Jalan masuk ada** | Ada tombol/rute untuk membuat data pertama, dan menekannya benar-benar membuka form yang terisi pilihannya (dropdown tidak kosong melompong). |
| S4 | **Aksi utama tuntas** | Simpan dengan data valid berhasil dan hasilnya muncul di daftar; simpan dengan data tidak valid ditolak dengan pesan yang menyebut sebabnya. |
| S5 | **Bahasa & angka** | Tidak ada enum mentah (`ACTIVE`, `PKWTT`, `MANUAL`), rupiah ber-format id-ID, tanggal konsisten, tidak ada teks Inggris nyasar di UI berbahasa Indonesia. |
| S6 | **Tidak bocor** | Akun yang dipakai hanya melihat data dan aksi yang menjadi haknya; tombol yang tampil tidak berakhir 403; halaman milik sendiri tidak terkunci dari pemiliknya. |

Tiap temuan dicatat dengan: halaman + route, sumbu yang jatuh, langkah
reproduksi, bukti (screenshot / pesan console / respons API), dan **dampak
jualan**:

- **P1 — mematikan demo**: pembeli berhenti di situ (halaman mati, alur utama
  buntu, data orang lain terlihat).
- **P2 — bikin ragu**: jalan terus tapi terlihat setengah jadi (empty state
  bisu, pesan error teknis, enum mentah di layar utama).
- **P3 — kosmetik**: terlihat oleh yang jeli saja.

## 5. Pembagian ring

### Ring 1 — diperiksa dalam (23 halaman)

Yang pasti dibuka pembeli di sepuluh menit pertama. Langkah per halaman:
buka → screenshot → periksa console + request gagal → baca empty state →
tekan aksi utama → isi data minimum valid → simpan → pastikan hasilnya muncul
→ ulangi sekali dengan data tidak valid untuk membaca pesan errornya.

`/dashboard` · `/employees` · `/employees/new` · `/employees/:id` ·
`/organization/companies` · `/organization/branches` ·
`/organization/departments` · `/work-calendar` · `/attendance` ·
`/attendance-corrections` · `/leave` · `/leave/:id` · `/self-service` ·
`/my-payslips` · `/payroll/payslips/:id` ·
`/payroll` · `/payroll/periods` · `/payroll/salary-components` ·
`/payroll/runs` · `/payroll/runs/new` · `/payroll/runs/:id` ·
`/payroll/bukti-potong` · `/reports`

### Ring 2 — diperiksa sedang (40 halaman)

Modul pendukung yang tetap ditanyakan pembeli. Langkah: buka → screenshot →
console/request gagal → empty state → buka form aksi utama (simpan hanya bila
murah dan reversibel) → tutup.

`/organization` (induk, harus mengarahkan ke anaknya) · `/organization/chart` ·
`/organization/groups` · `/organization/positions` ·
`/work-calendar/:id` · `/work-calendar/shifts` · `/work-calendar/holidays` ·
`/assets` ·
`/benefits` · `/benefits/plans/:id` · `/documents` · `/employee-loans` ·
`/employee-loans/:id` · `/ewa` · `/daily-activity` · `/travel-expenses` ·
`/workflow-engine` · `/offboarding` · `/offboarding/:id` · `/recruitment` ·
`/recruitment/postings/new` · `/recruitment/postings/:id` ·
`/recruitment/candidates` · `/recruitment/candidates/new` ·
`/recruitment/pipeline` · `/recruitment/interviews` ·
`/recruitment/interviews/new` · `/lms` · `/lms/courses/new` ·
`/lms/courses/:id` · `/performance` · `/performance/cycles` ·
`/performance/goals` · `/performance/reviews` · `/performance/execution` ·
`/performance/planning` · `/performance/results` · `/performance/my-results` ·
`/performance/self-review` · `/performance/manager-review`

### Ring 3 — disisir cepat (26 halaman)

Konfigurasi, administrasi, dan halaman tepi. Langkah: buka → screenshot →
pastikan hidup, tidak 500, dan gerbang aksesnya benar.

`/admin/users` · `/admin/roles` · `/admin/audit` · `/admin/audit/:id` ·
`/admin/workflows` · `/admin/menu-access` · `/admin/data-scope` ·
`/admin/company-settings` · `/admin/ewa` · `/admin/daily-activities` ·
`/admin/settings` · `/organization/attendance-methods` ·
`/performance/config/libraries` · `/performance/config/methods` ·
`/performance/config/periods` · `/performance/config/workflows` ·
`/notifications` · `/profile` · `/lms/courses/:id/edit` ·
`/employees/:id/edit` · `/recruitment/postings/:id/apply` · `/login` ·
`/forgot-password` · `/reset-password` ·
`/unauthorized` · rute tak dikenal (`/zzz-tidak-ada`, harus 404 yang ramah)

## 6. Urutan eksekusi

Dijalankan sebagai satu cerita, supaya data buatan audit di langkah awal
menjadi bahan untuk langkah berikutnya — dan supaya halaman detail (`/:id`)
punya isi untuk dibuka:

1. **Masuk sebagai A1**, lewati paksa-ganti-password bila muncul, potret
   dashboard kosong.
2. **Dasar organisasi**: perusahaan → cabang → departemen → jabatan
   (bertanda AUDIT).
3. **Karyawan pertama** lewat `/employees/new`, lengkap sampai bisa disimpan;
   catat tiap field yang menolak tanpa menjelaskan sebabnya.
4. **Akun A2** dibuat untuk karyawan itu (`/admin/users`), lalu dipakai login
   di sesi browser terpisah.
5. **Kalender kerja + shift + hari libur**, lalu **absensi** hari berjalan.
6. **Pengajuan dari sisi karyawan (A2)**: cuti, koreksi absensi, aktivitas
   harian — lalu **persetujuannya dari A1**.
7. **Payroll**: komponen gaji → periode → run REGULAR → slip → bukti potong →
   **void run** (tidak di-approve, tidak dibayarkan).
8. **Ring 2** disisir modul per modul, memakai karyawan AUDIT sebagai subjek.
9. **Ring 3** disisir cepat, termasuk cek bahwa A2 tidak bisa membuka menu
   administrasi.
10. **Pembersihan** terbalik, lalu catat sisa yang tak bisa dibersihkan.

## 7. Kriteria berhenti

Audit berhenti lebih awal dan melapor bila: ditemukan kebocoran data lintas
karyawan/perusahaan (P1 keamanan), ada aksi yang menghapus/mengubah data yang
bukan buatan audit, atau produksi menjadi tidak responsif. Selain itu audit
berjalan terus — halaman mati dicatat, bukan dijadikan alasan berhenti.

## 8. Keluaran

- `docs/audit-e2e-20261227.md` — laporan lengkap: tabel temuan terurut dampak
  (P1→P3), bukti per temuan, daftar data AUDIT yang dibuat dan status
  pembersihannya, serta daftar halaman yang LULUS (supaya cakupannya terbukti,
  bukan hanya daftar keluhan).
- Satu halaman Artifact ringkas untuk dibaca cepat: skor per modul, temuan P1
  di depan, screenshot kunci.
- Temuan yang layak jadi pekerjaan berikutnya diusulkan sebagai daftar
  perbaikan terurut, tanpa langsung dikerjakan.

## 9. Batas yang disengaja

Tidak diuji dalam audit ini, dan disebut terbuka di laporan: approve/disburse
payroll dan pembayaran nyata; pengiriman email/WhatsApp keluar; integrasi
mesin absensi fisik; aplikasi mobile; beban/performa di bawah tekanan;
kompatibilitas lintas browser (hanya Chromium); dan tampilan ponsel kecuali
pada halaman Ring 1 yang memang pernah bermasalah di layar sempit.
