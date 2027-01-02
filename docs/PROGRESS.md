# Progres pengerjaan

Satu bagian per tugas. Yang dicatat: apa yang berubah, apa yang membuktikannya
benar, dan apa yang sengaja dilewati. Keputusan beserta opsinya ada di
[DECISIONS.md](DECISIONS.md).

**Soal SHA di dokumen ini.** Setiap commit yang disebut di bawah (`77c6206`,
`d4ed5be`, `62f6366`, `e40c919`, dan seterusnya) adalah commit di
[PR #96](https://github.com/solusidigitalkita1001-sudo/hris-draft/pull/96), bukan
commit di `main`. PR itu di-squash saat merge — jadi di `main` semuanya menjadi
satu commit, `487021e`. SHA-nya tetap ditulis apa adanya karena justru itu yang
bisa diperiksa: tiap angka merujuk ke satu run CI yang berdiri sendiri, dan
daftar commit beserta run-nya tetap ada di PR tersebut. Run hijau terakhir
sebelum merge adalah `4a7e536`, commit merge `origin/main` ke dalam branch itu.

---

## Hambatan lingkungan yang berlaku untuk semua tugas

**Repo ini ada di dalam folder yang disinkronkan iCloud Drive**
(`/Users/f/Documents/...`), dan isinya sebagian masih `dataless` — tercatat ada
di disk tapi isinya harus diunduh saat dibaca. Ini bukan dugaan:

```
$ ls -lO backend/node_modules/.package-lock.json
-rw-r--r--  1 f  staff  hidden,compressed,dataless  333582 ...
                               ^^^^^^^^
```

Akibatnya **jest tidak bisa dijalankan sampai selesai di mesin ini.** Tiga
percobaan, tiga kegagalan yang semuanya di lapisan I/O, bukan di kode:

| Percobaan | Hasil |
|---|---|
| 1 | menggantung 63 menit pada 0% CPU, tidak pernah mencetak apa pun |
| 2 | `Error: ECANCELED: operation canceled, read` di `fs.readFileSync` saat memuat modul |
| 3 | `Error: ETIMEDOUT: connection timed out, read` (`errno -60`) di `fs.readFileSync` |

`ETIMEDOUT` pada pembacaan file lokal tidak mungkin terjadi di disk biasa; itu
tanda volume yang dilayani jaringan. `brctl download backend/node_modules`
sempat menghilangkan flag `dataless`, tapi percobaan berikutnya tetap berhenti
di I/O pada 0% CPU — iCloud mengusir isinya lagi.

Gejala lain dari penyebab yang sama, yang sudah terlihat sebelum ini:
`git status` memunculkan `docker/nginx/Dockerfile 2`, `Dockerfile 3`,
`docker-compose.prod 2.yml` — itu berkas konflik sinkronisasi, bukan berkas yang
ditulis siapa pun. Begitu juga `.git/index 5.lock` dan `.git/HEAD 2.lock`, yang
berbahaya karena nama aslinya (`index.lock`) adalah lock sungguhan milik git.

**Yang dipakai sebagai verifier sementara:** CI. `.github/workflows/ci.yml`
berjalan pada `push: branches: ['**']`, jadi mendorong branch sudah memicu
type-check + build (blocking) serta lint + test. Itu mesin yang filesystem-nya
sehat, dan itu yang menjalankan test untuk tugas-tugas di bawah.

**Belum dikerjakan karena butuh keputusan pemilik mesin:** memindahkan repo ke
luar iCloud, atau mematikan sinkronisasi folder Documents. Dua-duanya menyentuh
pengaturan pribadi di luar repo, jadi tidak diambil sendiri.

---

## Tugas — nomor karyawan: per perusahaan, dan boleh dibawa pelanggan

Diambil dari daftar "yang masih dikerjakan tangan saat onboarding" di
[tenant-onboarding.md](tenant-onboarding.md), satu-satunya butir di sana yang
ditandai eksplisit **"belum diperbaiki"**.

### Masalahnya ada dua, dan yang pertama adalah bug

`employees.employee_number` unik **di seluruh instalasi**, sementara **semua**
pemeriksaan di aplikasi sudah per perusahaan:

- `employeeRepository.findByEmployeeNumber(companyId, number)`
- pemindaian duplikat di import CSV, yang juga discoped per `companyId`
- pencarian karyawan dari punch mesin absensi
  (`attendance-device.service.ts:200`), yang sudah menyertakan `companyId`

Jadi kode dan database tidak sepakat. Tenant kedua yang memakai nomor milik
tenant pertama **lolos validasi**, lalu mati di indeks unik dengan error
constraint mentah — bukan 409. Tidak ada satu pun pemanggil yang bergantung pada
keunikan global; yang ada hanyalah indeks yang lebih ketat dari yang
dibutuhkan.

Yang kedua: `create()` membuang `employeeNumber` kiriman klien tanpa
pemberitahuan, padahal DTO-nya menerima field itu sejak awal
(`employee.dto.ts:32`) **dan import CSV sudah menghormatinya**. Dua jalur masuk
yang sama berperilaku berbeda.

### Yang berubah

| Berkas | Perubahan |
|---|---|
| `schema.prisma` | `employeeNumber` tidak lagi `@unique`; ditambah `@@unique([companyId, employeeNumber])` |
| `migrations/20261007100000_tenant_scoped_employee_number/` | drop indeks unik single-column, buat indeks komposit |
| `employee.service.ts` | `create()` memakai nomor kiriman klien kalau ada; pemeriksaan konflik kini melihat baris soft-deleted juga |
| `employee-number.test.ts` | baru |

Migrasinya **mencari indeks lama berdasarkan kolom, bukan berdasarkan nama.**
Preseden di repo (`20261002100000_tenant_scoped_leave_and_benefit_codes`) memakai
nama default Prisma di dalam guard `information_schema`; kalau nama di database
ternyata berbeda, guard semacam itu membuat migrasi **sukses tanpa melakukan
apa-apa** dan constraint global tetap terpasang. Versi di sini tidak punya mode
gagal itu.

Melonggarkan indeks unik global ke komposit tidak bisa gagal pada data lama:
kalau `(employee_number)` unik, `(company_id, employee_number)` pasti unik juga.

### Satu hal yang ikut ketemu

`findByEmployeeNumber` menyaring `deletedAt: null`, sedangkan indeks unik tidak
tahu soal soft delete. Nomor milik karyawan yang sudah dihapus karena itu lolos
pemeriksaan aplikasi lalu gagal di database — 500, bukan 409. Pemeriksaan
konflik di `create()` sekarang tidak menyaring `deletedAt`, dan ada test yang
menegaskan itu (`expect(where).not.toHaveProperty('deletedAt')`).

### Yang tidak diubah

`update()` tetap menolak penggantian nomor karyawan. Nomor itu dipakai sebagai
rujukan di data historis; menggantinya setelah payroll berjalan memutus jejak
itu. Lihat D-001 opsi C.

### Status verifikasi

`employee-number.test.ts` berisi 6 kasus, dan yang paling berarti ada tiga:
perusahaan kedua boleh memakai nomor yang dipegang perusahaan pertama (ini
**gagal pada skema sebelum migrasi di atas**), karyawan soft-deleted tetap
dihitung memegang nomornya, dan nomor kiriman klien benar-benar tersimpan.

**Belum dijalankan di mesin ini** — lihat hambatan lingkungan di atas. Hasil
yang berlaku adalah hasil CI pada branch `feat/portable-employee-number`. Jangan
anggap tugas ini selesai sebelum job `Backend (type-check + build [blocking],
lint + test [soft])` di branch itu hijau.

Satu hal yang **hanya CI yang bisa buktikan** dan memang perlu dibuktikan:
`schema.prisma` berubah tapi Prisma Client belum di-generate di mesin ini. Kalau
masih ada pemanggil yang menulis
`prisma.employee.findUnique({ where: { employeeNumber } })`, kode itu **berhenti
mengompilasi** setelah field tersebut bukan unik lagi. Job type-check di CI yang
akan menangkapnya. Pembacaan manual tidak menemukan pemanggil seperti itu, tapi
pembacaan manual bukan bukti.

### Apa yang CI tangkap, dan apa yang lolos dari type-check

Job type-check hijau, jadi dugaan di atas benar untuk pemanggil **bertipe**:
`EmployeeWhereUniqueInput` menolak `where: { employeeNumber }` begitu `@unique`
tingkat-field dilepas, dan tidak ada satu pun yang gagal kompilasi.

Yang lolos adalah seed. `05-test-data.seed.ts` memanggil lewat
`(prisma as any).employee.upsert(...)`, dan `as any` mematikan satu-satunya alat
yang bisa menangkap perubahan ini. Dua job gagal di langkah seed —
`Migration rehearsal (soft)` dan `Browser E2E (Playwright, soft)` — dengan pesan
yang sama:

```
Argument `where` of type EmployeeWhereUniqueInput needs at least one of
`id`, `email`, `companyId_employeeNumber`, `companyId_idNumber` or `companyId_phone`
```

Dua upsert diperbaiki ke
`where: { companyId_employeeNumber: { companyId, employeeNumber } }` — satu untuk
perusahaan utama, satu untuk tenant kedua (`companyDigi`). Pelajarannya bukan
"pembacaan manual kurang teliti": `(prisma as any)` menyembunyikan perubahan
skema dari compiler, jadi setiap perubahan `@unique` harus diperiksa langsung di
seed, bukan diserahkan ke type-check.

**Hasilnya: hijau.** Run CI pada commit `77c6206` lulus kesepuluh job, termasuk
dua yang tadi gagal (`Migration rehearsal`, `Browser E2E`) dan dua yang blocking
(`Backend type-check + build`, `Real-database integration suites`). Syarat
"jangan anggap selesai sebelum CI hijau" di atas sudah terpenuhi.

### Dilewati, tanpa ditebak

Tidak ada format atau tarif resmi yang tersentuh tugas ini, jadi tidak ada yang
perlu dilewati karena kurang sumber.

---

## Tugas — audit: di mana lagi pola nomor karyawan ada?

Hasilnya: [tenant-scoped-codes-audit.md](tenant-scoped-codes-audit.md).

Perbaikan nomor karyawan memunculkan pertanyaan yang tidak boleh dibiarkan
menggantung: kalau satu field unik global ternyata salah, di mana lagi? Caranya
mekanis — ambil setiap model di `schema.prisma` yang punya `companyId` **dan**
`@unique` tingkat-field. Dapat 24 model, lalu ditriase satu-satu.

### Yang ditemukan

**Sepuluh model membuang kode kiriman klien tanpa pemberitahuan**, pola yang
sama dengan `employeeNumber`: `Branch.code`, `Division.code`, `Department.code`,
`SubDepartment.code`, `Position.code`, `Asset.assetCode`, `PayrollPeriod.code`,
`SalaryComponent.code`, `TrainingCategory.code`, `TrainingCourse.code`,
`Role.code`.

DTO-nya bahkan jelas dirancang untuk nilai buatan manusia —
`z.string().min(2).max(50).toUpperCase().optional()`. `.toUpperCase()` tidak ada
gunanya untuk nilai yang dihasilkan mesin.

**Yang tidak ditemukan, dan ini kabar baik:** tidak ada satu pun tabrakan
antar-tenant seperti `LeaveType`. `generateSystemCode` menempelkan tanggal dan
empat digit acak, jadi indeks unik global praktis tidak pernah kena. Jadi daftar
di atas **bukan** bug data; yang rusak adalah pelanggan tidak bisa membawa
kodenya sendiri dan permintaannya ditolak tanpa suara.

**Sembilan field lain memang benar global** (token dan relasi satu-ke-satu), dan
`Employee.email` global **dengan sengaja** — di sana kode dan database sepakat.

### Yang hampir jadi temuan serius

`Role.code` sempat terlihat paling berbahaya: `companyId` nullable, role
tingkat-platform hidup di tabel yang sama dengan role tenant, dan tenant
**memang** bisa membuat role sendiri lewat `POST /rbac` dengan `code` kiriman
klien (`rbac.dto.ts:4,7`). Kalau kode itu dipakai, dua tenant yang sama-sama
ingin `SUPERVISOR` bertabrakan — persis bug `LeaveType`.

Ternyata `rbac.service.ts:51` juga generate dan membuang kode kiriman klien.
Jadi masuk kelas yang sama, bukan kelas tabrakan.

Satu catatan yang tersisa: `Role` **tidak** bisa langsung ikut pola
`@@unique([companyId, code])`. Di MySQL beberapa baris dengan
`company_id IS NULL` tetap lolos indeks unik komposit, jadi keunikan role
platform justru hilang. Model itu butuh pertimbangan sendiri.

### Kenapa ini laporan, bukan patch

Memperbaiki sepuluh model berarti satu migrasi dan perubahan perilaku di sepuluh
endpoint, sementara test tidak bisa dijalankan di mesin ini. Mengubah sepuluh
jalur tulis sekaligus tanpa bisa menjalankan satu test pun bukan keberanian,
itu kelalaian. Urutan yang masuk akal: satu model dulu sebagai pola
(`Asset.assetCode` — paling kecil, dan paling jelas milik pelanggan), buktikan
di CI, baru sisanya menyusul.

### Verifikasi

Tidak ada kode yang berubah, jadi tidak ada yang perlu dijalankan. Yang bisa
diperiksa adalah klaim-klaimnya, dan setiap klaim di dokumen itu menyebut berkas
dan nomor barisnya.

---

## Tugas — nomor aset: per perusahaan, dan boleh dibawa pelanggan

Butir pertama dari [tenant-scoped-codes-audit.md](tenant-scoped-codes-audit.md),
dipilih sebagai pola untuk sembilan model sisanya. Alasan pemilihannya ada di
D-005.

### Masalahnya

`assets.asset_code` unik di seluruh instalasi, padahal setiap pencarian aset di
aplikasi sudah difilter `companyId` dan nomor aset adalah hal yang dicetak
pelanggan di stikernya sendiri. Dua tenant yang sama-sama menamai laptop
pertamanya `AST-LAP-001` bukan konflik; itu dua perusahaan dengan daftar aset
masing-masing.

Dan seperti `employeeNumber`: `asset.dto.ts:6` menerima `assetCode` dari klien,
`asset.service.ts:33` membuangnya tanpa pemberitahuan lalu memakai
`generateSystemCode`. Nomor yang sudah tertempel di barangnya hilang tanpa 400,
tanpa peringatan.

### Yang berubah

| Berkas | Perubahan |
|---|---|
| `schema.prisma` | `assetCode` tidak lagi `@unique`; ditambah `@@unique([companyId, assetCode])` |
| `migrations/20261007110000_tenant_scoped_asset_code/` | drop indeks unik single-column (dicari berdasarkan kolom, bukan nama), buat indeks komposit, pastikan `@@index([assetCode])` ada |
| `asset.repository.ts` | `findByAssetCode(companyId, assetCode)` — `findUnique` jadi `findFirst` yang discoped perusahaan dan tidak menyaring `deletedAt` |
| `asset.service.ts` | `create()` memakai kode kiriman klien kalau ada |
| `05-test-data.seed.ts` | `upsert` dan dua `findUnique` aset pindah ke kunci komposit |
| `asset-code.test.ts` | baru |

Seed-nya **sengaja diperiksa lebih dulu kali ini** — pelajaran dari tugas
sebelumnya. Bedanya: tiga pemanggil aset di seed semuanya bertipe (bukan
`prisma as any`), jadi type-check CI akan menangkapnya kalau ada yang terlewat.

`deletedAt` tidak disaring di `findByAssetCode` dengan sengaja: indeks unik tidak
tahu soal soft delete, jadi aset yang sudah dihapus tetap memegang kodenya.
Menyaringnya berarti pemeriksaan lolos di aplikasi lalu gagal di database — 500,
bukan 409. Sama seperti `employeeNumber`.

### Yang tidak diubah

Sembilan model sisanya dari audit (`Branch.code`, `Division.code`,
`Department.code`, `SubDepartment.code`, `Position.code`, `PayrollPeriod.code`,
`SalaryComponent.code`, `TrainingCategory.code`, `TrainingCourse.code`). Pola di
atas sekarang jadi contohnya. `Role.code` tetap di luar daftar — alasannya di
D-005.

`update()` aset tidak disentuh; tugas ini hanya tentang jalur `create`.

### Status verifikasi

`asset-code.test.ts` berisi 5 kasus; yang paling berarti dua: perusahaan kedua
boleh memakai kode yang dipegang perusahaan pertama (ini **gagal pada skema
sebelum migrasi di atas**), dan kode kiriman klien benar-benar tersimpan.

**Belum dijalankan di mesin ini** — lihat hambatan lingkungan di atas. Yang
berlaku adalah hasil CI pada branch ini.

---

## Tugas — sembilan model sisanya: kode per perusahaan, dan boleh dibawa pelanggan

Sisa daftar di [tenant-scoped-codes-audit.md](tenant-scoped-codes-audit.md),
dikerjakan sesudah polanya hijau di CI pada `Asset.assetCode` (D-005).

### Yang berubah

Delapan model kehilangan `@unique` tingkat-field dan mendapat
`@@unique([companyId, code])`: `Branch`, `Division`, `Department`,
`SubDepartment`, `Position`, `PayrollPeriod`, `TrainingCategory`,
`TrainingCourse`. Satu migrasi,
`20261007120000_tenant_scoped_org_payroll_training_codes`, delapan blok dengan
bentuk yang sama seperti dua migrasi sebelumnya: cari indeks lama **berdasarkan
kolom, bukan nama**, buat indeks komposit, pastikan `@@index([code])` ada.

**`SalaryComponent` ternyata sudah punya `@@unique([companyId, code])`** —
audit mencatatnya di daftar yang salah. Yang tersisa untuk model itu hanya
perilaku `create`, dan itu yang diperbaiki.

Sembilan jalur `create` sekarang memakai kode kiriman klien kalau ada, dan
pemeriksaan konfliknya discoped per perusahaan:

| Service | Lookup |
|---|---|
| `branch`, `division`, `department`, `position` | `findByCode(companyId, code)` — `findUnique` jadi `findFirst` |
| `sub-department` | sama, tapi `companyId`-nya diambil dari departemen induk: DTO-nya tidak punya `companyId`, dan `repository.create()` yang biasanya menurunkannya baru jalan sesudah pemeriksaan kode |
| `training` kategori + kursus | `findCategoryByCode/findCourseByCode(companyId, code)`, plus pemeriksaan konflik yang sebelumnya **tidak ada sama sekali** |
| `payroll` periode | `findPayrollPeriodByCode(companyId, code)` baru, menggantikan pemindaian `findAllPayrollPeriods().some(...)` |
| `payroll` komponen gaji | sudah discoped; hanya kode kiriman klien yang dihormati |

36 pemanggil di `05-test-data.seed.ts` pindah ke kunci komposit — diperiksa
lebih dulu, bukan menunggu CI seperti pada tugas `employeeNumber`.

Pesan `update()` yang menolak penggantian kode ikut dikoreksi dari "is generated
by system and cannot be changed" menjadi "cannot be changed after creation" di
sembilan model itu dan di `employeeNumber`. Kodenya tidak lagi selalu dibuat
sistem, jadi kalimat lamanya sudah bohong. Perilakunya tidak berubah: kode tetap
tidak boleh diganti sesudah dibuat, karena dipakai sebagai rujukan di data
historis.

### Yang tidak diubah, dan satu sisa yang diketahui

`findSalaryComponentByCode` menyaring `deletedAt: null`, sementara indeks unik
tidak tahu soal soft delete — jadi komponen gaji yang sudah dihapus tetap
memegang kodenya dan `create` bisa gagal di database, 500 bukan 409. Itu bukan
dibuat oleh tugas ini. Lookup itu dipakai 12 tempat lain (termasuk jalur
bootstrap yang memang perlu mengabaikan baris terhapus), jadi mengubahnya adalah
perubahan tersendiri dengan risikonya sendiri, bukan tempelan di tugas ini.

`Role.code` tetap di luar — alasannya di D-005 dan di audit.

### Status verifikasi

- `org-unit-codes.test.ts` — 5 service × 5 kasus, satu tabel, supaya satu
  service yang keluar dari pola langsung gagal
- `training-code.test.ts` — kategori dan kursus
- `payroll-period-code.test.ts` — lookup periode: discoped per perusahaan dan
  **tidak** menyaring `deletedAt`

`createPayrollPeriod` dan `createSalaryComponent` tidak dapat test unit baru:
graf impor `payroll.service` terlalu besar untuk dimock dengan jujur. Jalur itu
dijaga `*.mysql.test.ts` yang jalan di job `Real-database integration suites
(blocking)`.

**Belum dijalankan di mesin ini** — lihat hambatan lingkungan di atas. Yang
berlaku adalah hasil CI pada branch ini: run pada commit `d4ed5be` lulus
kesepuluh job, termasuk `Real-database integration suites (blocking)`,
`Migration validation`, dan `Migration rehearsal` yang menjalankan seed.

---

## Tugas — `Role.code`: butir terakhir audit, dan satu-satunya yang tidak diubah skemanya

Keputusannya ada di D-006. Ringkasnya: `Role.companyId` nullable dan role
platform hidup di tabel yang sama, jadi `@@unique([companyId, code])` akan
**menghapus** jaminan keunikan role platform di MySQL alih-alih menambah jaminan
baru. Kode role juga bukan data pelanggan — form role di frontend sudah
menampilkannya sebagai field `disabled` yang terisi otomatis, dan payload-nya
tidak pernah memuat `code`.

### Yang berubah

| Berkas | Perubahan |
|---|---|
| `rbac.dto.ts` | `code` tidak lagi diterima: `z.undefined()` dengan pesan "Role code is generated by the system and cannot be set" — dikirim pun ditolak 400, bukan dibuang diam-diam |
| `rbac.service.ts` | dua cabang `dto.code` di `update()` dihapus (tidak bisa tercapai lagi), plus komentar kenapa keunikannya global |
| `rbac.dto.test.ts` | baru |

Tidak ada migrasi, tidak ada perubahan `schema.prisma`. Itu inti keputusannya.

### Status verifikasi

`rbac.dto.test.ts` menguji kontraknya langsung: payload tanpa `code` lolos,
payload dengan `code` gagal dengan pesan yang tepat, dan `update` tetap lolos
kalau tidak menyentuh kode.

Perilaku zod-nya **diverifikasi di mesin ini**, bukan ditebak — jalur ini tidak
butuh jest, cukup zod yang sudah terpasang:

```
$ node -e "... z.undefined({ invalid_type_error: '...' }) ..."
no code   -> {"success":true,"data":{"name":"x"}}
with code -> false [{"code":"invalid_type","expected":"undefined",...,
             "message":"Role code is generated by the system and cannot be set"}]
zod 3.25.76
```

Sisanya mengikuti hasil CI pada branch ini: **hijau di commit `e40c919`**,
kesepuluh job.

Commit pertama tugas ini (`62f6366`) merah, dan penyebabnya layak dicatat karena
bukan kebetulan: begitu DTO menolak `code`, tipe `CreateRoleDTO['code']` menjadi
`undefined`, dan `CreateRoleDTO & { code: string }` di repository membuat field
itu `undefined & string` — yaitu `never`. Satu error TS2322 menjatuhkan dua job
sekaligus (type-check, dan `administration-access.test.ts` yang mengimpor service
itu). Pelajarannya: menyempitkan tipe sebuah field di DTO **mengubah aljabar
setiap intersection yang memakainya**; `Omit` dulu, baru intersect.

---

## Tugas — audit soft delete pada komponen gaji

Sisa yang dicatat di tugas sembilan model: `findSalaryComponentByCode` menyaring
`deletedAt: null` padahal indeks uniknya tidak. Auditnya menemukan tiga hal, dan
yang paling besar bukan yang dicatat.

### Temuan 1 — payroll run bisa mati, bukan cuma salah kode status

Dua belas helper `ensure*Component` memakai pola cari-lalu-insert, dan
pencariannya menyaring baris terhapus. Kalau ada yang menghapus satu komponen
sistem (`EWA-DEDUCT`, `LATE_DEDUCTION_AUTO`, `THR_EARNING_AUTO`, …), pencarian
bilang kosong, `INSERT` jalan, dan **transaksi payroll run mati di indeks unik.**
Ini bukan 500 di form admin; ini perhitungan payroll yang gagal di tengah jalan.

Perbaikannya `reviveOrCreateSystemSalaryComponent` — `upsert` pada
`companyId_code` yang mengosongkan `deletedAt` dan mengaktifkan kembali. Dua belas
helper itu sekarang satu pemanggilan, dan dua baris cari-lalu-insert hilang dari
masing-masing. Alasan memilih "hidupkan" dan opsi yang ditolak ada di D-007.

### Temuan 2 — `isFixedAllowance` diterima DTO, tidak pernah ditulis

Ini yang paling serius, dan ketemu tanpa dicari. `createSalaryComponentSchema`
menerima `isFixedAllowance` (dengan komentar yang menjelaskan maksudnya), tapi
**`createSalaryComponent` dan `updateSalaryComponent` di repository tidak
memetakannya.** Jadi nilainya selalu jatuh ke `@default(false)`.

Field itu bukan kosmetik: `shared/payroll/statutory-wage.ts` memakai
`isFixedAllowance === true` untuk menyusun "upah sebulan", yang jadi basis **THR
(Permenaker 6/2016)** dan tarif harian pencairan cuti. Perusahaan yang menandai
tunjangan jabatannya sebagai tunjangan tetap tetap mendapat THR yang dihitung
dari basis lebih kecil — tanpa error, tanpa peringatan. Satu-satunya cara field
itu pernah bernilai `true` adalah backfill langsung di database, dan
`leave-encashment.service.ts` memang menyebut backfill itu.

Sekarang dipetakan di `create`, `update`, dan di jalur revive.

### Temuan 3 — yang memang sudah dicatat

Pemeriksaan konflik di `createSalaryComponent` memakai pencarian yang menyaring
`deletedAt`, jadi kode yang masih dipegang komponen terhapus lolos pemeriksaan
lalu mati di indeks — 500, bukan 409. Sekarang ada dua pertanyaan yang berbeda dan
dua method yang berbeda:

| Method | Untuk |
|---|---|
| `findSalaryComponentByCode` | pertanyaan bisnis: komponen yang sudah dihapus **tidak boleh** muncul di payslip |
| `findSalaryComponentByCodeIncludingDeleted` | pertanyaan keunikan: indeks unik tidak tahu soal soft delete, jadi komponen terhapus **masih memegang** kodenya |

### Yang tidak diubah

Pencarian `'PPH21'` di dua tempat (posting pajak) tetap memakai pencarian yang
menyaring baris terhapus — itu pertanyaan bisnis, dan memang benar begitu. Celah
UX "tidak ada cara memulihkan komponen yang dihapus" dicatat di D-007, tidak
ditambal di sini.

### Status verifikasi

`salary-component-code.test.ts` (baru, level repository seperti preseden
`payroll.maker-checker.test.ts`) menguji lima hal: `isFixedAllowance` benar-benar
ditulis di `create` dan di `update`, pencarian bisnis tetap menyaring
`deletedAt`, pencarian keunikan tidak, dan jalur revive memakai kunci komposit
plus mengosongkan `deletedAt` tanpa pernah memanggil `create`.

Jalur service-nya sendiri tidak dapat test unit baru: graf impor `payroll.service`
terlalu besar untuk dimock dengan jujur. Jalur itu dijaga `*.mysql.test.ts` di job
`Real-database integration suites (blocking)`.

---

## Tugas — indeks unik leave/benefit: cari berdasarkan kolom, bukan nama

Risiko yang dicatat sejak tugas nomor karyawan dan belum pernah ditutup.

### Masalahnya

`20261002100000_tenant_scoped_leave_and_benefit_codes` memindahkan
`leave_types.code` dan `benefit_plans.code` ke indeks unik per perusahaan. Tapi
DROP indeks lamanya dijaga **berdasarkan nama**:

```sql
SET @drop_leave := IF(
  (SELECT COUNT(*) ... AND index_name = 'leave_types_code_key') > 0,
  'DROP INDEX `leave_types_code_key` ON `leave_types`', 'DO 0');
```

Kalau di sebuah database nama indeksnya ternyata bukan itu, DROP-nya jadi `DO 0`
sementara `CREATE UNIQUE INDEX` kompositnya tetap sukses. Migrasinya **hijau di
atas database yang masih memaksa kode unik se-instalasi** — dan tenant kedua tetap
tertolak saat membuat katalog cutinya sendiri, tepat bug yang migrasi itu niat
perbaiki.

**CI tidak bisa menangkap ini.** Semua job CI memulai dari database kosong, di mana
nama indeksnya memang nama default Prisma. Hanya database yang sudah hidup yang
bisa menyimpang, dan di sana tidak ada yang memeriksanya.

### Yang berubah

Satu migrasi, `20261007130000_leave_benefit_unique_index_by_column`, dengan bentuk
yang sama seperti tiga migrasi sesudah migrasi bermasalah itu: cari indeks unik
single-column di kolom `code` **berdasarkan kolom**, drop apa pun namanya,
pastikan indeks komposit dan `@@index([code])` ada.

Tidak ada perubahan `schema.prisma` — bentuk akhirnya sudah benar sejak dulu. Yang
diperbaiki adalah database yang mungkin tidak sampai ke bentuk itu.

Aman di tiga keadaan: database yang sudah benar (tidak ada indeks single-column →
`DO 0`), database yang namanya beda (ketemu, di-drop), dan data lama (kalau
`(code)` unik maka `(company_id, code)` pasti unik — dan saat migrasi ini jalan,
indeks global itulah yang masih memaksa keunikannya).

### Cara memeriksa database yang sudah hidup

Migrasi di atas memperbaiki tanpa perlu tahu jawabannya lebih dulu, tapi kalau
ingin tahu apakah suatu database memang terkena, ini query baca-saja-nya:

```sql
SELECT table_name, index_name, GROUP_CONCAT(column_name ORDER BY seq_in_index) AS cols
  FROM information_schema.statistics
 WHERE table_schema = DATABASE()
   AND table_name IN ('leave_types', 'benefit_plans')
   AND non_unique = 0
 GROUP BY table_name, index_name;
```

Yang sehat hanya menampilkan `PRIMARY` (kolom `id`) dan
`*_company_id_code_key` (`company_id,code`). Baris unik apa pun yang kolomnya
hanya `code` adalah indeks lama yang lolos dari guard berbasis nama.

### Status verifikasi

Tidak ada kode aplikasi yang berubah. Yang bisa dibuktikan CI adalah
replay-safety-nya: job `Migration rehearsal` dan `Migration validation`
menjalankan seluruh rantai migrasi dari database kosong, jadi blok guard-nya harus
melewati keadaan "indeksnya sudah tidak ada" tanpa error. Skenario "nama indeksnya
beda" tidak bisa direproduksi di CI — itu sebabnya ia tidak pernah tertangkap.

---

## Tugas — jenis cuti dan benefit plan: konflik kode yang tidak pernah diperiksa

Dua model yang tidak tersentuh PR #96 karena indeks kompositnya sudah benar sejak
`20261002100000`. Yang belum diperiksa adalah jalur `create`-nya, dan dua-duanya
bermasalah.

### `LeaveType.create` sama sekali tidak memeriksa konflik

```ts
async createLeaveType(data: CreateLeaveTypeDTO) {
  const type = await leaveRepository.createLeaveType(data);   // langsung INSERT
```

Tidak ada pemeriksaan apa pun. DTO-nya **mewajibkan** `code` (dan itu benar —
kode jenis cuti memang dipilih pelanggan), jadi `ANNUAL`, `SICK`, `UNPAID` adalah
kode yang setiap tenant mau. Membuatnya dua kali, atau membuat ulang sesudah
menghapus, berarti `INSERT` mati di indeks unik dan pemanggil melihat **500**,
bukan 409. Ini jalur yang disentuh setiap pelanggan baru saat menyusun katalog
cutinya.

Sekarang ada `findLeaveTypeByCode(companyId, code)` yang **tidak** menyaring
`deletedAt` — indeks uniknya juga tidak — dan `createLeaveType` menjawab 409.

### `BenefitPlan` — dua hal

1. `findPlanByCode` menyaring `deletedAt: null`, padahal satu-satunya pemakainya
   adalah pemeriksaan keunikan di `createPlan`. Jadi filternya salah di
   satu-satunya tempat ia dipakai: plan yang sudah dihapus masih memegang
   kodenya, pemeriksaan lolos, lalu gagal di database. Filternya dihapus, bukan
   ditambah method kedua, karena tidak ada pemakaian bisnis yang perlu dijaga.
2. DTO-nya menerima `code` lalu membuangnya tanpa pemberitahuan — pola yang sama
   yang ditutup untuk sepuluh model di PR #96. BenefitPlan terlewat di sana
   karena auditnya menandai model ini "sudah komposit" dan berhenti di situ.
   Sekarang kode kiriman klien dipakai kalau ada.

### Yang diperiksa dan ternyata aman

`company-bootstrap.service.ts` memakai pola cari-lalu-create untuk leave type dan
komponen gaji default, tapi pencariannya `findUnique` pada kunci komposit — dan
`findUnique` komposit tidak bisa menyaring `deletedAt`, jadi baris terhapus
**ikut** ketemu dan bootstrap melewatinya alih-alih menabrak indeks. Tidak seperti
dua belas helper `ensure*Component` di payroll, yang memakai `findFirst` dengan
filter.

Pemetaan field di `createLeaveType` (spread seluruh DTO) dan `createPlan`
(dipetakan satu per satu) dua-duanya lengkap — tidak ada ulangan temuan
`isFixedAllowance` di sini.

### Status verifikasi

`leave-type-code.test.ts` dan `benefit-plan-code.test.ts` (baru): kode bebas →
tersimpan, kode terpakai → `ConflictError` tanpa pernah memanggil repository
create, pencarian discoped per perusahaan, dan untuk benefit plan kode kiriman
klien benar-benar dipakai sementara yang kosong/spasi tetap di-generate.
## Tugas — memulihkan komponen gaji yang dihapus

Menutup celah yang dicatat di D-007: sesudah pemeriksaan konflik diperbaiki,
komponen gaji yang di-soft-delete menjawab 409 dan **tidak ada cara memulihkan
barisnya**, jadi kodenya terkunci selamanya.

### Yang ditambahkan

| Endpoint | Izin | Catatan |
|---|---|---|
| `GET /payroll/salary-components/deleted` | `payroll:read` | daftar terpisah, bukan flag `includeDeleted` pada daftar normal — supaya tidak ada pemanggil lama yang tiba-tiba ikut menerima baris terhapus |
| `POST /payroll/salary-components/:id/restore` | `payroll:update` | beraudit (`action: 'RESTORE'`) |

`companyId` untuk restore diambil dari konteks permintaan, **bukan** dari
pemanggil: endpointnya hanya punya `:id`, dan id milik tenant lain tidak boleh
bisa dipulihkan dari sini. Pencariannya `{ id, companyId, deletedAt: { not: null } }`
— jadi id yang bukan milik perusahaan itu, dan id yang tidak dalam keadaan
terhapus, dua-duanya 404.

Keunikan tidak diperiksa saat restore, dan itu disengaja:
`@@unique([companyId, code])` mencakup baris terhapus juga, jadi selama baris itu
ada, tidak mungkin ada baris lain di perusahaan yang sama dengan kode yang sama.

### Yang ikut diperiksa, dan satu klaim yang dikoreksi

`deleteSalaryComponent(id)` memanggil `findSalaryComponentById(id)` yang tidak
menyebut `companyId` **di kodenya**. Itu sempat kucatat sebagai lubang tenant
isolation — **dan itu salah.** `SalaryComponent` ada di `COMPANY_SCOPED_MODELS`
(`shared/database/prisma.ts`), jadi middleware Prisma menyuntikkan `companyId`
dari konteks permintaan ke setiap query model itu; id milik tenant lain resolve
ke nol baris, bukan ke datanya. Backstop itulah yang dimaksud
[tenant-isolation-audit.md](tenant-isolation-audit.md) dengan "double backstop".

Endpoint restore yang baru tetap menulis filter `companyId` secara eksplisit.
Bukan karena backstop-nya kurang, tapi karena jalur yang hanya punya `:id` dan
mengubah data sebaiknya tidak bergantung pada satu lapisan saja — dan karena
`deletedAt: { not: null }` memang harus eksplisit.

### Status verifikasi

Tiga kasus baru di `salary-component-code.test.ts`: daftar terhapus hanya memuat
baris terhapus, pencarian sebelum restore memuat filter `companyId` **dan**
`deletedAt: { not: null }`, dan restore mengosongkan `deletedAt` + mengaktifkan
kembali sambil tetap discoped.

`docs/api-reference.md` ikut diperbarui (dua baris, dan hitungan operasi payroll
55 → 57).
## Tugas — backfill `isFixedAllowance` dan keputusan soal email karyawan

Dua sisa yang tidak butuh kode baru, dikerjakan bersama karena dua-duanya
berakhir di dokumen — kecuali satu bug yang ikut ketemu.

### `isFixedAllowance`: deteksi dan backfill

PR #98 memperbaiki jalur tulisnya, tapi data yang sudah ada tetap `0` semua.
`docs/fixed-allowance-backfill.sql` berisi empat bagian: apakah instalasi ini
terkena, kandidat tunjangan tetap per perusahaan (dipersempit ke `ALLOWANCE` +
`FIXED` + bukan komponen sistem, dengan jumlah karyawan yang memakainya),
**apakah ada payroll run THR yang sudah menyentuh kandidat itu**, dan `UPDATE`
bertarget id yang masih dikomentari.

Bagian ketiga yang paling penting: kalau ia mengembalikan baris, berarti ada THR
yang sudah dibayar dari basis yang kemungkinan lebih kecil dari seharusnya, dan
backfill saja tidak menyelesaikannya.

`UPDATE`-nya sengaja dibiarkan terkomentari dan tanpa daftar id. Mana yang
tunjangan tetap adalah keputusan HR — tidak ada aturan otomatis yang bisa
membedakan tunjangan jabatan (tetap) dari tunjangan transport harian (tidak
tetap) hanya dari datanya. Nama tabel dan kolom di berkas itu diverifikasi
terhadap `schema.prisma`, termasuk enum `PayrollRunType.THR`.

### `Employee.email`: tetap global, dan satu bug yang ikut ketemu

Keputusannya di D-008, beserta satu koreksi: dugaan bahwa memindahkannya
menyentuh autentikasi **tidak benar** — login dan reset password memakai model
`User`, bukan `Employee`. Alasan sebenarnya untuk tetap global adalah pengiriman
payslip dan notifikasi, yang memegang asumsi satu email = satu orang.

Yang ikut ketemu dan diperbaiki: `findByEmail` menyaring `deletedAt: null`
sementara indeks unik `Employee.email` mencakup baris terhapus. Email milik
karyawan yang sudah dihapus karena itu lolos pemeriksaan lalu gagal di indeks —
500, bukan 409. Dua-duanya pemakai method itu adalah pemeriksaan keunikan, jadi
filternya dihapus, bukan ditambah method kedua.

Ini instansi keempat dari pola yang sama (`employeeNumber`, komponen gaji,
benefit plan, sekarang email karyawan). Polanya layak disebut sekali lagi dengan
jelas: **indeks unik tidak tahu soal soft delete, jadi pemeriksaan keunikan tidak
boleh menyaring `deletedAt` — sementara pembacaan bisnis harus.**

### Status verifikasi

`employee-email-conflict.test.ts` (level service): email bebas tersimpan,
karyawan soft-deleted tetap dihitung memegang emailnya sehingga jawabannya 409.
`employee-email-lookup.test.ts` (level repository): `findByEmail` benar-benar
tidak menyaring `deletedAt`.

Berkas SQL-nya tidak dijalankan di mana pun — tidak ada database untuk
menjalankannya di mesin ini, dan isinya memang untuk dijalankan tangan.
## Tugas — audit: field yang diterima DTO tapi tidak pernah ditulis

Laporannya: [dto-vs-repository-audit.md](dto-vs-repository-audit.md). Lahir dari
`isFixedAllowance`, yang ketemu tanpa dicari dan dampaknya THR kurang bayar.
Pertanyaannya: di mana lagi?

### Caranya mekanis, dan alatnya disimpan

`backend/scripts/dto-vs-repository-audit.py` membandingkan field top-level setiap
schema zod `Create*`/`Update*` dengan nama yang muncul di body method yang
menerima DTO itu. Field yang tidak muncul sama sekali dilaporkan; method yang
meneruskan `data` utuh dilewati.

Skripnya disimpan, bukan dibuang sesudah dipakai, karena ia mengubah audit
sekali-pakai jadi pemeriksaan yang bisa diulang tiap kali ada kolom baru. Tidak
dimasukkan ke CI: heuristiknya meleset ke arah lapor-lebih, jadi keluarannya
daftar untuk ditriase, bukan daftar bug.

### Hasilnya: satu temuan nyata

`PayrollRun.notes` — diterima `createPayrollRunSchema`, ada kolomnya di model,
tidak pernah ditulis `createPayrollRun`. Catatan kenapa sebuah payroll run dibuat
hilang tanpa suara, dan tidak ada endpoint lain yang bisa mengisinya belakangan,
jadi kolom itu praktis mati. Dampaknya jejak audit, bukan uang. Diperbaiki.

Enam kandidat lain semuanya pass-through yang lolos saringan (`data` diteruskan
utuh ke Prisma atau ke service); rinciannya satu per satu ada di laporan.

### Kesimpulan yang layak dipegang

Pola `isFixedAllowance` **tidak** menyebar — dari seluruh modul hanya satu field
lain yang benar-benar hilang, dan itu kolom catatan. Yang berulang bukan
polanya, tapi **tempatnya**: tiga kehilangan field yang pernah terjadi
(`salary_components` dua kali, `payroll_runs` sekali) semuanya di repository yang
memetakan field satu per satu. Yang meneruskan `data` utuh tidak pernah
kehilangan apa pun.

### Status verifikasi

`payroll-run-notes.test.ts` (baru): `createPayrollRun` benar-benar menulis
`notes`. Skrip auditnya sendiri jadi verifikasi kedua — sesudah perbaikan,
`payroll.repository.ts:createPayrollRun` hilang dari keluarannya (7 kandidat
menjadi 6).
## Tugas — re-audit allowlist tenant middleware

Dipicu oleh kesalahanku sendiri: catatan di tugas endpoint restore menyebut
`deleteSalaryComponent` "tidak discoped per perusahaan" karena kodenya tidak
menyebut `companyId`. `SalaryComponent` ada di `COMPANY_SCOPED_MODELS`, jadi
middleware-lah yang menyuntikkan filternya — klaim itu salah dan sudah dikoreksi.
Tapi pertanyaan di belakangnya sah: untuk model mana klaim seperti itu benar?

Hasilnya ada di [tenant-isolation-audit.md](tenant-isolation-audit.md) bagian
"Re-audit Oktober 2026". Ringkasnya:

- **130 model punya `companyId`, 128 ada di allowlist.** Dua yang tidak
  (`UserCompanyAccess`, `UserRole`) memang tidak boleh ada di sana — yang pertama
  ayam-telur dengan pemilihan perusahaan, yang kedua `companyId`-nya nullable
  untuk role platform.
- Keempat temuan Tier 1/Tier 2 dari audit Sprint 2 diverifikasi **masih
  tertutup**, termasuk 13 tabel anak di `PARENT_SCOPES`.
- Satu model anak tanpa jaring: **`RolePermission`**. Aman karena dua-duanya
  pemanggilnya memvalidasi induk lewat `findById(roleId)` yang discoped, dan
  tidak ada pemanggil ketiga. **Tidak ditambahkan** ke `PARENT_SCOPES`: constraint
  `{ role: { companyId } }` akan membuat permission role platform
  (`companyId: null`, yaitu semua role bawaan) tak terbaca dalam konteks tenant.
  Menukar satu lapisan untuk model konfigurasi dengan risiko memecahkan
  autorisasi bukan pertukaran yang masuk akal sebelum jalur pembentukan token
  diperiksa. Dicatat sebagai Tier 2 terbuka.

### Tidak ada kode yang berubah

Itu hasilnya, bukan kemalasannya: yang dicari tidak ada. Satu-satunya kandidat
sudah aman lewat validasi induk, dan memperbaikinya "biar rapi" justru yang
berisiko.

### Status verifikasi

Tidak ada kode yang berubah, jadi tidak ada yang perlu dijalankan. Yang bisa
diperiksa adalah angkanya, dan tiap angka di laporan itu berasal dari
perbandingan mekanis `schema.prisma` terhadap kedua daftar di
`shared/database/`.

## Tugas — payroll correction run (GAP-14/21b)

Spec 8 Oktober diimplementasikan penuh: model `PayrollCorrection` +
migrasi + allowlist tenant, izin `payroll:correct` (HR_MANAGER, sejalan
dengan perannya menyiapkan run), endpoint register/list/cancel yang meniru
rapel, dan `calculateCorrectionPayroll` sejajar cabang THR. Dua deviasi sadar
dari spec dicatat di header spec-nya: batas potongan memperhitungkan pajak
supaya invarian "netto tidak pernah negatif" benar-benar berlaku, dan guard
periode memakai "bukan CLOSED" seperti run lain, bukan "harus ACTIVE".

### Status verifikasi

- Unit + DTO + guard: `payroll-correction.*.test.ts`,
  `payroll-correction-calc.test.ts`, `run-type-guards.test.ts`,
  `money-path-roles.test.ts` — hijau.
- Real MySQL (hris_payment_integration): `payroll-correction.mysql.test.ts`
  dan `payroll-calculation.mysql.test.ts` — 21 test hijau, termasuk register →
  run → APPLIED dan kelebihan-bayar-melebihi-earning.
- `npx tsc --noEmit` bersih.

## Tugas — SEVERANCE run (GAP-42, sisa separuh)

`calculateFinalPayroll` hanya mengutip angka; sekarang HR mendaftarkannya
(`POST /payroll/severance-payments`, izin `payroll:process` yang sudah ada —
tanpa izin baru) dan angkanya DIBEKUKAN: UP+UPMK+UPH per UU 13/2003 dengan
faktor pilihan HR, plus PPh 21 final PP 68/2009. Run bertipe `SEVERANCE`
membayar baris PENDING lewat maker-checker payroll biasa — run tidak
menghitung ulang dan tidak memajaki apa pun (earning `SEVERANCE_EARNING_AUTO`
isTaxable false). Satu pembayaran per resignation seumur hidup
(`@@unique([resignationId])`); baris CANCELLED dihidupkan kembali.

### Status verifikasi

- Unit: `payroll-severance.service.test.ts`, `payroll-severance-calc.test.ts`,
  `run-type-guards.test.ts`, `tenant-scope-coverage.test.ts` — hijau.
- Real MySQL: `payroll-severance.mysql.test.ts` (register TERMINATION → run →
  APPLIED + jejak + run kedua menolak) dan kedua suite payroll lain — hijau.
- `npx tsc --noEmit` bersih.

## Tugas — dasar upah harian (GAP-49)

`payBasis MONTHLY|DAILY` di `EmployeeSalary`; DAILY berarti `baseSalary` =
tarif sehari, dibayar run reguler sebagai `DAILY_WAGE_AUTO` = tarif × hari
hadir lewat mesin yang ada (pajak TER bulanan per PMK 168/2023, BPJS dan
potongan mengikuti upah riil). Alpha/cuti-tidak-dibayar dilewati (hukuman
ganda), 0 hadir → tanpa payslip, alokasi bulanan ditolak, lembur memakai
ekuivalen Kepmenaker 102/2004. Jalur berasumsi bulanan (THR, rapel, pesangon)
menolak/melewati DAILY dengan pesan jelas — keputusan tercatat di
docs/payroll-daily-wage.md dan plans/2026-10-11-daily-wage-basis.md.
Ikut terbawa: union `authorize` kini memuat action `correct` (luput dari
commit koreksi; tsc sebelumnya tidak menangkapnya karena node_modules berisi
duplikat Finder `@types/* 2` yang mematahkan typecheck — sudah dibersihkan).

### Status verifikasi

- `npx tsc --noEmit` bersih (0 baris).
- Unit: DTO pay-basis, guard rapel/THR/pesangon, pph21-method-wiring
  (pola diperbarui) — hijau; sweep 788 test payroll/onboarding/seeds hijau
  (2 kegagalan flaky async audit-log di run paralel, hijau saat diisolasi).
- Real MySQL: payroll-calculation.mysql.test.ts + test baru upah harian
  (1 hadir × tarif 200 → payslip 200, snapshot wage, tanpa potongan alpha;
  0 hadir → tanpa payslip) — hijau.

## Tugas — importer riwayat absensi & saldo cuti awal (GAP-44, sisa separuh)

Dua importer CSV baru meniru kontrak importer gaji (#60) persis: validasi
seluruh berkas di memori, error per baris dengan nomor barisnya, tulis hanya
bila seluruh berkas bersih, `?dryRun=true` untuk melihat semua masalah sekali
jalan.

- `POST /attendance/import` (attendance:create, audit
  IMPORT_ATTENDANCE_HISTORY): kolom employeeNumber, date, status
  PRESENT/ABSENT/LATE/EXCUSED, checkIn/checkOut HH:MM opsional. Hanya tanggal
  lampau — hari ini lewat alur check-in. Bentrok dengan baris tersimpan
  (unik karyawan+tanggal) jadi error per baris.
- `POST /leave/balances/import` (leave:create, audit IMPORT_LEAVE_BALANCE):
  employeeNumber, leaveTypeCode, year, totalDays, usedDays/carryOverDays
  opsional; remainingDays diturunkan dan tidak boleh negatif. Saldo yang sudah
  ada TIDAK ditimpa (pemakaian yang sudah berjalan bisa hilang diam-diam) —
  koreksi lewat POST /leave/balances yang diaudit.

Dengan ini GAP-44 tertutup penuh: karyawan, gaji, riwayat absensi, saldo cuti.

### Status verifikasi

- `npx tsc --noEmit` bersih; 11 unit test importer hijau; suite
  attendance+leave+route-security 149 test hijau.

## Tugas — enam gap keputusan-produk dibangun sekaligus (35, 36, 39, 48, 50, 51)

Keputusannya sendiri (bangun, bukan lewati) diambil pemilik produk hari ini;
masing-masing v1 minimal dengan pagar yang benar, satu commit per gap:
custom field (6bd6260), helpdesk (5cc2cbc), engagement (1289b27), timesheet
(1a7a7db), karier publik (34dda66), pencairan via API + SANDBOX (398e4c9).
Pola yang dipakai konsisten dengan repo: model ber-companyId masuk allowlist
tenant (anak lewat PARENT_SCOPES), izin baru hanya bila perlu
(helpdesk:read/update, timesheet:read/approve) — sisanya memakai izin yang
ada; route publik satu-satunya (careers) hidup per-tenant lewat setting dan
berjalan dalam system context dengan filter companyId eksplisit.

### Status verifikasi

- `npx tsc --noEmit` bersih setelah tiap gap.
- Unit test per modul hijau; money-path-roles diperbarui untuk route
  disburse-api (FINANCE, bukan approver); katalog settings hijau.
- Migrasi (custom_fields, hr_helpdesk, engagement_feed_kudos,
  project_timesheets) terdeploy ke DB integrasi lokal.

## Tugas — bahan e-Bupot: 1721-VIII bulanan + 1721-VII final (GAP-33 tuntas)

User menyediakan Lampiran I PER-2/PJ/2024 resmi. Implementasi 1721-A1 yang
ada dicek baris-per-baris terhadap petunjuk pengisiannya (hal. 29-32) — cocok
semua; catatan verifikasi ditambahkan di header `form-1721-a1.ts`. Dua builder
baru di `shared/payroll/bukti-potong.ts` (+ service & route): 1721-VIII
bulanan per periode (JSON/CSV) dan 1721-VII final pesangon dari
`SeverancePayment` beku. Rincian dan batasnya: docs/bukti-potong-ebupot.md.

### Status verifikasi

- 35 test hijau (builder + service + A1 lama); `npx tsc --noEmit` bersih.

## Tugas — audit /code-review high atas seluruh branch, 10 temuan diperbaiki

Review multi-angle (6 angle selesai; cross-file tracer mati kena session
limit — cakupannya tidak tuntas, dicatat). 10 temuan terverifikasi, semua
diperbaiki di commit yang sama:

1. Race register koreksi (duplikat PENDING dibayar dua kali) → transaksi +
   kunci baris payslip FOR UPDATE.
2. Void run menelantarkan klaim APPLIED → void kini mengembalikan klaim
   pesangon utuh dan koreksi kurang-bayar; run koreksi yang memotong
   kelebihan bayar MENOLAK void (sisa parsial tak terekonstruksi; jalannya
   koreksi lawan).
3. Netto run koreksi bisa negatif di tepi bracket TER → pagar tolak bernama.
4. bankReference fallback disburse-api sama untuk semua baris (tabrak unik,
   rollback setelah uang pindah) → `fallbackBankReference` per referenceNo.
5. THR run melewati pekerja harian diam-diam → tercatat di notes run.
6. Upah harian hanya menghitung tanggal kerja kalender → kini semua hari
   HADIR dibayar (populasi ini yang kerja akhir pekan).
7. Amount sub-sen membulat ke 0.00 dan macet selamanya → ditolak DTO+service.
8. Reopen tiket helpdesk menyisakan resolvedAt basi → distel null.
9. Kalkulasi koreksi memuat seluruh tabel gaji → difilter employeeIds.
10. Antrian helpdesk tanpa batas + seret semua komentar → paginasi, default
    tanpa CLOSED, _count komentar.

Plus: `formatBuktiPotongNumber` A1 kini mendelegasi ke formatter bersama.
Cleanup yang SENGAJA ditunda (tercatat, bukan lupa): ekstraksi scaffold
importer CSV (3 salinan) dan siklus registry PENDING (3 salinan) — refactor
lintas-modul yang pantas PR-nya sendiri; `timesheet.list` tanpa batas.

### Status verifikasi

- Sweep serial penuh + MySQL nyata: 2.096 test hijau, 0 gagal; tsc bersih.
- Drift schema↔migrasi: nol (prisma migrate diff kosong).

## Tugas — refactor yang ditunda dari audit: scaffold importer, registry PENDING, batas timesheet

Tiga cleanup yang sengaja ditunda pada audit /code-review (branch
feat/payroll-correction-run), kini PR-nya sendiri:

- `shared/import/csv-import.ts`: scaffold bersama ketiga importer GAP-44
  (parse+guard berkas, lookup karyawan batch, dateOnly, writableRows);
  aturan per domain tetap di importer masing-masing.
- `shared/payroll/pending-registry.ts`: mesin klaim bersama arrears/koreksi/
  pesangon — cancel bersyarat PENDING dan markApplied terhitung; pesan error
  per entitas dipertahankan persis (dikunci test). `reduceRemaining` tetap
  milik koreksi.
- `timesheet.list` berpaginasi (limit≤200 default 50 + cursor), pola yang
  sama dengan antrian helpdesk; `timesheet.listMine` dibiarkan — data milik
  sendiri berfilter tanggal.

### Status verifikasi

- tsc bersih; 89 test modul terdampak + 734 unit payroll + 130 integrasi
  MySQL nyata (15 suite, --runInBand) semua hijau, 0 gagal.

## Tugas — review cross-file (angle yang kemaren mati), 11 temuan, 11 diperbaiki

Melanjutkan audit /code-review atas branch: angle cross-file tracer yang
kemaren mati kena session limit diulang sebagai tiga tracer paralel (alur
uang, tenant/permission, kontrak data). Semua temuan diverifikasi dua sisi
sebelum diperbaiki:

1. KRITIS — pekerja harian tak pernah dipotong PPh21/BPJS di run REGULAR:
   engine hanya menulis potongan ke baris alokasi berkode PPH21/BPJS-*, dan
   gaji DAILY dilarang beralokasi. Kini run meminjamkan komponen statutori
   company sebagai alokasi sintetis bernilai 0 yang angkanya ditimpa engine.
2. Void run REGULAR menelantarkan klaim rapel/EWA/pencairan cuti (kelas bug
   yang 9a490e5 tutup hanya untuk pesangon+koreksi) → void kini memulihkan
   kelimanya; EWA kembali PAID agar run pengganti memotong advance lagi.
3. Bukti potong 1721-VII bisa terbit untuk pesangon yang run-nya masih
   COMPLETED (bisa di-void) → kini menuntut run APPROVED/DISBURSED, gerbang
   yang sama dengan 1721-VIII.
4. Pencairan cuti lolos dari pagar DAILY (tarif sehari ÷ 21 ≈ kurang bayar
   21×) → ditolak eksplisit seperti arrears.
5. Iuran pensiun run CORRECTION memakai tarif sehari sebagai upah bulanan
   untuk DAILY → di-nol-kan, konsisten dengan monthlyGross-nya.
6. Invarian "DAILY tanpa komponen bulanan" bocor via PATCH salary dan jalur
   re-aktivasi (parse tanpa payBasis) → ditolak di keduanya.
7. Importer saldo cuti (dan POST /leave/balances, /balances/accrue) diguard
   leave:create yang dipegang EMPLOYEE → pindah ke leave:update; grant baru
   untuk COMPANY_ADMIN + HR_MANAGER (SEED PERLU DIJALANKAN ULANG).
8. Approver timesheet bisa menyetujui jamnya sendiri → ditolak (empat mata,
   prinsip maker-checker payroll).
9. assigneeUserId helpdesk tak divalidasi → wajib user hidup ber-akses
   company.
10. Paginasi kursor timesheet/helpdesk tanpa tiebreaker unik → + id asc.
11. Validasi params yang bolong: careers (schema mati dipasang), bukti potong
    1721-VII, custom-field values.

docs/api-reference.md diregenerasi dari router hidup (477 path, 643 operasi,
dari 428) — generator kini di-commit: scripts/generate-api-reference.mjs.

SENGAJA tidak diubah (keputusan tercatat): respons 409 careers apply bisa
dipakai memverifikasi "email ini sudah melamar" (dibatasi 10/jam/IP — terima
risiko atau jadikan 201 generik, keputusan produk); COMPANY_ADMIN tanpa
helpdesk:*/timesheet:* (pemisahan peran, tinjau saat RBAC berikutnya);
api-contract.test hanya memindai *.controller.ts (careers merakit respons di
routes — patuh, tapi tak terjaga test); EWA/loan untuk DAILY kurang-izin ke
arah aman (dibiarkan).

### Status verifikasi

- tsc bersih; 951 unit + 132 integrasi MySQL nyata (15 suite, termasuk test
  baru: potongan statutori pekerja harian, void memulihkan klaim EWA,
  1721-VII menolak run COMPLETED, assignee helpdesk asing ditolak) + 34 test
  guard/kontrak route — semua hijau, 0 gagal.

## Tugas — modul asset didalamkan sampai layak ditanya pembeli

Dari v1 tipis (7 endpoint, satu layar list) menjadi modul utuh:

- Edit/hapus aset akhirnya ter-expose (repository-nya selalu punya, route-nya
  tidak pernah ada); status AVAILABLE/MAINTENANCE/RETIRED bisa diatur — jalan
  keluar dari MAINTENANCE yang tadinya buntu — dan DITOLAK selama aset
  dipegang; kode aset terkunci (identitas stiker fisik).
- Kategori aset punya CRUD; metode depresiasi + umur ekonomis per kategori
  akhirnya hidup (sebelumnya tidak ada jalan membuat kategori, semua aset
  jatuh ke fallback). Hapus kategori ditolak selama dipakai.
- Transfer antar karyawan atomik: tutup+buka pegangan dalam satu transaksi,
  conditional+counted — tidak ada jendela "tak dipegang siapa pun" dan tidak
  ada dua pegangan aktif dari race.
- Exit clearance tersambung ke register: resign baru mendapat item
  "Pengembalian aset perusahaan" yang menolak CLEARED selama karyawan masih
  memegang aset; GET /assets/outstanding/:employeeId menyajikan pegangan
  aktif + nilai buku (bahan beban aset hilang). Aset hilang dicatat lewat
  return LOST, bukan clearance kosong.
- Permission pindah dari menumpang employee:* ke resource asset:* sendiri
  (ini juga membereskan guard frontend yang sudah mengecek asset:read);
  grant: COMPANY_ADMIN semua, HR_MANAGER read/create/update, HR_STAFF
  read/update. SEED PERLU DIJALANKAN ULANG. Semua mutasi kini diaudit.
- Model mati AssetPatrolLog (nol kode sejak dibuat) dihapus — migrasi
  20261016141948_drop_asset_patrol_log.
- UI AssetList dirombak: form create/edit dengan pilihan kategori, aksi
  serah/kembali/alih dengan pemilih karyawan, pengelola kategori; status
  RETIRED menggantikan DISPOSED yang tidak pernah ada di backend. (Form lama
  mengirim field category/status yang di-strip diam-diam oleh DTO.)
- Dokumentasi: docs/asset-management.md; api-reference diregenerasi
  (481 path; operasi asset 7 → 15). Batas yang disengaja tercatat di dok:
  stock opname/patrol, QR, berita acara PDF, validasi branchId, posting
  akuntansi.

Rule baru atas permintaan pemilik: .claude/rules/pre-push-verification.md —
tujuh gerbang wajib lulus sebelum push (tsc, test dari output mentah,
integrasi MySQL bila menyentuh uang/schema, migrasi tanpa drift, build
frontend, smoke nyata, baca ulang diff).

### Status verifikasi

- tsc backend+frontend bersih; build frontend lulus; 2.264 unit + 132
  integrasi MySQL (15 suite) + 31 test asset/onboarding (termasuk
  asset-depth.test.ts baru) hijau, 0 gagal; prisma migrate diff nol.
- Smoke end-to-end terhadap server lokal: kategori → aset (depresiasi ikut
  metode kategori) → assign → edit-saat-dipegang (nama ok, status/hapus 409)
  → transfer → outstanding ber-nilai-buku → return → hapus. Semua sesuai.

## Tugas — dua layar demo payroll: jenis run + bukti potong

Dua lubang demo terbesar hasil audit kelayakan jual, keduanya frontend-only
(API-nya sudah ada dan teruji):

- PayrollRunCreate kini punya pemilih JENIS run (REGULAR/THR/KOREKSI/
  PESANGON) dengan penjelasan per jenis — run THR/koreksi/pesangon yang jadi
  jualan utama akhirnya bisa dipicu dari layar, bukan cuma curl.
- Halaman baru /payroll/bukti-potong (kartu keempat di dashboard payroll):
  1721-VIII per periode (tabel karyawan/NPWP/masa/bruto/DPP/tarif/PPh +
  total + unduh CSV rekonsiliasi) dan daftar pesangon dengan detail
  1721-VII per baris — gerbang backend (hanya APPLIED + run approved)
  dibiarkan bicara lewat pesan errornya sendiri.

### Status verifikasi

- tsc + build frontend bersih; 45 test frontend hijau; backend tak tersentuh.
- Smoke browser nyata (Playwright, login admin): pemilih jenis run tampil
  dengan hint; halaman bukti potong menampilkan tabel VIII berisi data
  seeded PT Teknologi Maju (8 karyawan, masa 06-2026) dan bagian VII dengan
  empty state yang benar.
## Tugas — CI merah rata sejak 12 Okt: ratchet lint terlampaui

Semua run CI gagal di job backend: `eslint --max-warnings 823` sementara
branch tumbuh ke 840 warning (0 error). Dibayar sebagian, diratchet sisanya:
9 warning dihapus (7 non-null assertion seed role → helper `requireRole`
yang gagal bersuara, 2 di QueueManager → create-then-return), ratchet naik
823 → 831 (= jumlah eksak di ujung tumpukan branch). Marker test
money-path-roles diselaraskan (menerima `requireRole`/`roleMap.get`;
FINANCE sengaja tetap opsional). Fix di-commit di dasar tumpukan lalu
di-merge naik supaya kelima PR hijau.

## Tugas — blocker produksi sisi-repo dilunasi (server menyusul)

Tiga blocker audit yang bisa selesai tanpa menyentuh server:

1. Jalur HTTPS yang rusak diperbaiki: image nginx kini meng-copy nginx.conf
   repo (yang meng-include sites-enabled — tanpa ini mount override TLS tidak
   pernah terbaca), vhost TLS ditulis ulang ke topologi prod NYATA (backend
   tunggal + container frontend, resolver Docker + variabel, bukan
   api/api-replica + berkas statis peninggalan compose dev), dan CI kini
   memvalidasi KEDUA mode dengan susunan yang sama seperti produksi.
   Menyalakan HTTPS tinggal: pasang cert + set HTTPS_ENABLED=true (server).
2. Data tidak lagi hilang tiap deploy: volume upload_data (backend+worker)
   dan redis_data di compose prod; scripts/backup-mysql.sh (dump
   single-transaction + verifikasi arsip + retensi) + docs/backup.md berisi
   cron satu baris dan prosedur drill restore yang WAJIB dicatat. Pemasangan
   cron = server.
3. Password awal kini dipaksa ganti DI SERVER: akun ber-mustChangePassword
   hanya boleh menyentuh auth/change-password|logout|me|refresh|csrf, sisanya
   403 PASSWORD_CHANGE_REQUIRED; seed admin kini mustChangePassword:true;
   frontend mengantar ke form ganti kata sandi. Smoke nyata: login → 403 →
   ganti password → pulih.

Masih server-side (belum): pasang cron backup + rclone keluar host, pasang
TLS cert + HTTPS_ENABLED, uptime monitor + error tracking, ganti kredensial
default MySQL/RabbitMQ.

### Status verifikasi

- tsc backend+frontend bersih; build frontend lulus; 2.271 unit hijau
  (termasuk 7 test baru gate password); lint 831 = ratchet, 0 error.
- nginx -t lulus untuk KEDUA mode persis susunan produksi; compose prod
  tervalidasi; bash -n script backup.
- Smoke hidup di server dev: 403 PASSWORD_CHANGE_REQUIRED pada rute biasa,
  allowlist jalan, ganti password membuka akses, password demo dipulihkan.

## Tugas — rekap kebutuhan tim mobile dijawab, lima keputusan ditutup

Tim mobile mengirim rekap 18 Okt 2026 berisi BE-01..BE-09 plus kontrak yang
masih menggantung. Jawabannya dibaca dari kode, bukan dari dokumen:
`docs/backend-response-mobile-2026-10.md`. Delta API 30 Sep – 18 Okt yang belum
pernah mereka terima: `docs/api-change-checklist-mobile-2026-10.md`.

Separuh daftar itu ternyata sudah ada di backend dan hanya tidak terdokumentasi
(alur lampiran izin dua langkah, download dokumen employee, register token +
pengiriman FCM/APNs, `code` yang selalu ada di envelope error, `employeeId`
create cuti yang ditimpa dari sesi).

Keputusan pemilik proyek, 18 Okt 2026:

1. **BE-01 HTTPS** — subdomain + Let's Encrypt di VPS yang sudah ada. Runbook
   (DNS, certbot standalone, env, renewal hook yang me-reload nginx di dalam
   container) ditulis di `docs/https-deployment.md`. Eksekusi = server.
2. **BE-02/BE-05 fixture** — dijalankan di server demo sekarang, tidak menunggu
   staging. Template `backend/.env.mobile-fixture.example`; skrip tetap dry-run
   sampai `MOBILE_FIXTURE_APPLY=staging-synthetic-only`. Menunggu dari pemilik:
   email karyawan uji, titik GPS + radius, satu foto enrollment.
3. **BE-03/BE-04 kontrak tanggal** — `YYYY-MM-DD` dipin lewat
   `shared/validators/calendar-date.ts`; ISO instant diterima sebagai jalur
   kompatibilitas dan dinormalkan ke hari yang dimaksud. `duration` izin =
   hari, pecahan boleh.
4. **BE-08 chat** — DI LUAR scope rilis. Backend tidak punya modul chat sama
   sekali; tidak ada yang dibangun. Mobile tetap menampilkan unavailable.
   Kebutuhan "ngobrol internal" sudah tertutup modul engagement (feed + kudos).
5. **BE-09 kebijakan data** — ditunda ke Product. Dicatat terbuka: Play Data
   Safety dan Apple App Privacy menolak submit tanpa ini, dan aplikasi ini
   mengumpulkan selfie, lokasi, NIK, NPWP, serta data payroll. Ditunda, bukan
   dihapus.

### Status verifikasi

- tsc backend + frontend bersih.
- jest: 18 hijau (calendar-date + permission-request), work-calendar 34 hijau.
- vitest frontend: 45 hijau, 9 file.
- Bukti dari output mentah, bukan ringkasan proxy.
## Tugas — THR hanya untuk yang berhak (P-C3), dan dua hal yang ditunda

Run THR membayar setiap baris gaji yang ia muat. Tidak ada satu pun
pemeriksaan hubungan kerja di loop-nya: bukan `status`, bukan
`employmentStatus`, bukan resignation yang sudah disetujui. Karyawan yang
keluar bertahun-tahun lalu tetap menerima THR — justru PENUH, karena masa
kerjanya panjang dan masa kerja adalah satu-satunya hal yang dilihat.
Diperbaiki lewat gerbang `thrEmploymentEligibility` (Permenaker 6/2016 Pasal
2-3 dan 7) plus kolom opsional `payroll_runs.thr_reference_date`, karena hari
raya hampir tidak pernah jatuh di akhir periode payroll. Rinciannya di laporan
tugas; yang dicatat di sini adalah dua hal yang SENGAJA tidak diperbaiki,
supaya keduanya tidak lewat diam-diam.

### Ditunda 1 — pemilihan baris gaji tetap memakai akhir periode

`calculateThrPayroll` memilih baris gaji lewat `asOfSalariesOrConflict(…,
run.period.endDate)`, bukan `thrReferenceDate`. Tidak diubah karena itu
pertanyaan tentang **nominal** (baris gaji mana yang berlaku menentukan "upah
sebulan", yaitu setiap angka THR), sedangkan perbaikan ini tentang **siapa**
yang dibayar. Mencampur keduanya dalam satu perubahan berarti tidak ada lagi
cara memisahkan "orang yang tadinya salah dibayar" dari "angka yang bergeser".

Konsekuensinya — perilaku ini sudah ada sebelumnya, tapi kini BISA TERCAPAI
karena hari raya boleh berada di luar periode:

- Hari raya setelah `period.endDate` + kenaikan gaji yang berlaku di antara
  keduanya → THR memakai upah lama.
- Lebih tajam, dan ini **jalur tidak-dibayar yang senyap**: karyawan yang
  satu-satunya baris gajinya baru berlaku setelah `period.endDate` tidak
  terpilih sama sekali, jadi tidak dapat THR meski berhak pada hari raya.
  Tidak ada error, tidak ada baris di payslip — hanya absen dari daftar.

Gerbang tahun yang ditambahkan (hari raya wajib setahun-UTC dengan
`period.endDate`) membatasi jarak maksimalnya ke dalam satu tahun kalender,
tapi tidak menghilangkan jalurnya. Mitigasi operasional sekarang: buat run THR
pada periode yang mencakup hari rayanya.

### Ditunda 2 — rehire dengan resignation lama yang masih menempel

`findAllEmployeeSalaries` mengambil `resignations` APPROVED terakhir
(`orderBy lastWorkingDate desc take 1`) tanpa melihat apakah orangnya sudah
masuk lagi. Karyawan yang pernah resign 2024 lalu direkrut ulang 2026 —
`status` ACTIVE, `employmentStatus` ACTIVE — tetap membawa baris resignation
2024 itu. Gerbang baru membacanya sebagai hubungan kerja yang sudah berakhir
jauh di luar tenggang 30 hari, jadi orangnya **di-skip** dengan alasan
`pkwtt-beyond-grace`, dan satu-satunya jejaknya adalah `logger.info`.

Hukumnya tidak ambigu di sini (orang itu memang berhak); yang ambigu adalah
datanya. Memperbaikinya berarti memutuskan apa yang membatalkan sebuah
resignation lama — `employmentStatus` yang kembali ACTIVE, `joinDate` yang
lebih baru dari `lastWorkingDate`, atau kolom rehire yang belum ada — dan itu
keputusan tentang model data onboarding, bukan tentang THR. Sesuai aturan
"kalau ragu di kasus pinggir, pilih yang konservatif", dipilih **tidak
membayar**: tidak membayar bisa diperbaiki dengan membereskan datanya, uang
yang sudah keluar tidak bisa ditarik. Tapi arah salahnya perlu diketahui — ini
false-negative yang menimpa karyawan AKTIF, bukan yang sudah keluar, dan
korbannya tidak akan tahu selain dari "THR saya tidak keluar".

### Status verifikasi

`payroll-calculation.mysql` 30 test lulus (termasuk 11 kasus eligibilitas,
gerbang tahun, dan normalisasi hari kalender), `thr.test` + `run-type-guards` +
`payroll.maker-checker` 34 lulus, jest penuh non-DB 2131 lulus, `tsc --noEmit`
bersih, dan `prisma migrate diff --from-migrations` melaporkan "No difference
detected". Kedua hal yang ditunda di atas TIDAK punya test — memang itu
artinya ditunda; keduanya hidup di dokumen ini sampai ada yang mengerjakannya.
## Ditunda — `WORK_DAYS = 0` sesudah potongan alpa diprorata (P-C1)

Perbaikan P-C1 memangkas hari kerja tiap karyawan ke jendela masa kerjanya
(`clipWorkingDatesToEmployment` di `shared/payroll/attendance-calendar.ts`)
sebelum `countPayrollAttendance` menghitung, supaya hari sebelum seseorang
bergabung dan sesudah hari kerja terakhirnya tidak terhitung alpa di atas
earnings yang sudah diprorata. Itu memperbaiki potongan dobelnya. Tapi ia juga
mengubah `workDays` — yang masuk ke formula payroll sebagai input `WORK_DAYS` —
dan satu bentuk input jadi bisa menjatuhkan run yang sebelumnya bersih.

**Yang berubah.** Sebelum perbaikan, `workDays` selalu seluruh hari kerja
terjadwal di periode itu (22 untuk Oktober 2026), berapa pun jendela masa kerja
karyawannya. Sesudahnya, `workDays` adalah hari kerja terjadwal **di dalam**
jendela — dan bisa **0**.

**Kondisi pemicunya**, ketiganya harus bertemu:

1. Jendela masa kerja seorang karyawan di periode itu tidak memuat satu pun
   hari kerja terjadwal. Contoh konkret: bergabung Sabtu 31 Oktober 2026 pada
   periode 1–31 Oktober dengan kalender Senin–Jumat — jendelanya hanya
   tanggal 31, dan itu bukan hari kerja.
2. Tenant memublikasikan formula yang membagi dengan `WORK_DAYS` (pola
   `BASE_SALARY * PRESENT_DAYS / WORK_DAYS`).
3. `absence_deduction_daily_basic_percent = 0`, sehingga pre-fix tenant itu
   **tidak** kena potongan alpa dan run-nya selesai bersih.

Maka pre-fix `WORK_DAYS = 22` dan pembagiannya tidak pernah kena; post-fix
`WORK_DAYS = 0` dan `shared/payroll/formula.ts:111` melempar
`BadRequestError('Formula: division by zero')` di dalam transaksi run, sehingga
run SELURUH perusahaan rollback. Jadi untuk bentuk input ini ini **bukan** jalur
yang sudah ada sebelumnya — framing awal di laporan tugasnya ("jalur itu sudah
ada, hanya ada satu rute baru ke sana") tidak akurat dan sudah dikoreksi. Yang
memang sudah ada sebelumnya adalah `workDays = 0` lewat **konfigurasi kalender**
(kalender semua-libur, atau periode yang seluruhnya hari libur) — bentuk input
yang berbeda, dan sudah ada test-nya.

Perlu dicatat juga arah sebaliknya: pada tenant dengan
`absence_deduction_daily_basic_percent > 0`, karyawan yang sama pre-fix justru
lebih buruk — 22 hari alpa, potongan satu bulan penuh melawan earnings ~1/31
bulan, `netPay < 0`, dan run perusahaan ikut rollback. Perbaikan ini menukar
kegagalan di satu konfigurasi dengan kegagalan di konfigurasi lain yang lebih
sempit, bukan menambah kegagalan bersih.

**Kenapa ditunda.** Jawabannya keputusan produk soal uang, bukan keputusan
teknis, dan ketiga pilihannya membayar orang dengan jumlah berbeda:

- *clamp* — perlakukan `WORK_DAYS = 0` sebagai nol hari kerja sehingga formula
  rasio menghasilkan 0; karyawannya dibayar nol untuk periode itu;
- *divisor unclipped* — bagi dengan hari kerja seluruh periode (22) dan biarkan
  `isProrated` yang menyusutkan, sehingga pembilangnya tetap jujur;
- *penolakan bernama* — run gagal dengan pesan yang menyebut karyawannya, bukan
  "division by zero", supaya HR tahu baris mana yang harus dibetulkan.

Ditunda juga sebagai pekerjaan terpisah supaya perbaikan P-C1 tetap satu
perubahan yang bisa dibaca; tidak ada yang disembunyikan di dalam commit-nya.

**Satu hal lain yang sengaja dibiarkan**, di commit yang sama: lembur yang
disetujui dengan tanggal **di luar** jendela masa kerja tetap dibayar, dan tetap
di band hari kerja (`modules/payroll/payroll-attendance.ts` mengklasifikasi
lembur terhadap jadwal, bukan terhadap jendela). Secara bentuk ini cermin dari
potongan dobel yang baru saja diperbaiki — hari di luar jendela yang semestinya
juga tidak membayar — tapi membuangnya diam-diam berarti mencabut uang yang
sudah lewat persetujuan, jadi ia menunggu keputusan kebijakan yang sama. Kalau
klasifikasinya dipindah ke set terpotong tanpa keputusan itu, efeknya bukan
"tidak dibayar" melainkan **dibayar lebih**: tanggal di luar jendela akan jatuh
ke band hari libur 2x/3x/4x.

### Status verifikasi

Perilaku `WORK_DAYS = 0` tidak diubah, jadi tidak ada test baru untuknya —
pelemparan `division by zero`-nya sudah terikat oleh `shared/payroll/formula.test.ts`.
Yang terikat test baru adalah pemangkasannya sendiri:
`shared/payroll/attendance-calendar.test.ts` (lima kasus murni, termasuk batas
inklusif dan identitas saat jendelanya tidak diketahui) dan
`modules/payroll/payroll-attendance.mysql.test.ts` (joiner tanggal 20 dan leaver
dengan hari kerja terakhir tanggal 10 terhadap MySQL sungguhan: angka review =
angka run, dan run-nya commit dengan `netPay` positif alih-alih rollback).
## Tugas — scope default yang membocorkan gaji rekan (S-H1)

Role tanpa baris `RoleDataScope` resolve ke filter kosong, dan filter kosong
dibaca setiap pemanggil sebagai "seluruh perusahaan". Tidak ada seed atau
migrasi yang pernah menulis baris itu, jadi setiap karyawan memegang predikat
company-wide; bersama `payroll:read` yang ikut di-seed untuk EMPLOYEE, siapa
pun bisa membuka daftar gaji, slip, dan rekap PPh21 rekannya. Sekarang
"tidak dikonfigurasi" berarti "data sendiri saja", dihitung dari seluruh
himpunan role peminta (role company-wide tetap company-wide, MANAGER menyusut
ke tim yang ia kepalai), `payroll:read` dicabut dari EMPLOYEE, dan jalur data
milik sendiri dibuka tanpa permission itu. Daftar absensi dan cuti ikut
diberi predikat `employeeAccessWhere` — sebelumnya keduanya hanya disempitkan
oleh rewrite query di middleware company-scope, yang hanya bisa membawa satu
id karyawan.

### Yang sengaja ditunda

- **Dua test `ewa-access.mysql` yang lulusnya bergantung tanggal** —
  "creates a valid scoped reservation" dan "serializes overlapping requests".
  Keduanya gagal sepanjang 1 November 2026 dengan `BadRequestError: Pendapatan
  EWA belum tersedia pada periode ini`, **juga di `3d368f4`** (dibuktikan
  dengan men-stash seluruh perubahan lalu menjalankan suite yang sama), lalu
  lulus sendiri pada 2 November tanpa ada kode yang berubah. Jadi bukan
  regresi, melainkan fixture yang menaruh absensi pada tanggal berjalan
  sementara jendela periodenya statis: pada tanggal tertentu tidak ada
  pendapatan yang bisa dihitung. **Perlu dibereskan terpisah** (buat
  tanggalnya relatif terhadap periode fixture) — selama dibiarkan, job CI
  "Real-database integration suites (blocking)" merah pada hari-hari itu.
- **`resolveManagedEmployeeIds` tidak di-memoize.** Ia sekarang berjalan
  sekali per resolusi scope, dan sebuah request bisa me-resolve scope lebih
  dari sekali (middleware, lalu predikat di service). Untuk MANAGER itu empat
  query pendek per resolusi. Belum ada cache per-request karena belum ada
  bukti ia terasa; kalau nanti terasa, tempatnya `RequestContext` (bukan
  cache proses — keanggotaan tim berubah saat org unit berubah).
- **Empat pembacaan sejenis yang masih mengabaikan scope karyawan**, semuanya
  di luar lingkup tugas ini dan sengaja ditangguhkan. Daftar absensi, daftar
  koreksi absensi, daftar lembur, daftar cuti, dan saldo cuti sudah membawa
  predikat `employeeAccessWhere`; yang belum:
  - `leave.service.ts:findLeaveRequestById` — detail pengajuan cuti hanya
    memeriksa tenant (`instance.companyId !== currentCompanyId`), tanpa
    predikat karyawan, jadi pemegang `leave:read` bisa membuka pengajuan siapa
    pun di perusahaannya lewat id.
  - `employee-loan.service.ts`, `travel-expense.service.ts`, dan seluruh
    `modules/permission-request/` tidak memanggil `employeeAccessWhere` sama
    sekali — daftar pinjaman, klaim perjalanan, dan izin masih seluas tenant
    untuk siapa pun yang punya permission read-nya.
  Tenant middleware tetap menjaga batas antar-perusahaan di semuanya; yang
  belum ada adalah batas antar-karyawan DI DALAM satu perusahaan.

- **Dua strategi fixture hidup berdampingan di suite payroll MySQL.** Suite
  yang subjeknya memang data scope (`employee-salary-read`,
  `payroll-run-access`, `employee-salary`) menuliskan baris `RoleDataScope`
  company-wide eksplisit untuk role sintetisnya, sementara suite yang
  subjeknya mesin payroll (`payroll-calculation`, `payroll-attendance`,
  `payroll-formula`) cukup memberi aktornya role `HR_MANAGER`. Keduanya benar
  untuk maksud masing-masing, tapi pembaca baru akan bertanya kenapa beda;
  menyatukannya butuh helper fixture bersama yang belum ada.

### Status verifikasi

`npx tsc --noEmit` dan `npm run check` bersih. Suite unit + lintas-modul yang
tersentuh hijau, dan setiap suite MySQL dijalankan satu per satu dengan
`--runInBand` (lihat `docs/integration-tests.md`). Selain itu ada smoke nyata
terhadap server berjalan di atas database sekali pakai yang di-seed ulang
(permission seed berubah, jadi reseed wajib): karyawan 403 di
`/payroll/employee-salaries` dan di setiap angka milik rekan, 200 di seluruh
angka miliknya sendiri; manager melihat tim-nya; HR tetap company-wide.

## Tugas — tumpukan 6 PR didaratkan ke main yang sudah bergerak

Tumpukan #107–#112 (38 commit: correction/severance run, cleanup importer,
11 temuan cross-file, modul asset, dua layar demo payroll, blocker produksi)
menganggur dua bulan sementara main menerima seluruh gelombang 1. Hasilnya
#107 konflik dengan main, #110/#111 konflik dengan base-nya sendiri, dan CI
#112 merah. Semuanya dibereskan tanpa menulis ulang sejarah: main di-merge ke
dasar tumpukan, lalu di-merge naik berurutan sampai ancestry-nya linear
(main ⊂ #107 ⊂ #108 ⊂ … ⊂ #112).

Konflik yang berarti, dan bagaimana diputuskan:

- `voidPayrollRun` — dua perbaikan bertemu. Dipakai kerangka P-C2 (kunci baris
  company, retry konkurensi, pelepasan EWA/rapel/pencairan cuti/snapshot
  pinjaman lewat service), dan di dalam transaksi yang sama ditanam pelepasan
  khusus run SEVERANCE/CORRECTION milik tumpukan — termasuk penolakan void
  untuk run koreksi yang memotong kelebihan bayar. Pelepasan inline versi
  cross-file dibuang karena sudah tercakup service-nya.
- `03-role-permissions.seed.ts` — helper `requireRole` (yang bersuara saat role
  hilang) dipertahankan, komentar S-H1 tentang EMPLOYEE tanpa `payroll:read`
  ikut masuk.
- `04-admin-user.seed.ts` — `mustChangePassword` sama di kedua sisi; komentarnya
  disesuaikan karena password awal kini bisa dari env atau acak.

Tiga bug nyata yang baru kelihatan setelah penggabungan:

1. **Tujuh test integrasi MySQL merah** — lima konteks test memanggil payroll
   tanpa `roles`, dan sejak S-H1 requester tanpa role jatuh ke EMPLOYEE_SELF
   (fail-closed) sementara membuat/mem-void run dan mendaftarkan rapel/koreksi/
   pesangon menuntut scope company-wide. Tiga di antaranya JUGA merah di
   origin/main murni — S-H1 dan P-C2 lahir di branch terpisah dan tidak pernah
   dijalankan bersama, karena suite MySQL bergerbang dan CI tidak
   menjalankannya. Konteks test dibuat jujur (HR_MANAGER), gerbangnya tidak
   dilonggarkan.
2. **Tiga E2E Playwright mati** sejak jenis cuti di seed diterjemahkan ke
   bahasa Indonesia: spec masih memilih opsi `/Annual Leave/`. Namanya
   dipusatkan ke `ANNUAL_LEAVE_NAME` di helpers.
3. **CI backend merah** karena lint 833 > ratchet 831. Dibayar, bukan
   diratchet: 16 `req.user!.companyId!` berantai di asset.controller diganti
   satu gerbang `actor(req)` yang bersuara → 817 warning.

### Status verifikasi

- tsc backend + frontend bersih (output mentah, bukan ringkasan proxy); build
  frontend lulus; vitest 48 hijau.
- jest penuh di puncak tumpukan: 251 suite / 2.561 test hijau, 0 gagal,
  termasuk 16 suite MySQL nyata (`--runInBand`, DB `hris_payment_integration`).
- eslint per branch: 816/816/816/815/815/817 warning, 0 error — semua di bawah
  ratchet 831.
- `prisma migrate diff` dari folder migrasi ke datamodel: tidak ada beda.
- Smoke E2E nyata terhadap server lokal (backend + vite + MySQL sekali pakai
  yang di-migrate dan di-seed ulang): 7 lulus, 1 ter-skip oleh penjaga
  tanggalnya sendiri (tidak ada Senin tersisa di tahun alokasi berjalan).

Belum dikerjakan dan tetap terbuka: sisi server (cron backup + rclone, cert
TLS + HTTPS_ENABLED, uptime monitor + error tracking, ganti kredensial default
MySQL/RabbitMQ) dan fixture mobile BE-02/BE-05 yang menunggu data dari pemilik.


## Tugas — temuan audit e2e yang ditangguhkan akhirnya dikerjakan

Audit 27 Des menyisakan dua kelompok yang sengaja ditunda: dua celah produk
(T-22, T-32) dan delapan temuan kosmetik. Keduanya dikerjakan 2 Jan 2027 dan
dipecah jadi dua PR **bukan demi kerapian, melainkan karena gerbang
verifikasinya memang beda**: T-22 mengubah skema dan karena itu wajib lewat
suite integrasi MySQL nyata, sementara delapan temuan kosmetik cukup bergerbang
build frontend. Menyandera perbaikan sepele di belakang gerbang terberat tidak
ada untungnya.

Yang menarik dari keduanya: **tidak satu pun ternyata fitur dari nol**.

- **T-22** — `leaveService.createLeaveRequest` sejak awal sudah membayangkan
  pengaju yang bukan karyawannya (ada cek IDOR yang meloloskan role berwenang).
  Yang memblokir satu baris di controller yang menimpa `req.body.employeeId`
  tanpa syarat. Baris itu juga bukan gerbang keamanan yang benar: ia MEMBUNGKAM
  permintaan alih-alih menolaknya, dan tidak berlaku sama sekali bagi akun yang
  tidak tertaut karyawan. Gerbangnya dipindah ke `assertEmployeeInScope`,
  sehingga batas "siapa boleh atas nama siapa" tidak lagi ditulis tangan di satu
  berkas melainkan mewarisi data scope yang sudah berlaku di modul lain.
- **T-32** — pemilih role-nya sudah ada, hanya dibungkus `formMode === 'edit'`.
  Mode create memaksa `[employeeRoleId]`, dan ketika daftar role datang kosong
  (T-31) nilainya ikut kosong lalu form berhenti tanpa pesan. Itulah kenapa
  tombolnya terasa mati total, bukan karena rolenya hilang dari database.
- **T-07** — "tanggal dobel" pada kode cabang ternyata bukan tanggal dobel. Yang
  kedua adalah sisa NAMA cabang yang dipotong keras di karakter ke-12, tepat di
  tengah angka tanggal yang kebetulan ada di namanya.

### Keputusan yang mengikat

- Batas pengajuan atas nama orang lain **dihitung dari data scope**, bukan dari
  daftar role. Konsekuensinya otomatis mengikuti keputusan Gelombang 1: role
  company-wide se-perusahaan, MANAGER hanya tim yang ia kepalai, sisanya hanya
  dirinya. Di luar scope → 404, mengikuti kontrak IDOR modul absensi.
- `LeaveRequest.created_by` **nullable dan tidak di-backfill**. Baris lama tidak
  punya nilainya; menebaknya ke `employeeId` akan mengklaim jejak pengaju yang
  tidak pernah tercatat. UI karenanya tidak memberi label apa pun pada baris lama
  alih-alih menyebutnya "diajukan sendiri".
- **Pencatatan `SUPER_ADMIN_TENANT_ACCESS` tidak dilemahkan.** Banjirnya nyata,
  tapi ia kontrol akses lintas-tenant yang sengaja dipasang. Yang disaring hanya
  tampilannya, lewat parameter `excludeActions` yang diminta EKSPLISIT oleh
  pemanggil — bukan bawaan server, karena bawaan yang menyembunyikan baris
  mengubah arti jawaban bagi setiap konsumen lain, termasuk ekspor CSV.
  Disaring di kueri, bukan setelah halaman terambil, supaya jumlah halaman tetap
  jujur terhadap yang ditampilkan.

### Status verifikasi

- tsc backend + frontend bersih (output mentah, bukan ringkasan proxy); build
  frontend lulus; eslint backend 817 warning / 0 error (ratchet 831); lint
  frontend `--max-warnings 0` bersih.
- **16 suite MySQL nyata, 156 test hijau** (`--runInBand`), termasuk empat test
  baru di `leave-journey.mysql`: HR atas nama karyawan, MANAGER untuk anggota
  timnya, MANAGER untuk karyawan di luar timnya yang saldonya cukup (404 — yang
  menolak scope, bukan saldo), dan karyawan hanya untuk dirinya sendiri.
- jest modul tersentuh + suite lintas-modul (`route-guard-coverage`,
  `route-security`, `api-contract`, `mobile-routes.contract`, seed) hijau.
- vitest 13 berkas / 62 test hijau, termasuk 10 test baru.
- `prisma migrate diff`: tidak ada beda.

### Yang sengaja ditunda

- **Direktori lampiran cuti atas nama orang lain.** Lampiran disimpan ke
  `leaveAttachmentOwnerDirectory(companyId, req.user.employeeId)`, jadi berkas
  pengajuan yang dibuat HR mendarat di folder HR, bukan folder karyawannya.
  Fungsional — URL yang tersimpan tetap terbaca — tapi pengelompokannya tidak
  konsisten. Memperbaikinya menyentuh konvensi penyimpanan berkas yang dipakai
  travel-expense dan modul lain, jadi bukan pekerjaan satu berkas.
- **T-02 (kata sandi admin produksi)** tetap menunggu tindakan pemilik di server.
- **T-30**: akun karyawan kini bisa dibuat; yang tersisa membuatkannya.
