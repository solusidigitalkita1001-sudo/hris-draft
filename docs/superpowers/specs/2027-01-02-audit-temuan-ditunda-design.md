# Temuan audit yang ditunda — desain

Tanggal: 2 Januari 2027
Sumber temuan: `docs/audit-e2e-20261227.md` (audit e2e produksi 27 Des 2026)

Audit itu menyisakan dua kelompok temuan yang sengaja ditangguhkan: dua **celah
produk** (T-22, T-32) dan delapan temuan **kosmetik/kebersihan** (T-07, T-09,
T-15, T-34, T-35, T-36, T-37, T-51). Dokumen ini mendesain keduanya.

T-02 (kata sandi admin produksi) tidak termasuk di sini — ia tindakan pemilik di
server, bukan perubahan kode. T-30 juga tidak: ia terbuka sendirinya setelah
T-31 mendarat, yang tersisa hanya membuatkan akunnya.

## Pengemasan

Dua PR, keduanya bercabang dari `main`, independen dari PR #122 yang masih
terbuka. Alasannya gerbang verifikasinya memang beda, bukan kerapian:

- **PR-1 — celah produk** (T-22, T-32). Mengubah skema, jadi wajib migrasi
  Prisma + suite integrasi MySQL nyata per `.claude/rules/pre-push-verification.md`.
- **PR-2 — sapuan kosmetik** (delapan temuan). Murni frontend; gerbangnya
  `tsc --noEmit`, `npm run build`, dan vitest.

Menyandera delapan perbaikan frontend yang sepele di belakang suite MySQL tidak
ada untungnya, dan pemisahan ini membuat jelas perubahan mana yang menyentuh
data dan mana yang tidak.

---

# PR-1 — celah produk

## T-22 — HR mengajukan cuti atas nama karyawan

### Keadaan sekarang

Bukan fitur dari nol. `leaveService.createLeaveRequest` **sudah** membayangkan
pengaju yang bukan karyawannya sendiri: ada cek IDOR di `leave.service.ts:83-91`
yang meloloskan role berwenang. Yang memblokir satu baris di controller:

```ts
// leave.controller.ts:50
if (req.user?.employeeId) req.body.employeeId = req.user.employeeId;
```

Penimpaan itu **tanpa syarat**, jadi HR sekalipun hanya bisa mengajukan untuk
dirinya sendiri. Frontend mengikut: `LeaveRequestForm.tsx:12-14` menuliskan
batasan controller itu sebagai alasan mengapa ia hanya melayani diri sendiri.

### Siapa boleh atas nama siapa

Batasnya **dihitung dari data scope yang sudah berlaku**, bukan daftar role
baru. Konsekuensinya mengikuti keputusan Gelombang 1 apa adanya: role
company-wide (HR_MANAGER, HR_STAFF, SUPER_ADMIN, GROUP_ADMIN) boleh se-perusahaan,
MANAGER hanya karyawan di timnya, sisanya hanya dirinya sendiri.

### Perubahan backend

1. **Controller berhenti menimpa tanpa syarat.** `employeeId` dari body dipakai
   apa adanya; bila body tidak menyebutkannya, barulah jatuh ke
   `req.user.employeeId`. Bentuk alur self-service tidak berubah — klien lama
   yang tidak pernah mengirim `employeeId` tetap mengajukan untuk dirinya.

2. **Gerbang pindah dari daftar role ke scope.** Cek di `leave.service.ts:83-91`
   bertumpu pada daftar role hardcoded **dan** hanya menyala bila pengaju
   kebetulan memegang role `EMPLOYEE` — pengaju tanpa role apa pun lolos begitu
   saja. Diganti: bila `data.employeeId` bukan milik pengaju,
   `assertEmployeeInScope(data.employeeId, 'leave')`
   (`shared/security/employee-data-scope.ts:38`) yang memutuskan. Fail-closed,
   dan di luar scope menghasilkan 404 — mengikuti kontrak IDOR yang sudah
   dipakai modul absensi.

3. **Kolom `created_by`** pada `LeaveRequest`: `String? @map("created_by")
   @db.VarChar(36)`, diisi `getCurrentUser()?.id` saat pembuatan. Nullable
   karena baris lama tidak punya nilainya dan menebaknya akan berbohong.
   Dibaca balik di `findAllLeaveRequests`/`findLeaveRequestById` bersama nama
   pembuatnya.

Workflow approval tidak disentuh: `startInstance(requesterId, …)`
(`leave.service.ts:177`) sudah merekam pengaju, dan pengajuan atas nama orang
lain tetap melewati rantai persetujuan yang sama. Tidak ada jalur
auto-approve — HR mengajukan, approver tetap memutuskan.

### Perubahan frontend

- `LeaveRequestForm` dapat **pemilih karyawan opsional**. Yang menentukan
  muncul-tidaknya bukan tebakan role di klien melainkan kenyataan: daftar
  karyawan yang dikembalikan server sudah disaring data scope, jadi pemilih
  hanya muncul bila daftar itu memuat orang selain diri sendiri. EMPLOYEE biasa
  menerima satu baris dan formnya tetap seperti sekarang. Ongkosnya satu request
  tambahan di layar cuti.
- Saldo cuti dimuat ulang saat karyawan terpilih berganti (`getBalances` sudah
  menerima `employeeId`).
- `LeaveList.tsx:149` menolak membuka form bila akun tidak tertaut karyawan.
  Dilonggarkan: akun HR yang tidak tertaut karyawan justru harus bisa
  mengajukan untuk orang lain — yang tidak bisa hanyalah mengajukan untuk diri
  sendiri.
- Badge **"Diajukan oleh ⟨nama⟩"** di daftar dan detail cuti, hanya saat
  pembuatnya bukan karyawan yang bersangkutan.

### Yang sengaja tidak ikut

Lampiran disimpan ke direktori milik **pengaju**
(`leaveAttachmentOwnerDirectory(companyId, req.user.employeeId)`,
`leave.controller.ts:61`). Untuk pengajuan atas nama orang lain, berkasnya
mendarat di folder HR, bukan folder karyawannya. Fungsional — URL yang
tersimpan tetap terbaca — tapi pengelompokannya tidak konsisten.
Memperbaikinya menyentuh konvensi penyimpanan berkas yang dipakai modul lain,
jadi dicatat sebagai temuan tertunda di `docs/PROGRESS.md`, bukan diseret ke
sini.

## T-32 — pemilih role di form Tambah User

### Keadaan sekarang

Pemilihnya **ada** (`AdminUsersPage.tsx:326-358`) tapi dibungkus
`formMode === 'edit'`. Mode create memaksa satu role:

```ts
// AdminUsersPage.tsx:159-175
if (formMode === 'create' && !employeeRoleId) { /* tolak */ }
await userService.assignRoles(createdUser.id, { roleIds: [employeeRoleId], … });
```

`employeeRoleId` sendiri hasil `roles.find((role) => role.code === 'EMPLOYEE')`,
dan sebelum T-31 daftar `roles` selalu kosong — itu sebabnya tombol Buat User
mati total. T-31 sudah mendarat, jadi daftarnya kini terisi.

### Perubahan

Pemilih role yang sama dipakai di kedua mode. Di mode create, **EMPLOYEE
tercentang sebagai titik awal** dan boleh dilepas; minimal satu role wajib
(validasi `!form.roleIds.length` yang sekarang khusus edit berlaku untuk
keduanya). `assignRoles` dipanggil dengan `form.roleIds`, bukan
`[employeeRoleId]`.

Tidak ada permukaan hak akses baru: `PUT /users/:id/roles` dijaga permission
`rbac:update` (`user.routes.ts:28`) — gerbang yang sama persis sudah dipakai
mode edit hari ini.

Bila role `EMPLOYEE` tidak ada di daftar (instalasi yang seednya dipangkas),
form tidak lagi mati: pemilihnya tetap muncul dengan nol centang awal dan
validasi minimal-satu-role yang bersuara. Penolakan senyap
`adm.users.validation.employeeRoleMissing` dihapus.

## Pengujian PR-1

Backend:
- Unit `leave.service` — tiga kasus gerbang scope: pengaju untuk dirinya
  sendiri (lolos), HR company-wide untuk karyawan lain (lolos, `createdBy`
  terisi), dan pengaju bercakupan `EMPLOYEE_SELF` untuk karyawan lain
  (NotFound, bukan 201).
- Integrasi MySQL nyata — MANAGER mengajukan untuk anggota timnya (lolos) dan
  untuk karyawan di luar timnya (404), di atas data scope yang benar-benar
  di-resolve. Di sinilah regresi scope akan muncul, bukan di unit test
  bermock.
- Suite lintas-modul wajib: `route-guard-coverage`, `route-security`,
  `api-contract`, `mobile-routes.contract`, seed tests.

Frontend: vitest untuk `LeaveRequestForm` (pemilih muncul hanya saat daftar
memuat orang lain; saldo ikut berganti) dan `AdminUsersPage` (mode create
mengirim `roleIds` pilihan, menolak saat kosong).

Migrasi: `prisma migrate dev` ter-generate, terdeploy bersih ke DB lokal, dan
`prisma migrate diff` tidak menunjukkan drift.

---

# PR-2 — sapuan kosmetik

Delapan temuan, semuanya frontend. Tidak ada yang mengubah kontrak API.

| ID | Perbaikan |
|---|---|
| T-07 | Kode cabang otomatis `BR-AUDIT-202612-261227-60F4` memuat tanggal dua kali. Sumbernya generator kode org-unit; pola kodenya diluruskan jadi satu komponen tanggal. |
| T-09 | "Radius: - m" saat cabang tanpa geofence. Tampilkan kalimat "Tanpa geofence" alih-alih satuan tanpa angka. |
| T-15 | Karyawan tanpa departemen tampil "-" di daftar tapi "Unknown" di grafik headcount. Disamakan ke satu istilah Indonesia, "Tanpa departemen". |
| T-34 | "Ketentuan RBAC" di `/admin/roles` menyebut istilah kode (`name`, `code`, `priority`, `scope binding`). Ditulis ulang dalam bahasa pemakai. |
| T-35 | Daftar audit secara bawaan menyembunyikan aksi `SUPER_ADMIN_TENANT_ACCESS`, dengan sakelar "tampilkan akses lintas-tenant". **Pencatatan di backend tidak disentuh** — `CompanyScope.ts:222-236` sengaja merekam tiap request lintas-tenant, dan melemahkannya bukan perbaikan kosmetik. Saringan murni di sisi tampilan. |
| T-36 | Bagian "Lainnya" di company-settings menampilkan kunci mentah (`public_career_page_enabled`, `disbursement_provider`). Diberi label manusia; kunci yang belum punya label ditampilkan dari kunci yang dimanusiakan, bukan apa adanya. |
| T-37 | Dua elemen `<main>` bersarang (`DashboardLayout.tsx` + `CompanySettingsPage.tsx`). Yang di halaman diturunkan jadi `<section>`. |
| T-51 | Tombol aksi hanya ikon tanpa nama terbaca di `/admin/users` dan `/organization/departments`. Diberi `aria-label` + tooltip. |

## Pengujian PR-2

`tsc --noEmit` bersih, `npm run build` lulus (rolldown bisa gagal di hal yang
tsc lewatkan), vitest hijau. Untuk T-35 ditambah satu test: daftar audit tanpa
sakelar tidak memuat baris `SUPER_ADMIN_TENANT_ACCESS`, dengan sakelar
memuatnya.

---

## Catatan untuk PROGRESS.md

Yang masih terbuka setelah kedua PR ini mendarat, dan harus tercatat eksplisit:

- **T-02** — kata sandi admin produksi, tindakan pemilik di server.
- **Direktori lampiran cuti atas nama orang lain** (lihat di atas).
- **T-30** — akun karyawan kini bisa dibuat; tinggal dibuatkan.
