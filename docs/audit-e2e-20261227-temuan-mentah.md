# Temuan audit e2e produksi — 27 Des 2026

| ID | Skenario | Halaman | Sumbu | Dampak | Temuan |
|---|---|---|---|---|---|
| T-01 | SKN-AUTH-01 | /login | S1 | P3 | `GET /favicon.svg` 404 — tab browser tanpa ikon |
| T-02 | SKN-AUTH-01 | /login | S6 | P1 | admin@hrms.com masih menerima kata sandi demo `Admin123!` yang tertulis di repo, dan TIDAK dipaksa ganti (gate mustChangePassword hanya berlaku untuk admin yang baru di-seed) |
| T-03 | SKN-DASH-01 | /dashboard | S5 | P2 | Grafik "Headcount per Departemen" menampilkan kategori **"Unknown"** untuk 1 karyawan tanpa departemen — placeholder teknis di layar utama |
| T-04 | SKN-DASH-01 | /dashboard | S5 | P2 | "Aktivitas Terbaru" berbunyi "Super admin tenant access · API" — kalimat teknis, bukan peristiwa yang dimengerti pembeli |
| T-05 | SKN-ORG-01 | /organization/companies | S5 | P2 | Kolom Status menampilkan enum mentah `ACTIVE`; di halaman Cabang nilai yang sama ditulis "Aktif" — tidak konsisten antar halaman |
| T-06 | SKN-ORG-02 | /organization/branches | S3,S4 | **P1** | Form "Buat Cabang": combobox Perusahaan* tidak punya nilai awal DAN tidak punya placeholder (tampak kosong melompong); menekan Simpan tidak mengirim apa pun dan **tidak menampilkan pesan apa pun** — tombol diam. Pembeli menyimpulkan "simpan rusak". Butuh 2 percobaan sebelum ketahuan |
| T-07 | SKN-ORG-02 | /organization/branches | S5 | P3 | Kode cabang otomatis terbaca berantakan: nama "AUDIT-20261227 Cabang Uji" → `BR-AUDIT-202612-261227-60F4` (tanggal dobel) |
| T-08 | SKN-ORG-02 | /organization/branches | S5 | P2 | Teks campur bahasa: "policy attendance per branch", "Attendance akan fallback ke rule default/manual sampai policy branch diaktifkan", label kartu "Attendance Policy" |
| T-09 | SKN-ORG-02 | /organization/branches | S5 | P3 | Cabang baru menampilkan "Radius: - m" — tanda hubung sebagai nilai kosong |
| T-10 | SKN-EMP-01 | /employees/new | S4 | **P1** | "Buat Karyawan" gagal 422 dan layar **tidak menampilkan apa pun**. Diverifikasi ketat: klik Simpan menghasilkan diff snapshot seluruh halaman = "None" (nol perubahan), sementara uji identik di /payroll/runs/new MEMUNCULKAN node `status` berisi pesan API. Jadi toast-nya memang tidak ada di form karyawan, bukan luput terpotret |
| T-11 | SKN-EMP-01 | /employees/new | S4 | **P1** | Pengisian minimal MUSTAHIL: field yang di UI tampak opsional ("Pilih...") dikirim sebagai string kosong dan ditolak backend — `gender`, `religion`, `maritalStatus` ("Expected 'MALE' \| 'FEMALE', received ''"), `positionId` ("Invalid uuid"). Tidak ada tanda * pada field-field itu |
| T-12 | SKN-EMP-01 | /employees/new | S4 | P2 | NPWP/BPJS Ketenagakerjaan/BPJS Kesehatan yang DIBIARKAN KOSONG tetap divalidasi formatnya ("harus 15 digit", "harus 11 digit", "harus 13 digit") — de facto wajib, padahal label tidak menandainya |
| T-13 | SKN-EMP-01 | /employees/new | S5 | P2 | Label "Gender" berbahasa Inggris di form berbahasa Indonesia (di daftar karyawan kolomnya "Tipe"/"Status" sudah Indonesia) |
| T-14 | SKN-EMP-01 | /employees/new | S5 | P2 | Nilai awal "Tipe Kerja" = `PERMANENT` dan "Kategori Karyawan" = `OFFICE` — enum mentah, padahal daftar karyawan menampilkannya sebagai "Karyawan tetap" |
| T-15 | SKN-EMP-02 | /employees + /dashboard | S5 | P3 | Karyawan tanpa departemen ditulis "-" di daftar tapi "Unknown" di grafik dashboard |
| T-16 | SKN-EMP-01 | /employees/new | S4 | **P1 — TERTINGGI** | **Menambah karyawan lewat UI MUSTAHIL.** Dropdown mengirim nilai yang tidak pernah diterima API: `Male`/`Female` vs `MALE`/`FEMALE`; `Islam`/`Christian`/`Catholic`/`Other` vs `ISLAM`/`KRISTEN_PROTESTAN`/`KRISTEN_KATOLIK`/`KONGHUCU`/`LAINNYA`; `Single` vs `SINGLE`. Dikosongkan → 422; diisi → 422. Akar masalah di `frontend/src/modules/employee/pages/EmployeeFormPage.tsx:207-226`. Diverifikasi lewat klik UI asli, bukan artefak otomasi. Daftar agama di UI juga tidak lengkap (tidak ada Konghucu) |
| T-17 | SKN-PAY-02 | /payroll/periods | S5 | **P1 untuk demo** | Halaman Periode Payroll SELURUHNYA berbahasa Inggris: judul "Payroll Periods", "Manage payroll periods and schedule", tombol "Add Period", "Search periods...", semua kolom (Period Name/Code/Frequency/Start Date/End Date/Pay Date/Status/Actions), empty state "No payroll periods found", tombol baris "Close Period" — padahal dialognya berbahasa Indonesia. Ini layar inti payroll |
| T-18 | SKN-PAY-02 | /payroll/periods | S5 | P2 | Enum mentah di tabel: `MONTHLY`, `DRAFT`; teks bantuan campur: "Code payroll period digenerate sistem saat create." |
| T-19 | SKN-PAY-03 | /payroll | S5 | P2 | Empat kartu angka uang menulis `0` telanjang tanpa "Rp" ("Total Gaji Bersih Terakhir: 0") |
| T-20 | SKN-PAY-04 | /payroll/runs/new | S4 | LULUS | Penolakan "Attendance harus dikonfirmasi sebelum payroll dihitung." BENAR tampil sebagai toast — jadi mekanisme toast ada di aplikasi; form karyawan tidak memakainya (lihat T-10) |
| T-21 | SKN-ATT-02 | /attendance | S5 | P2 | Check In gagal dengan toast BERBAHASA INGGRIS dan teknis: "No active work calendar found for the employee attendance context" |
| T-22 | SKN-LEAVE-02 | /leave | S3 | P2 | Di halaman **Manajemen Cuti** (layar HR), tombol "Pengajuan Baru" hanya bisa mengajukan untuk DIRI SENDIRI — HR tidak punya jalan mengajukan atas nama karyawan. Pesannya benar ("Akun ini tidak tertaut ke data karyawan...") tapi fungsinya tidak ada di layar yang menjanjikannya |
| T-23 | SKN-PAY-01 | /payroll/salary-components | S5 | P2 | Toast validasi campur bahasa: "Amount harus > 0 untuk FIXED"; teks bantuan "Code salary component digenerate sistem dan tidak bisa diedit manual." |
| T-24 | SKN-PAY-01 | /payroll/salary-components | S5 | P2 | Enum mentah di tabel dan form: `ALLOWANCE`, `FIXED` (kolom Tipe/Metode), padahal kolom Kena Pajak/Aktif sudah "Ya"/"Aktif" |
| T-25 | SKN-REP-01 | semua halaman | S1 | **P1** | **Rate limit mematikan pemakaian normal**: `ratelimit-policy: 100;w=900` = 100 request / 15 menit / IP, global (bukan per-user). Audit ini kena 429 hanya dengan menyusuri ~15 halaman dalam 15 menit; satu halaman memicu 5-8 request. Satu kantor di belakang satu IP publik berbagi jatah itu untuk SEMUA karyawan. Bukti: `/reports/headcount` → 429, `ratelimit-remaining: 0`, `retry-after: 140`. Sumber: `RATE_LIMIT_MAX_REQUESTS` default 100 di `backend/src/config/index.ts`, aktif karena NODE_ENV=production |
| T-26 | SKN-REP-01 | /reports | S5 | **P1 untuk demo** | Halaman Laporan SELURUHNYA Inggris: "Reports", "Custom reports and analytics", tab "Headcount/Attendance/Leave/Payroll/Turnover/Recruitment", tombol "Export CSV" |
| T-27 | SKN-REP-01 | /reports | S2 | P2 | Saat gagal, halaman hanya menampilkan kalimat telanjang "Too many requests, please try again later." tanpa tombol coba lagi dan tanpa menjelaskan berapa lama harus menunggu (padahal server mengirim `retry-after: 140`) |
| T-28 | SKN-SS-02 | /my-payslips | S2 | P2 | Pesan menyesatkan: layar berkata "Belum ada slip gaji yang diterbitkan" padahal sebab aslinya akun tidak tertaut karyawan (API `payslips` dan `pin/status` → 400). Halaman Self Service pada kasus identik menjelaskannya dengan benar |
| T-29 | SKN-R3-ROLES | /admin/roles | S2 | **P1** | **RBAC KOSONG di produksi**: "Belum ada role" — tidak ada satu pun role untuk PT Digital Nusantara. Tanpa role, tidak ada yang bisa diberi hak akses |
| T-30 | SKN-A2-01 | /admin/users | S2 | **P1** | **Daftar pengguna kosong** (`/api/v1/users` → `data: []`): 8 karyawan tidak punya akun login sama sekali; hanya super admin global yang bisa masuk |
| T-31 | SKN-A2-01 | /admin/users | S4 | **P1** | Tombol "Buat User" MATI: nol request terkirim pada setiap percobaan. Akar masalah `AdminUsersPage.tsx` handleSubmit — `if (formMode === 'create' && !employeeRoleId) return`, dan `employeeRoleId` kosong karena role EMPLOYEE tidak ada (T-29). Tidak ada pesan yang teramati di layar saat tombol ditekan |
| T-32 | SKN-A2-01 | /admin/users | S3 | P2 | Form Tambah User tidak punya pilihan ROLE sama sekali; role EMPLOYEE diberikan diam-diam oleh kode. Admin tidak bisa membuat akun HR/manager dari layar ini |
| T-33 | SKN-A2-01 | /admin/users | S1 | P2 | Memilih karyawan di combobox membuat tampilan combobox Karyawan DAN Status menjadi kosong (nilai terpilih tidak ditampilkan kembali) |
| T-34 | SKN-R3 | /admin/roles | S5 | P3 | Kotak "Ketentuan RBAC" menampilkan istilah kode mentah ke pengguna: "bisa update `name`, `code`, `description`, `priority`", "Scope binding (`scope`, `companyId`, `groupId`)" |
| T-35 | SKN-R3-AUDIT | /admin/audit | S2 | P2 | Audit log tenggelam oleh baris teknis berulang `SUPER_ADMIN_TENANT_ACCESS` / entity `API` (±90% isi halaman 1); peristiwa bisnis nyata (CREATE SalaryComponent, CREATE PayrollPeriod) terkubur di antaranya |
| T-36 | SKN-R3 | /admin/company-settings | S5 | P2 | Bagian "Lainnya" menampilkan kunci mentah `public_career_page_enabled` dan `disbursement_provider` tanpa penjelasan — padahal seluruh bagian lain di halaman yang sama punya judul manusiawi + keterangan + nilai bawaan |
| T-37 | SKN-R3 | /admin/company-settings | S1 | P3 | Dua elemen `<main>` bersarang dalam satu halaman (struktur dokumen ganda) |
| T-38 | SKN-R2-05 | /assets | S1 | **P1** | Memuat ulang (F5), membuka tab baru, atau mem-bookmark halaman **Aset** menghasilkan **404 Not Found dari nginx** — dan URL-nya kehilangan port (`srv540825.hstgr.cloud/assets/`). Sebabnya folder statis hasil build bernama `assets` menutupi rute SPA `/assets`. Lewat klik menu halaman terbuka normal, jadi cacat ini hanya muncul saat reload — persis yang dilakukan orang saat halaman terasa aneh |
| T-39 | SKN-R2-05 | /assets | S5 | P2 | Modul Aset berbahasa Inggris: "Asset Management", "Manage company assets & assignments", "Add Asset", "Search assets...", "No assets found" — hanya tombol "Kategori" yang Indonesia |
| T-40 | SKN-R2-01 | /organization/chart | S2 | **P1** | Saat API gagal (429), halaman menampilkan **empty state yang meyakinkan** — "Belum ada struktur organisasi untuk company ini" dengan Divisi 0 / Departemen 0 / Jabatan 0 — padahal data ADA (3 departemen terlihat di /organization/departments). Kegagalan disamarkan sebagai kekosongan; pembeli akan menyimpulkan sistemnya kosong, bukan error |
| T-41 | SKN-R2-08 | /documents | S5 | P2 | Campur bahasa: judul "Document Management", kartu "Restricted"/"Akan Expired", "Repository dokumen dasar untuk company dan employee", empty state menyebut akronim "DMS" |
| T-42 | SKN-R2-09 | /employee-loans | S3 | P2 | Halaman berkata "Pengajuan pinjaman Anda akan tampil di sini" tetapi **tidak ada tombol mengajukan** sama sekali — hanya Refresh |
| T-43 | SKN-R2-13 | /travel-expenses | S5 | P2 | Judul "Travel & Expense", tombol "Travel Request"/"Expense Claim", tab "Business Trip" — bahasa Inggris di tengah deskripsi Indonesia |
| T-44 | SKN-R2-17 | /recruitment | S5 | P2 | Tombol filter memakai enum mentah: DRAFT / PUBLISHED / ON_HOLD / CLOSED / FILLED |
| T-45 | SKN-R2-26 | /lms | S5 | **P1 untuk demo** | Modul LMS SELURUHNYA Inggris: "Learning Management", "Manage training courses, sessions, and employee enrollments", "New Course", "Total Courses/Enrollments/Mandatory", "Search courses...", "All Categories", "No courses found", "Create training courses to get started" |
| T-46 | SKN-R2-14 | /workflow-engine | S5 | P2 | Campur bahasa: "Start Instance", tab "Templates/My Approvals/Instances", deskripsi "condition rule, inbox approval, dan instance workflow lintas modul" |
| T-47 | SKN-R2-29 | /performance | S5 | P2 | Sembilan tombol berjejer di header dengan nama campur: "Konfigurasi Method/Period/Library/Workflow", "Workspace Planning/Execution/Results" |
| T-48 | SKN-R3 | /admin/settings | S1,S2 | **P1 untuk demo** | Halaman placeholder ikut terkirim ke produksi: "Halaman pengaturan masih placeholder. Manajemen konfigurasi lengkap akan dibangun pada fase berikutnya." — lengkap dengan tombol "Simpan Perubahan" |
| T-49 | SKN-R3 | /admin/workflows | S5 | P2 | Subjudul membocorkan kode spesifikasi internal: "Kelola approval templates (A.4) dan batch approval MyApprovals (A.5)" |
| T-50 | pembersihan | /payroll/periods | S3 | P2 | Periode payroll tidak bisa dihapus dari UI — hanya Edit dan Close Period; periode yang salah dibuat menetap selamanya |
| T-51 | SKN-R3 | /admin/users, /organization/departments | S1 | P3 | Tombol aksi hanya ikon tanpa nama terbaca (accessibility name kosong) |

## Lulus
- SKN-AUTH-01: login < 3 dtk, UI Indonesia, mendarat di /dashboard
- /employee-loans, /benefits, /leave, /attendance, /self-service, /my-payslips, /payroll (dashboard), /payroll/runs, /payroll/bukti-potong, /work-calendar: judul & empty state berbahasa Indonesia yang bicara; "Rp 0" terformat benar
- SKN-R3-AUDIT: audit log MENCATAT tindakan audit ini (CREATE SalaryComponent/PayrollPeriod) dengan waktu, pengguna, dan IP
- /admin/company-settings: HALAMAN TERBAIK di aplikasi — tiap setelan punya penjelasan Indonesia, nilai bawaan, rentang, dan peringatan "Memindahkan uang:" untuk yang berdampak finansial
- SKN-SS-01: Self Service untuk akun tanpa karyawan MENJELASKAN dengan benar ("Akun ini belum tertaut ke data karyawan... Hubungi HR") — regresi lama sembuh
- SKN-ATT-03: Koreksi Absensi menonaktifkan tombol Ajukan + menjelaskan sebabnya
- SKN-PAY-06: daftar Payroll Run hidup, empty state mengarahkan ("Buat periode payroll lalu jalankan payroll untuk memulai")
- SKN-PAY-08: Bukti Potong menjelaskan syarat terbitnya 1721-VII dengan tepat
- SKN-CAL-01: empty state kalender TELADAN ("Belum ada kalender kerja" + tombol "Buat Kalender"); form sudah mencentang Sen-Jum 08:30-17:30, Sab/Min Libur; tersimpan benar
- SKN-PAY-01: Jumlah 0 ditolak dengan sebab; nilai valid tersimpan dan tampil "Rp 100.000" terformat benar
- SKN-LEAVE-01: halaman Cuti seluruhnya bahasa Indonesia, filter status lengkap, empty state bicara
- SKN-ATT-01: halaman Kehadiran bahasa Indonesia, kartu Hadir/Terlambat/Absen, empty state bicara
- SKN-PAY-02: periode tersimpan, Kode otomatis, tanggal terisi default 01-31 Des 2026
- SKN-PAY-04: pemilih Jenis Run tampil lengkap dengan penjelasan tiap jenis; periode otomatis terpilih
- SKN-ORG-04: departemen tersimpan, Kode terisi otomatis (janji "dibuat otomatis" ditepati)
- SKN-EMP-02: daftar karyawan rapi — "Karyawan tetap"/"Aktif"/"Masa percobaan", tanggal dd/mm/yyyy, filter status lengkap
- SKN-ORG-03: cabang tanpa nama DITOLAK di klien, nol request terkirim (benar)
- SKN-ORG-02: setelah perusahaan dipilih, POST 201 dan cabang langsung muncul di daftar tanpa refresh manual
- SKN-DASH-01: kartu & grafik hidup; "Belum ada catatan absensi pada 90 hari terakhir" = empty state bicara; tanggal "Minggu, 27 Desember 2026" benar
