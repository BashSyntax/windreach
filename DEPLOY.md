# Windreach • Panduan rilis Supabase + Vercel

Gunakan proyek **staging** terpisah untuk pengujian pertama. Vercel menyajikan situs statis dari `dist/`. Supabase menangani Auth, PostgreSQL, Realtime dan satu Edge Function bernama `realm`. Tidak perlu VPS WebSocket. **Jalankan migrasi 001–012 dan deploy fungsi sebelum membuka situs untuk pemain.**

## 1. Persiapan

1. Siapkan Node.js 24 atau lebih baru, npm, Chrome, akun Supabase dan akun Vercel. Di direktori proyek jalankan perintah berikut.

   ```sh
   npm ci
   npm run build
   npm test
   npm run playtest:online -- --presence
   npm run playtest:online
   npm run playtest:endgame
   ```

   Tes online memakai Chrome, SDK, PostgreSQL tertanam dan simulasi lokal untuk Auth serta gateway Realtime. Tes endgame memakai SQLite sementara. Lanjutkan dengan uji staging sungguhan di bagian 6.
2. Buat proyek baru di [Supabase Dashboard](https://supabase.com/dashboard) dengan paket Free untuk staging. Pilih region dekat pemain. Simpan kata sandi database di pengelola kata sandi. Catat **Project Reference** dari Project Settings dan **Project URL** dari Connect.
3. Salin **publishable key** atau **legacy anon key** dari Settings → API Keys. Hanya kunci publik yang boleh masuk ke Vite. Semua nilai `VITE_*` terlihat di browser. Simpan kata sandi database, secret key, JWT signing key, service_role dan token CLI di luar repo. Lihat [panduan kunci Supabase](https://supabase.com/docs/guides/getting-started/api-keys).

## 2. Database dan izin

Buka SQL Editor → New query di proyek staging. Tempel isi lengkap masing-masing file dan klik **Run** dalam urutan berikut. Migrasi dapat dijalankan ulang secara berurutan pada skema Windreach yang sama. Buat backup sebelum mengubah database berisi data pemain.

1. [001_windreach_core_schema.sql](supabase/migrations/001_windreach_core_schema.sql) membuat tabel, indeks unik nickname, view profil publik dan penyimpanan internal.
2. [002_rls_and_atomic_rpcs.sql](supabase/migrations/002_rls_and_atomic_rpcs.sql) memasang kebijakan akses, fungsi transaksi dan izin channel.
3. [003_realtime_whispers.sql](supabase/migrations/003_realtime_whispers.sql) memasang kebijakan awal untuk channel whisper. Migrasi 005 mencabut akses tulis klien. Hanya pemilik karakter penerima yang dapat membaca channel tersebut.
4. [004_online_presence_and_trade.sql](supabase/migrations/004_online_presence_and_trade.sql) memberi pengguna terautentikasi, termasuk tamu, akses Presence dan Broadcast di `windreach:realm:main`. Hanya backend yang boleh memanggil `rpc_execute_trade`. Fungsi mengunci kedua karakter menurut UUID, memeriksa ulang penawaran, lalu memindahkan emas dan barang serta menulis satu catatan `player_trade` per karakter dalam transaksi yang sama.
5. [005_whisper_receipts.sql](supabase/migrations/005_whisper_receipts.sql) membatasi pengiriman ke fungsi `realm`. Jalankan 005 setelah 003, termasuk saat mengulang migrasi. Klien berlangganan hanya ke `windreach:tell:<id karakter sendiri>`. Isi pesan dihapus saat penerima mengirim tanda terima. Pesan tanpa tanda terima dapat dipulihkan selama 15 detik. Pengiriman berikutnya membersihkan baris berumur lebih dari dua menit.

6. [006_patrol.sql](supabase/migrations/006_patrol.sql) menutup Frontier Patrol yang sudah dibayar dan memperbaiki status karakter lama.
7. [007_party_mail.sql](supabase/migrations/007_party_mail.sql) menyimpan tanda terima per anggota grup. Segera deploy fungsi realm setelah migrasi ini karena kunci utama tabel pesan berubah.

8. [008_checkpoint_equipment.sql](supabase/migrations/008_checkpoint_equipment.sql) memperbaiki konflik perlengkapan saat menyimpan. Jalankan sebelum deploy fungsi realm dan klien baru.
9. [009_astral_mounts.sql](supabase/migrations/009_astral_mounts.sql) mengizinkan ID tunggangan 10–12 dan menambahkan nilai awal Orb serta penghitung jaminan. Jika 001–008 sudah terpasang, jalankan 009 sebelum memperbarui fungsi realm dan klien.
10. [010_quest_claims.sql](supabase/migrations/010_quest_claims.sql) melindungi progres quest yang sudah diklaim dari checkpoint lama.
11. [011_mount_archetypes.sql](supabase/migrations/011_mount_archetypes.sql) menyelaraskan rarity koleksi dan penulisan dari RPC lama tanpa mengubah ID, waktu unlock, atau pilihan mount aktif. Sesudah migrasi, perbarui fungsi `realm` dan klien bersama agar tabel Orb dan skill sama.
12. [012_realtime_presence_sync.sql](supabase/migrations/012_realtime_presence_sync.sql) menetapkan izin SELECT dan INSERT untuk Presence serta Broadcast di `windreach:realm:main` bagi role `authenticated`, termasuk tamu. Hanya pemilik karakter di instance aktif yang dapat memakai channel pemain `windreach:dungeon:<vaultID>:peers` atau `windreach:raid:ignis:peers`. Pesan sinkronisasi pada channel tanpa akhiran `:peers` tetap dikirim oleh server.

Biarkan hanya skema API yang diperlukan terekspos. Jangan masukkan `wind_private` ke Exposed schemas. Cek hasil dengan query ini. Query pertama harus kosong. Query kedua harus menghasilkan lima nilai `false`.

```sql
select n.nspname, c.relname
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','wind_private')
  and c.relkind='r' and not c.relrowsecurity;

select has_table_privilege('authenticated','public.characters','UPDATE'),
       has_table_privilege('authenticated','public.economy_audit_log','INSERT'),
       has_table_privilege('anon','public.character_items','SELECT'),
       has_function_privilege('authenticated','public.rpc_execute_trade(jsonb)','EXECUTE'),
       has_function_privilege('authenticated',
         'public.rpc_record_raid_victory(uuid,uuid,int,jsonb,int,jsonb,int)','EXECUTE');
```

- `rpc_resume`, `rpc_check_nickname`, `rpc_create_character` dan `rpc_import_character` mengelola identitas serta empat slot. Hanya kartu karakter berisi data tampilan yang dapat dibaca publik.
- `rpc_save_character_snapshot` memeriksa pemilik dan versi untuk preferensi Auto. Server menyimpan posisi, skill, quest, perlengkapan dan mata uang yang dihitung oleh simulasi melalui `wind_private.persist`. Browser tidak dapat mengirim saldo atau hasil pertempuran sendiri.
- `rpc_expand_bag_slots`, `rpc_forge_enhance_item` dan `rpc_craft_mount` mengunci data, memeriksa biaya dan mencatat hasil. `rpc_social` mengelola permintaan, pertemanan dan blokir.
- `rpc_record_raid_victory` hanya untuk backend tepercaya. Hadiah dan rekor disimpan dalam satu transaksi dengan kunci unik per raid dan karakter. Lihat **Dungeons → Hall of Heroes** untuk peringkat.
- Tinjau kebijakan lama jika memakai proyek yang sudah memiliki aplikasi lain. Kebijakan permisif tambahan bisa memperluas akses. Lihat [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) dan [database functions](https://supabase.com/docs/guides/database/functions).

## 3. Auth dan Realtime

1. Authentication → Sign In / Providers. Aktifkan **Anonymous Sign-Ins**, **Email** dan pendaftaran akun. Aktifkan konfirmasi email. Sebelum rilis publik, siapkan SMTP, pembatasan laju dan perlindungan penyalahgunaan sesuai [panduan Auth](https://supabase.com/docs/guides/auth/auth-anonymous). Jika mengaktifkan CAPTCHA, integrasikan token CAPTCHA ke form dan uji ulang terlebih dahulu.
2. Authentication → URL Configuration. Atur Site URL ke URL HTTPS Vercel yang digunakan. Tambahkan URL staging dan domain final ke Redirect URLs. Untuk tes lokal, izinkan origin Vite yang tepat. Perbarui setelah domain final diketahui.
3. Realtime → Settings. Pastikan layanan aktif dan **matikan Allow public access**. Channel menggunakan private Presence dan Broadcast. Jangan menambahkan policy global `using (true)` untuk semua pesan. Tidak perlu membuka tabel karakter di publikasi Postgres Changes. Lihat [Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization).
4. Tamu menghubungkan email di Menu → Settings → Guest Account. Buka tautan konfirmasi di perangkat yang sama, kembali ke Settings, tekan **I’ve confirmed my email** jika kartu tamu masih terlihat, lalu pilih **Account · Set password**. Tautan email harus terverifikasi sebelum menetapkan kata sandi. UID tetap sama. Jangan keluar dari akun tamu sebelum proses selesai. Rujuk [konversi pengguna anonim](https://supabase.com/docs/guides/auth/auth-anonymous/convert).

## 4. Deploy simulasi tepercaya

Dari root repo, ganti nilai `PROJECT_REF` dengan reference proyek yang benar. Gunakan Supabase CLI terbaru melalui npx. Gunakan akun dengan akses ke proyek tersebut.

```sh
npx supabase login
npx supabase link --project-ref PROJECT_REF
npx supabase functions deploy realm --remote=PROJECT_REF
```

Deploy dari repo lengkap agar import modul TypeScript bersama tersedia. File [config.toml](supabase/config.toml) mengatur `verify_jwt = false` untuk kompatibilitas gateway. **Handler tetap memverifikasi token** dengan `auth.getClaims(jwt)`, memeriksa role dan kepemilikan karakter sebelum transaksi. Pastikan permintaan POST tanpa Authorization menghasilkan HTTP 401. Jangan menghapus pemeriksaan ini.

Fungsi membaca `SUPABASE_URL`, `SUPABASE_ANON_KEY` dan `SUPABASE_DB_URL` dari lingkungan server Supabase. Verifikasi ketersediaannya di Edge Functions → Secrets tanpa menyalin nilainya ke Vercel. Koneksi database harus memiliki akses ke skema internal serta `realtime.send`. Buka log Edge apabila respons 503. Lihat [deploy functions](https://supabase.com/docs/guides/functions/deploy) dan [koneksi Postgres](https://supabase.com/docs/guides/functions/connect-to-postgres).

## 5. Deploy situs Vercel

Impor repo dari GitHub lewat **Vercel → Add New → Project**. Root Directory adalah folder berisi `package.json`. Pilih Vite, Node.js 24, build `npm run build`, Output Directory `dist`. [vercel.json](vercel.json) mengatur SPA fallback, header keamanan dan cache. Jangan unggah `.realm/`, salinan SQLite atau file rahasia.

Atur variabel berikut pada **Project Settings → Environment Variables**. Gunakan proyek Supabase staging untuk Preview dan proyek produksi untuk Production. Deploy ulang setelah setiap perubahan nilai karena Vite membacanya saat build.

| Variable | Nilai |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL dari Connect |
| `VITE_SUPABASE_ANON_KEY` | Publishable key atau anon key |
| `VITE_BACKEND_MODE` | `supabase` |
| `VITE_REALM_NAME` | `Windreach Global 1` atau nama tampilan lain |

Klik **Deploy**. Sebagai alternatif CLI, jalankan `npx vercel login`, `npx vercel link`, atur variabel di dashboard, lalu `npx vercel` untuk preview dan `npx vercel --prod` setelah semua pemeriksaan lolos. Lihat [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite).

Buka URL Vercel dengan jendela privat. Verifikasi `/loading-manifest.json` dan `/manifest.webmanifest` mengembalikan JSON, font dan ikon berhasil dimuat, serta akun baru melihat **Realm Gate**. Jika browser meminta `/api/characters` atau WebSocket `/realm` ke Vercel, periksa variabel lalu build ulang. Mode LAN membutuhkan server Node lokal. Nama realm adalah label, satu proyek database melayani satu dunia bersama.

## 6. Smoke test sebelum rilis

Gunakan dua akun berbeda. Hubungkan PC melalui Wi-Fi dan ponsel melalui seluler. Jangan memakai karakter yang sama untuk dua pemain.

- [ ] Tamu baru bisa masuk, membuat hero tiap kelas dan menolak nickname duplikat berbeda kapitalisasi. Pastikan karakter kelima ditolak.
- [ ] Bind email, verifikasi, tetapkan password, lalu masuk di perangkat kedua. Cek nama, kelas, CP, posisi dan inventaris. Tab lama yang kehilangan sesi harus kembali ke roster.
- [ ] Di realm kosong, biarkan pemain pertama diam di Sanctuary Haven. Pastikan indikator berubah dari `…` menjadi `1`. Masuk dengan karakter kedua di posisi yang sama. Dalam dua detik setelah sesi kedua terdaftar, kedua layar harus menunjukkan `Online: 2` dan avatar lawan bisa diklik atau diketuk. Periksa Social → Online dan kirim pesan dari ponsel.
- [ ] Di kedua perangkat buka **Menu → Settings → Connection Diagnostics**. Pastikan host sama, channel `windreach:realm:main`, status `SUBSCRIBED`, Self Tracked `Yes` dan nama pemain lain muncul di `overworld`. Uji **Reconnect Realtime** dan putuskan jaringan sebentar. Saat tersambung kembali, periksa jumlah dan avatar tanpa reload. Bila gagal, catat Last error dan waktu kejadian untuk dibandingkan dengan log Realtime. Jangan membagikan token sesi.
- [ ] Tawarkan emas dan satu barang. Setelah kedua pihak mengunci dan satu pihak mengonfirmasi, ubah nilai emas. Pastikan kedua kunci hilang. Kunci dan konfirmasi ulang, lalu periksa kedua inventaris dan dua entri audit dengan kunci transaksi yang sama.
- [ ] Temui Elder Kael, buka Active 1 lalu Passive melalui kartu quest. Kumpulkan tiga tali kekang, ambil Meadow Strider dan lintasi tiga gerbang. Setelah Ironwood dan level 5, temui Stable Master dan lintasi empat cincin. Pastikan tunggangan pinjaman dikembalikan.
- [ ] Periksa hadiah quest. Di Blacksmith lakukan +1. Periksa satu pengurangan material dan satu entri audit. Uji konfirmasi risiko dengan akun staging.
- [ ] Periksa Settings untuk status, jumlah online dan waktu respons. Bergerak, naik mount, kirim chat dan `/w Nama pesan`. Akun ketiga tidak boleh menerima whisper.
- [ ] Coba permintaan teman dan undangan party. Tolak sekali, kemudian terima. Pada Lv 5+, lakukan ready check, pindah host dengan menutup tab pemimpin dan tuntaskan Vault. Periksa satu pemenang loot.
- [ ] Summon Ignis, join dari perangkat lain, bandingkan HP, fase, runestone dan DPS. Revive setelah 5 detik. Pastikan hadiah dan Hall of Heroes tidak berulang saat refresh.
- [ ] Kunci layar, pindah Wi-Fi ke 4G/5G, kembali dan cek koneksi. Jangan mengandalkan pagehide saja. Cek ulang saldo dan posisi setelah 30 detik.
- [ ] Uji layar 1280×720 dan 844×390 serta perangkat fisik. Periksa frame time sekitar 16,7 ms untuk target 60 FPS, pertumbuhan memori, error console, permintaan 4xx/5xx dan ukuran unduhan. Coba Add to Home Screen. Koneksi tetap diperlukan.

## 7. Impor SQLite opsional

Halaman roster dapat menyalin nama dan kelas dari penyimpanan browser **di origin yang sama**. Salinan ini mulai Lv 1. Untuk migrasi progres antardomain, operator memverifikasi pemilik karakter, menghentikan penulisan di realm lokal dan mencadangkan direktori `.realm`. Jalankan `node server/transfer.ts NamaKarakter` pada server LAN tepercaya. Jalankan SQL yang dihasilkan hanya di SQL Editor proyek tujuan dan serahkan kode secara privat kepada pemilik. Jangan menjalankan SQL kiriman pemain.

Pada roster tujuan klik **Import Local Character**, isi nickname dan kode transfer. Kode berlaku 24 jam dan hanya dapat dipakai sekali. Nama yang sudah dipakai dapat diganti tanpa menghabiskan kode. Jangan membagikan output SQL, file SQLite, atau kode di log publik.

## 8. Operasi dan rollback

Checkpoint rutin dikirim setiap 25 detik (sekitar 2,4 POST/menit per pemain), ditambah login, aksi ekonomi, progres penting, perubahan grup dan penyimpanan saat keluar. Posisi, animasi dan chat menggunakan Realtime. Ping mengukur waktu sampai server mengakui `track` saat bergabung. Klien mengirim heartbeat Broadcast setiap dua detik saat permainan aktif, termasuk saat pemain diam. Server memvalidasi rangkaian input dengan batas waktu dan menyimpan perubahan monster per karakter. Vault dan Ignis punya checkpoint per instance. Undangan dan ready check menggunakan koordinasi sosial.

### Perlengkapan kelas dan bonus set setelah migrasi 012

Tidak ada migrasi SQL baru. Kolom JSONB `character_items.stats` menyimpan kelas item di `job`. Saat karakter dimuat, senjata, armor, dan helm Rare ke atas yang belum memiliki kelas mengikuti kelas pemiliknya. Server menyimpan kelas asal sebelum transaksi tukar barang.

Jalankan `npm test`, `npm run build`, dan `node tests/online.mjs --equipment` di root repo. Untuk proyek Supabase yang sudah ditautkan, jalankan `npx supabase functions deploy realm` sebelum `git push origin main`. Fungsi ini mengimpor simulasi pertarungan, validasi perlengkapan, dan katalog Quartermaster. Setelah Vercel selesai, muat ulang kedua klien dan periksa perubahan armor, senjata, dan efek enhancement dari akun kedua. Untuk mode LAN, jalankan ulang server Node.

### Update Realtime dari migrasi 011 ke 012

Pastikan proyek yang ditautkan sesuai dengan URL Supabase di Vercel, **Allow public access** mati, dan perubahan yang akan dirilis ada di `main`. Jika 001–011 sudah terpasang, jalankan dari root repo.

```sh
npm test && \
npm run build && \
npm run playtest:online -- --presence && \
npx supabase db query --remote --file supabase/migrations/012_realtime_presence_sync.sql && \
npx supabase functions deploy realm && \
git add DEPLOY.md README.md src tests supabase/migrations/012_realtime_presence_sync.sql && \
git commit -m "Restore private realm presence, peer visibility and reconnect diagnostics" && \
git push origin main
```

Tunggu deployment Vercel berstatus **Ready**. Muat ulang kedua perangkat agar memakai versi klien yang sama, lalu ulangi pengujian bagian 6. Saat menelusuri kegagalan, periksa `pg_policies` pada `realtime.messages` untuk `windreach_main_read`, `windreach_write`, `windreach_peers_read` dan `windreach_peers_write`.

### Update Quartermaster

Jika migrasi 001–011 sudah terpasang, pembaruan Quartermaster tidak memerlukan SQL baru. Jalankan `npm test`, `npm run build`, `npm run playtest:shop`, dan `npm run playtest:hud`. Deploy ulang `realm` dengan `npx supabase functions deploy realm` pada proyek yang sudah ditautkan, sebelum `git push origin main` memicu rilis Vercel. Fungsi ini mengimpor kode bersama yang memvalidasi dan menyimpan pesanan `buyBatch`. Untuk mode LAN, restart server Node agar handler SQLite yang baru aktif.

### Update mount dari migrasi 010 ke 011

Jika migrasi 001–010 sudah terpasang, periksa proyek Supabase yang ditautkan, cabang `main` dan keluaran `git status`. Jalankan dari root repo. Jalankan `npm run playtest:mounts` untuk menguji tiga ukuran layar dengan Chrome lokal tanpa memakai karakter produksi.

```sh
npm test && \
npm run build && \
npx supabase db query --remote --file supabase/migrations/011_mount_archetypes.sql && \
npx supabase functions deploy realm && \
git add DEPLOY.md README.md package.json src tests supabase/migrations/011_mount_archetypes.sql && \
git commit -m "Build eleven distinct mounts and align Summon rates, riding and saved rarities" && \
git push origin main
```

Setelah Vercel selesai, buka ulang game. Periksa 11 entri Rates / Info dan tombol Ride dari koleksi. Pastikan pemain yang memiliki Skywing atau Aurelion tetap dapat menungganginya setelah memuat ulang halaman.

### Pembaruan quest dan Movie Mode setelah migrasi 012

Tidak ada migrasi SQL baru untuk pembaruan ini. Jalankan `npm test`, `npm run build`, dan `node tests/online.mjs --cinema`. Deploy `npx supabase functions deploy realm` sebelum mendorong cabang `main` ke Vercel. Fungsi ini mengimpor logika pertarungan dan hadiah dari `server/online.ts` dan `src/game.ts`. Muat ulang tab game sesudah kedua deployment selesai.

Periksa hadiah Frost Stalker di Frostveil, lalu muat ulang dan pastikan Icebound sentries aktif jika level mencukupi. Periksa satu checkpoint saat hadiah diberikan, tanpa polling HTTP selama pertarungan biasa. Uji perpindahan tab ketika soket sehat dan ketika soket terputus.

### Upgrade server yang sudah memakai 001 sampai 004

Cadangkan database dan pastikan sesi lama sudah menyimpan progres. Jika baru memakai 001 dan 002, jalankan 003 terlebih dahulu. Jika 004 belum terpasang, jalankan 004 sebelum 005. Dari root repo, periksa `supabase/.temp/project-ref`, akun GitHub BashSyntax dan `git status`. Perintah berikut memakai proyek Supabase yang sudah ditautkan dan cabang main yang terhubung ke Vercel. Jalankan satu per satu dan lanjutkan hanya jika berhasil.

```sh
npx supabase db query --remote --file supabase/migrations/005_whisper_receipts.sql
npx supabase db query --remote --file supabase/migrations/006_patrol.sql
npx supabase db query --remote --file supabase/migrations/007_party_mail.sql
npx supabase db query --remote --file supabase/migrations/008_checkpoint_equipment.sql
npx supabase db query --remote --file supabase/migrations/009_astral_mounts.sql
npx supabase db query --remote --file supabase/migrations/010_quest_claims.sql
npx supabase db query --remote --file supabase/migrations/011_mount_archetypes.sql
npx supabase db query --remote --file supabase/migrations/012_realtime_presence_sync.sql
npx supabase functions deploy realm
git add DEPLOY.md README.md package.json server src tests supabase/migrations
git commit -m "Update mounts, quests, trading and private realm presence"
git push origin main
```

Lewati migrasi yang sudah terpasang. Sebagai alternatif, jalankan berkas SQL berurutan di SQL Editor. Verifikasi hak akses pada bagian 2. Penawaran dikirim lewat aksi pemain dan pemberitahuan Realtime pribadi. Tidak ada polling berkala untuk transaksi.

Tunggu deployment Vercel selesai atau gunakan `npx vercel --prod` untuk deployment manual. Wajib muat ulang tab lama karena format input Edge berubah. Ulangi pemeriksaan bagian 6. Di Chrome Network filter `/functions/v1/realm`, pastikan tidak ada polling saat bergerak dan ada satu checkpoint setelah sekitar 25 detik. Periksa header OPTIONS `Access-Control-Max-Age: 86400`. Pantau CPU Edge, waktu tunggu lock, laju Realtime dan latensi p95 dengan beberapa kelompok di staging sebelum rilis publik.

Jika rilis bermasalah, hentikan akses baru, pulihkan deployment Vercel sebelumnya dan deploy ulang versi fungsi yang cocok dengan skema. Pertahankan backup dan audit. Jangan menjatuhkan tabel atau mengarahkan situs produksi ke SQLite. Untuk bekerja offline di komputer pengembang, salin `.env.example` ke `.env.local`, gunakan `VITE_BACKEND_MODE=local`, lalu jalankan `npm run dev`.

