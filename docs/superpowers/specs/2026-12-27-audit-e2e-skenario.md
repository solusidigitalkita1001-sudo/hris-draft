# Katalog skenario audit end-to-end

Pendamping `2026-12-27-audit-e2e-kelayakan-jual-design.md`. Dokumen itu
menetapkan sumbu penilaian (S1–S6), tingkat dampak (P1–P3), dan aturan data;
dokumen INI berisi skenario yang dijalankan satu per satu.

Label tombol/field di bawah diambil dari kode UI (`frontend/src/modules/**` +
kamus i18n), bukan dugaan. Bila label di produksi berbeda dari yang tertulis
di sini, itu sendiri temuan (build produksi tertinggal dari repo).

## 0. Konvensi

- **ID**: `SKN-<MODUL>-<nn>`. Dirujuk di laporan temuan.
- **Struktur tiap skenario**: Prasyarat → Langkah → Lulus bila → Bukti.
- **Bukti wajib**: screenshot halaman; untuk aksi yang menulis, tambahkan
  status + body ringkas respons API; untuk kegagalan, pesan console.
- **Akun**: `A1` = admin/HR, `A2` = karyawan biasa.
- **Penanda data**: semua nilai yang ditulis audit memuat `AUDIT-20261227`.
- Tiap skenario menyebut sumbu yang diujinya. Satu skenario boleh menjatuhkan
  lebih dari satu sumbu.

## 1. Fixture audit (nilai konkret yang akan ditulis)

| Objek | Nilai |
|---|---|
| Cabang | `AUDIT-20261227 Cabang Uji` |
| Departemen | `AUDIT-20261227 Departemen Uji`, cost center `CC-AUDIT-20261227` |
| Jabatan | `AUDIT-20261227 Staf Uji` |
| Karyawan | Nama `Audit Satu`, KTP `3201012712260001`, email `audit+20261227@example.test`, telepon `081200000001` |
| Akun A2 | email karyawan di atas, role `EMPLOYEE` |
| Kalender kerja | `AUDIT-20261227 Kalender Uji`, tahun berjalan |
| Komponen gaji | `AUDIT-20261227 Tunjangan Uji`, tipe ALLOWANCE, FIXED, Rp 100.000 |
| Periode payroll | `AUDIT-20261227 Periode Uji`, bulan berjalan |
| Payroll run | `AUDIT-20261227 Run Uji`, jenis REGULAR — **dibuat lalu di-void** |
| Pengajuan cuti | tanggal kerja terdekat, alasan `AUDIT-20261227 uji cuti` |

Nomor karyawan/kode departemen/kode komponen dibiarkan kosong bila UI
menjanjikan "Akan dibuat otomatis oleh sistem" — justru untuk menguji janji itu.

## 2. Ring 1 — skenario dalam

### Masuk & kerangka (SKN-AUTH)

**SKN-AUTH-01 — masuk sebagai A1** · S1, S5
Prasyarat: kredensial A1.
Langkah: buka `/login` → isi email+password → Masuk.
Lulus bila: mendarat di `/dashboard` < 10 detik; bila muncul paksa ganti
password, formnya menjelaskan sebabnya dalam bahasa Indonesia dan setelah
diganti akses pulih.
Bukti: screenshot login + dashboard, daftar request gagal.

**SKN-AUTH-02 — sesi bertahan refresh** · S1
Langkah: tekan refresh di `/dashboard`.
Lulus bila: tetap masuk, tidak dilempar balik ke `/login`.

**SKN-AUTH-03 — menu yang tampil sesuai peran A1** · S6
Langkah: baca seluruh sidebar; catat menu yang tampil.
Lulus bila: tiap menu yang tampil benar-benar bisa dibuka (tidak ada yang
berakhir `/unauthorized` atau 403).

### Dashboard (SKN-DASH)

**SKN-DASH-01 — dashboard di sistem kosong** · S1, S2, S5
Langkah: buka `/dashboard`.
Lulus bila: kartu/grafik memuat tanpa error; angka nol punya konteks
("belum ada data", bukan "0" telanjang); tidak ada enum mentah; rupiah
ber-format id-ID.

### Organisasi (SKN-ORG)

**SKN-ORG-01 — daftar perusahaan** · S1, S2, S3 — `/organization/companies`
Lulus bila: daftar memuat; ada tombol membuat perusahaan; menekannya membuka
form terisi pilihan.

**SKN-ORG-02 — buat cabang** · S3, S4 — `/organization/branches`
Langkah: tombol tambah → isi nama `AUDIT-20261227 Cabang Uji` + field wajib →
Simpan.
Lulus bila: tersimpan dan muncul di daftar tanpa refresh manual.

**SKN-ORG-03 — cabang tanpa nama ditolak dengan sebab** · S4
Langkah: buka form cabang → kosongkan nama → Simpan.
Lulus bila: ditolak dengan pesan yang menyebut field-nya, bukan "Gagal" saja
dan bukan balon validasi berbahasa Inggris.

**SKN-ORG-04 — buat departemen** · S3, S4 — `/organization/departments`
Langkah: tambah → `AUDIT-20261227 Departemen Uji`, kode dikosongkan,
cost center `CC-AUDIT-20261227` → Simpan.
Lulus bila: tersimpan DAN kode terisi otomatis (janji "Akan dibuat otomatis
oleh sistem" ditepati).

**SKN-ORG-05 — buat jabatan** · S3, S4 — `/organization/positions`
Lulus bila: tersimpan dan terpilih saat membuat karyawan di SKN-EMP-01.

**SKN-ORG-06 — bagan organisasi berisi** · S1, S2 — `/organization/chart`
Lulus bila: setelah karyawan AUDIT ada, bagan menampilkannya; saat kosong,
bagan menjelaskan dirinya alih-alih kanvas putih.

### Karyawan (SKN-EMP)

**SKN-EMP-01 — buat karyawan pertama** · S3, S4, S5 — `/employees/new`
Langkah: isi Informasi Personal (Nama Depan `Audit`, Nama Belakang `Satu`,
Nomor Identitas (KTP), Email, Telepon), lalu Organisasi & Kepegawaian
(cabang/departemen/jabatan AUDIT, Kategori Karyawan, tanggal masuk) → Simpan.
Lulus bila: tersimpan; Nomor Karyawan terisi otomatis; semua dropdown berisi
data yang baru dibuat; tidak ada field wajib yang tak ditandai.
Catat: setiap field yang menolak tanpa menyebut sebab = P2.

**SKN-EMP-02 — daftar karyawan** · S1, S2 — `/employees`
Lulus bila: karyawan AUDIT muncul; pencarian menemukannya; kolom tidak
menampilkan enum mentah (status, jenis kelamin, tipe kepegawaian).

**SKN-EMP-03 — detail karyawan** · S1, S5, S6 — `/employees/:id`
Lulus bila: seluruh tab terbuka tanpa error; bagian gaji hanya tampil untuk
yang berhak; tanggal/rupiah ber-format Indonesia.

**SKN-EMP-04 — edit karyawan** · S4 — `/employees/:id/edit`
Langkah: ubah telepon → Simpan.
Lulus bila: perubahan tersimpan dan terlihat di detail.

**SKN-EMP-05 — import CSV menjelaskan dirinya** · S2, S4
Langkah: buka dialog Import Karyawan tanpa memilih file → Import.
Lulus bila: ditolak dengan pesan jelas; dialog menyebut format/kolom yang
diharapkan atau menyediakan contoh berkas.

### Kalender kerja & absensi (SKN-CAL, SKN-ATT)

**SKN-CAL-01 — buat kalender kerja** · S3, S4 — `/work-calendar`
Langkah: tambah → `AUDIT-20261227 Kalender Uji`, tahun berjalan, pilih Hari
Kerja → Simpan.
Lulus bila: tersimpan dan bisa dibuka detailnya (`/work-calendar/:id`).

**SKN-CAL-02 — hari libur** · S1, S2, S3 — `/work-calendar/holidays`
Lulus bila: daftar hidup; ada jalan menambah libur; libur nasional (bila
di-seed) tampil berbahasa Indonesia.

**SKN-ATT-01 — daftar absensi kosong** · S1, S2 — `/attendance`
Lulus bila: memuat; "Memuat context attendance..." tidak menggantung; empty
state menjelaskan cara mencatat absensi pertama.

**SKN-ATT-02 — catat absensi manual** · S3, S4 — `/attendance`
Langkah: aksi tambah → pilih karyawan AUDIT, Tanggal hari ini, Jam, Metode →
Simpan.
Lulus bila: tersimpan dan muncul di daftar hari itu; bila metode menuntut
lokasi/foto, penolakannya menjelaskan syaratnya.

**SKN-ATT-03 — koreksi absensi (sisi A1)** · S1, S2 — `/attendance-corrections`
Lulus bila: halaman hidup; filter Semua/Menunggu/Disetujui/Ditolak bekerja;
empty state "Belum ada pengajuan koreksi" tampil wajar.

### Cuti (SKN-LEAVE)

**SKN-LEAVE-01 — daftar cuti** · S1, S2 — `/leave`
Lulus bila: memuat; tab Menunggu/Disetujui bekerja; empty state bicara.

**SKN-LEAVE-02 — ajukan cuti dari sisi pengelola** · S3, S4 — `/leave`
Langkah: Pengajuan Baru → pilih karyawan AUDIT + jenis cuti + tanggal +
alasan → Ajukan.
Lulus bila: tersimpan; bila ditolak karena saldo/alokasi belum ada, pesannya
MENYEBUT itu dan menunjukkan jalan keluarnya (P2 bila hanya "Gagal").

**SKN-LEAVE-03 — detail & pembatalan** · S1, S4 — `/leave/:id`
Lulus bila: detail terbuka; aksi batal/approve sesuai status; setelah
dibatalkan statusnya berubah tanpa refresh manual.

### Self-service & slip (SKN-SS)

**SKN-SS-01 — self-service sebagai A1** · S1, S2, S6 — `/self-service`
Lulus bila: bila A1 tidak tertaut karyawan, halaman MENJELASKAN itu dan tidak
menggantung (regresi yang pernah terjadi).

**SKN-SS-02 — slip gaji saya** · S1, S2 — `/my-payslips`
Lulus bila: "Belum ada slip gaji yang diterbitkan" tampil; alur PIN
("PIN slip gaji belum diatur" → "Atur PIN") bisa dijalani sampai selesai.

**SKN-SS-03 — detail slip** · S1, S5 — `/payroll/payslips/:id`
Prasyarat: slip dari SKN-PAY-04 sudah ada.
Lulus bila: komponen earning/deduction terbaca, rupiah id-ID, total konsisten
dengan daftar.

### Payroll (SKN-PAY)

**SKN-PAY-01 — komponen gaji** · S3, S4 — `/payroll/salary-components`
Langkah: Tambah Komponen → `AUDIT-20261227 Tunjangan Uji`, Tipe ALLOWANCE,
Metode FIXED, Jumlah 100000 → Simpan. Ulangi sekali dengan Jumlah 0.
Lulus bila: yang valid tersimpan; yang Jumlah 0 ditolak dengan pesan
"harus > 0 untuk FIXED" dalam bahasa yang utuh.

**SKN-PAY-02 — periode payroll** · S3, S4 — `/payroll/periods`
Langkah: tambah → nama AUDIT, Frekuensi, Tanggal Mulai/Selesai/Bayar bulan
berjalan → Simpan; sekali lagi dengan tanggal tidak lengkap.
Lulus bila: valid tersimpan dengan Kode otomatis; yang tidak lengkap ditolak
dengan "Tanggal wajib lengkap".

**SKN-PAY-03 — dashboard payroll** · S1, S2 — `/payroll`
Lulus bila: empat kartu (termasuk Bukti Potong) hidup dan tiap kartu
benar-benar mengarah ke halamannya.

**SKN-PAY-04 — buat payroll run** · S3, S4, S5 — `/payroll/runs/new`
Langkah: pilih Periode Payroll AUDIT → Nama Run AUDIT → Jenis Run REGULAR
(cek keempat pilihan tampil dengan penjelasannya) → Buat Run.
Lulus bila: run terbentuk, mendarat di `/payroll/runs/:id`, slip karyawan
AUDIT terbentuk atau alasan kosongnya dijelaskan.

**SKN-PAY-05 — run tanpa periode ditolak** · S4
Langkah: `/payroll/runs/new` → kosongkan periode → Buat Run.
Lulus bila: "Pilih payroll period terlebih dahulu" muncul dan tidak ada
request terkirim.

**SKN-PAY-06 — daftar run bisa dibuka** · S1 — `/payroll/runs`
Lulus bila: baris run AUDIT bisa diklik dan membuka detailnya (regresi yang
pernah terjadi: daftar tidak bisa dibuka).

**SKN-PAY-07 — void run mengembalikan keadaan** · S4 — `/payroll/runs/:id`
Langkah: pada run AUDIT berstatus COMPLETED → Void dengan alasan
`AUDIT-20261227`.
Lulus bila: status menjadi VOIDED, slipnya tetap terbaca sebagai bukti, dan
periode bebas dipakai run baru. **Tidak di-approve, tidak dibayarkan.**

**SKN-PAY-08 — bukti potong** · S1, S2 — `/payroll/bukti-potong`
Lulus bila: 1721-VIII dan daftar pesangon hidup; saat kosong menjelaskan
syaratnya (run APPLIED/approved), bukan error mentah.

### Laporan (SKN-REP)

**SKN-REP-01 — halaman laporan** · S1, S2, S5 — `/reports`
Lulus bila: tiap laporan memuat; **judul kolom berbahasa Indonesia** — kode
saat ini memuat "Department", "Count", "Leave Type", "Net Pay",
"Failed to load reports", jadi sumbu S5 diperiksa ketat di sini.

**SKN-REP-02 — ekspor** · S4
Langkah: jalankan satu ekspor.
Lulus bila: berkas terunduh dan isinya bukan kosong/HTML error.

## 3. Ring 2 — satu skenario per halaman

Pola sama untuk semuanya: buka → screenshot → periksa console/request gagal →
baca empty state → buka form aksi utama → tutup. Lulus bila S1+S2+S3 terpenuhi
dan tidak ada teks Inggris nyasar (S5).

| ID | Halaman | Aksi utama yang dibuka |
|---|---|---|
| SKN-R2-01 | `/organization` | pengalihan ke anak menu |
| SKN-R2-02 | `/organization/groups` | tambah grup |
| SKN-R2-03 | `/work-calendar/:id` | detail + pengaturan hari kerja |
| SKN-R2-04 | `/work-calendar/shifts` | tambah formula shift |
| SKN-R2-05 | `/assets` | tambah aset + pengelola kategori |
| SKN-R2-06 | `/benefits` | tambah plan benefit |
| SKN-R2-07 | `/benefits/plans/:id` | detail plan |
| SKN-R2-08 | `/documents` | unggah dokumen |
| SKN-R2-09 | `/employee-loans` | ajukan pinjaman |
| SKN-R2-10 | `/employee-loans/:id` | detail + jadwal angsuran |
| SKN-R2-11 | `/ewa` | tarik gaji awal (dibuka, tidak dieksekusi) |
| SKN-R2-12 | `/daily-activity` | tambah aktivitas harian |
| SKN-R2-13 | `/travel-expenses` | ajukan perjalanan dinas |
| SKN-R2-14 | `/workflow-engine` | daftar instance + aksi |
| SKN-R2-15 | `/offboarding` | mulai proses resign |
| SKN-R2-16 | `/offboarding/:id` | checklist clearance |
| SKN-R2-17 | `/recruitment` | tambah lowongan |
| SKN-R2-18 | `/recruitment/postings/new` | form lowongan |
| SKN-R2-19 | `/recruitment/postings/:id` | detail lowongan |
| SKN-R2-20 | `/recruitment/postings/:id/apply` | form lamaran publik |
| SKN-R2-21 | `/recruitment/candidates` | daftar kandidat |
| SKN-R2-22 | `/recruitment/candidates/new` | tambah kandidat |
| SKN-R2-23 | `/recruitment/pipeline` | papan tahapan |
| SKN-R2-24 | `/recruitment/interviews` | daftar wawancara |
| SKN-R2-25 | `/recruitment/interviews/new` | jadwalkan wawancara |
| SKN-R2-26 | `/lms` | daftar kursus |
| SKN-R2-27 | `/lms/courses/new` | buat kursus |
| SKN-R2-28 | `/lms/courses/:id` | detail kursus |
| SKN-R2-29 | `/performance` | dashboard kinerja |
| SKN-R2-30 | `/performance/cycles` | buat siklus |
| SKN-R2-31 | `/performance/goals` | tambah sasaran |
| SKN-R2-32 | `/performance/reviews` | daftar review |
| SKN-R2-33 | `/performance/execution` | eksekusi penilaian |
| SKN-R2-34 | `/performance/planning` | perencanaan |
| SKN-R2-35 | `/performance/results` | hasil |
| SKN-R2-36 | `/performance/my-results` | hasil milik sendiri |
| SKN-R2-37 | `/performance/self-review` | penilaian diri |
| SKN-R2-38 | `/performance/manager-review` | penilaian atasan |
| SKN-R2-39 | `/organization/positions` (ulang sbg daftar) | daftar jabatan |
| SKN-R2-40 | `/notifications` | daftar notifikasi |

## 4. Ring 3 — sapuan cepat

Pola: buka → screenshot → pastikan hidup (S1) dan gerbang akses benar (S6).
Tidak ada penulisan data.

`/admin/users` · `/admin/roles` · `/admin/audit` · `/admin/audit/:id` ·
`/admin/workflows` · `/admin/menu-access` · `/admin/data-scope` ·
`/admin/company-settings` · `/admin/ewa` · `/admin/daily-activities` ·
`/admin/settings` · `/organization/attendance-methods` ·
`/performance/config/libraries` · `/performance/config/methods` ·
`/performance/config/periods` · `/performance/config/workflows` ·
`/profile` · `/lms/courses/:id/edit` · `/employees/:id/edit` ·
`/login` · `/forgot-password` · `/reset-password` · `/unauthorized` ·
`/zzz-tidak-ada` (harus 404 ramah, bukan layar putih)

**SKN-R3-AUDIT** · S6 — `/admin/audit` harus memuat jejak tindakan audit ini
sendiri (pembuatan cabang/karyawan/run). Bila kosong, pencatatan audit tidak
jalan — P1.

## 5. Skenario peran karyawan (SKN-A2)

**SKN-A2-01 — buat akun karyawan** · S3, S4 — `/admin/users`
Langkah: buat user untuk karyawan AUDIT, role EMPLOYEE.
Lulus bila: tersimpan; kredensial awal disampaikan dengan jelas.

**SKN-A2-02 — masuk sebagai A2** · S1
Lulus bila: mendarat di dashboard versi karyawan; bila `mustChangePassword`
aktif, alurnya bisa dilalui.

**SKN-A2-03 — sidebar A2 menyempit** · S6
Lulus bila: menu administrasi/payroll pengelola TIDAK tampil.

**SKN-A2-04 — menu terlarang ditolak lewat URL langsung** · S6
Langkah: ketik `/admin/users`, `/payroll/runs`, `/employees` di address bar.
Lulus bila: ditolak ke `/unauthorized` atau pesan setara — bukan halaman
terbuka, bukan layar putih.

**SKN-A2-05 — self-service milik sendiri terbuka** · S6
Langkah: `/self-service`, `/my-payslips`, `/attendance-corrections`,
`/performance/my-results`.
Lulus bila: semuanya terbuka untuk pemiliknya (regresi yang pernah terjadi:
halaman kinerja terkunci dari pemiliknya sendiri).

**SKN-A2-06 — ajukan cuti sebagai karyawan** · S3, S4 — `/self-service`
Lulus bila: pengajuan masuk dan terlihat oleh A1 di `/leave`.

**SKN-A2-07 — A1 menyetujui pengajuan A2** · S4
Lulus bila: status berubah dan pesan suksesnya menyebut status yang
SEBENARNYA terjadi (regresi yang pernah terjadi: bilang "disetujui" padahal
masih menunggu tahap berikutnya).

**SKN-A2-08 — tampilan ponsel Ring 1** · S1, S5
Langkah: lebar 390px pada `/dashboard`, `/self-service`, `/my-payslips`,
`/leave`.
Lulus bila: tidak ada geser horizontal (regresi yang pernah terjadi).

## 6. Pembersihan (urutan terbalik)

1. Void/batalkan: payroll run AUDIT (bila belum), pengajuan cuti AUDIT,
   koreksi absensi AUDIT.
2. Hapus: absensi AUDIT → periode AUDIT → komponen gaji AUDIT →
   kalender AUDIT.
3. Hapus akun A2 → karyawan AUDIT → jabatan → departemen → cabang.
4. Catat di laporan setiap objek yang **menolak dihapus** beserta alasan yang
   ditampilkan sistem — penolakan yang beralasan adalah fitur, penolakan tanpa
   alasan adalah temuan.
5. Sisa yang memang tak bisa hilang (audit log, nomor urut terpakai,
   notifikasi terkirim) didaftar terbuka.

## 7. Hipotesis awal dari pembacaan kode (wajib diverifikasi, bukan temuan)

Dicatat agar tidak terlihat seperti penemuan baru bila nanti terbukti, dan
agar jujur bila ternyata salah:

- `/reports` memuat judul kolom dan pesan error berbahasa Inggris
  ("Department", "Count", "Leave Type", "Net Pay", "Failed to load reports").
- Pesan payroll mencampur bahasa: "Gagal memuat payroll periods",
  "Pilih period lalu jalankan proses payroll", "Gagal membuat salary
  component", "Name wajib diisi".
- Beberapa halaman menjanjikan kode otomatis ("Akan dibuat otomatis oleh
  sistem"); janji itu diuji di SKN-ORG-04, SKN-PAY-01, SKN-PAY-02.

Hipotesis yang tidak terbukti di produksi ditulis sebagai "diperiksa, tidak
terbukti" — bukan dihapus diam-diam.
