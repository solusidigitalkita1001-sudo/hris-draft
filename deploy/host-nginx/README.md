# Deployment di belakang nginx host (server nalara)

Server `hris.nalara.digital` **berbagi** dengan tujuh situs lain, dan nginx
HOST yang memegang `:80`/`:443` sekaligus terminasi TLS untuk semuanya. Stack
HRIS karenanya tidak boleh merebut port publik: ia hanya mempublikasikan ke
`127.0.0.1` dan vhost host yang meneruskan.

```
https://hris.nalara.digital/      → 127.0.0.1:8095   (container SPA)
https://hris.nalara.digital/api/  → 127.0.0.1:3300   (container backend)
```

Keduanya **satu origin**, dan itu disengaja: `VITE_API_URL` jadi relatif
(`/api/v1`) sehingga tidak ada nama host yang terpanggang ke bundel, cookie
boleh `Secure`, dan tidak ada CORS lintas-origin yang perlu diurus.

## Berkas di sini

- `hris.nalara.digital.conf` — salinan vhost yang BENAR-BENAR dipakai di server
  (termasuk blok TLS yang ditambahkan certbot). Disimpan agar bisa dibangun
  ulang bila server hilang; bukan berkas yang dibaca otomatis oleh apa pun.
- `contoh-docker-compose.override.yml` — contoh override milik server.
  `docker-compose.override.yml` sendiri di-gitignore karena topologi pintu
  masuk berbeda tiap host; salin berkas ini ke akar proyek di server.
  `scripts/server-deploy.sh` menyertakannya otomatis bila ada.

## Dua jebakan yang sudah memakan waktu — jangan diulang

1. **`try_files $uri $uri/ /index.html`** pada vhost SPA membuat `/assets`
   dialihkan ke direktori hasil build yang kebetulan bernama sama; URL
   kehilangan port dan berakhir 404. Pakai `try_files $uri /index.html`.
2. **Buffer proxy bawaan nginx (4k/8k) terlalu kecil** untuk respons
   `POST /api/v1/auth/login`: ia mengirim cookie access + refresh + rotasi
   CSRF sekaligus di atas header CSP yang panjang. Gejalanya menipu — GET
   lolos, POST balas `502 upstream sent too big header`. Setelan
   `proxy_buffer_size 32k; proxy_buffers 8 32k; proxy_busy_buffers_size 64k;`
   wajib ada di blok `/api/`.

## Menyiapkan ulang dari nol

```bash
docker network create proxy    # bila belum ada
docker network create database
docker volume create hris_mysql_data
docker run -d --name mysql-db --restart unless-stopped --network database \
  -e MYSQL_ROOT_PASSWORD=... -e MYSQL_DATABASE=hris_enterprise \
  -e MYSQL_USER=hris_user -e MYSQL_PASSWORD=... \
  -v hris_mysql_data:/var/lib/mysql mysql:8.0

cd /nalara-project/hris-draft           # DEPLOY_DIR
cp deploy/host-nginx/contoh-docker-compose.override.yml docker-compose.override.yml
# backend/.env dan rabbitmq.env diisi manual (tidak pernah masuk repo)
docker compose -f docker-compose.prod.yml -f docker-compose.override.yml up -d --build
docker exec hris_backend npx prisma migrate deploy --schema=src/database/prisma/schema.prisma
docker exec hris_backend node dist/database/seeds/seed.js   # hanya pada instalasi baru

install -m 644 deploy/host-nginx/hris.nalara.digital.conf \
  /etc/nginx/sites-available/hris.nalara.digital
ln -sfn /etc/nginx/sites-available/hris.nalara.digital /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d hris.nalara.digital --redirect   # bila belum ada sertifikat
```

Seed dijalankan dari `dist/`, bukan `npm run prisma:seed`: image produksi tidak
memuat `src/`, jadi skrip npm bawaan (yang memanggil `tsx src/...`) gagal di
sana.
