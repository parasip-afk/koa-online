# KOA Online

Permainan kartu Koa (ceki) 2 lawan 2 di browser. Bisa main lawan 3 bot, atau online bersama teman lewat link undangan. Kursi yang kosong diisi bot.

- Server (Node.js + WebSocket) yang menjalankan permainan, jadi kartu tiap pemain benar-benar tersembunyi dari pemain lain.
- Teman cukup membuka link undangan (misalnya dari WhatsApp), mengisi nama, lalu menekan **Gabung meja**. Tidak perlu akun apa pun.
- Pemain yang memuat ulang halaman atau sempat putus sinyal kembali ke kursinya sendiri dengan kartu yang sama.

## Isi folder

| File | Gunanya |
|---|---|
| `server.js` | Server: menyajikan halaman dan menjalankan meja-meja online. |
| `public/core.js` | Aturan permainan dan otak bot. Dipakai server dan browser. |
| `public/index.html` | Halaman permainan. |
| `public/cards/` | Gambar 30 jenis kartu ceki (pindaian domain publik dari Wikimedia Commons). |
| `package.json` | Daftar kebutuhan (hanya paket `ws`). |

## Mencoba di komputer sendiri

Butuh [Node.js](https://nodejs.org) versi 18 atau lebih baru.

```bash
npm install
npm start
```

Buka `http://localhost:3000`. Untuk mencoba main online sendirian, buka alamat itu di dua atau tiga jendela browser.

## Memasang di internet (supaya teman bisa ikut)

Server harus berjalan di layanan hosting yang mendukung **Node.js** dan **WebSocket**. Contohnya Render, Railway, Fly.io, atau VPS sendiri. Langkah di bawah memakai Render.

**Cara tercepat (Render Blueprint):** repository ini sudah berisi `render.yaml`. Buka `https://render.com/deploy?repo=` diikuti alamat repository GitHub ini, masuk ke Render, lalu tekan **Deploy Blueprint**. Render membuat layanannya sendiri dan memberi alamat situs setelah selesai.

**Cara manual:**

1. Masukkan folder ini ke sebuah repository GitHub (tanpa folder `node_modules`).
2. Daftar atau masuk ke [render.com](https://render.com), pilih **New → Web Service**, lalu hubungkan repository tadi.
3. Isi pengaturannya:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
4. Tekan **Create Web Service** dan tunggu sampai statusnya *Live*. Render memberi alamat seperti `https://koa-online.onrender.com`.
5. Buka alamat itu, isi nama, tekan **Buat meja**, lalu tekan **Salin link undangan** dan kirim ke teman.

Catatan untuk layanan gratis:
- Paket gratis Render "tidur" kalau tidak dipakai sekitar 15 menit. Pembukaan pertama setelah tidur bisa makan waktu sekitar satu menit.
- Meja disimpan di memori server. Kalau server tidur atau di-restart, meja yang sedang berjalan hilang dan harus dibuat ulang.

Server membaca port dari variabel `PORT` (layanan hosting biasanya mengisinya sendiri). Alamat `/healthz` menjawab `ok` untuk pemeriksaan kesehatan.

## Cara main online

1. Satu orang membuka situsnya, mengisi nama, lalu menekan **Buat meja**.
2. Kirim **link undangan** (atau kode seperti `koa-7hq2`) ke teman.
3. Tuan rumah memilih siapa duduk di kursi mana. Kursi 1 dan 3 satu tim, kursi 2 dan 4 satu tim. Kursi kosong diisi bot.
4. Tekan **Mulai permainan**. Tim pertama yang mendapat 3 poin menang.

Kalau ada pemain yang terputus, tuan rumah bisa menekan **jadikan bot** di kursinya supaya permainan tetap jalan.

## Aturan singkat

- 180 kartu (3 lakon), tiap pemain memegang 11 kartu. Cabut 1 atau ambil buangan pemain di kiri, lalu buang 1.
- **Koa:** 1 mata (3 kartu sama persis) + 2 kaki (3 kartu berbingkai sama) + 2 kartu koa (sama persis, bukan Hiu). Menang dari kartu cabutan siapa pun yang sama dengan kartu koa.
- **Hiu** tidak boleh jadi kaki atau kartu koa. Buangan Hiu hanya boleh diambil kalau langsung jadi mata.
- **Kabek:** buangan yang diambil pemain kanan tidak boleh dibuang lagi sampai kabeknya lepas.
- **Batu:** pemain yang sudah menang 2 ronde tidak boleh memakai Hiu sebagai mata.
- Tim pertama yang mencapai 3 poin memenangkan permainan.

Aturan lengkap ada di tombol **Aturan** di dalam permainan.

## Sumber

- Gambar kartu: pindaian ceki dari artikel "Ceki" di Wikipedia bahasa Indonesia (Wikimedia Commons, domain publik). Kotak cap pembuat di kartu Hiu Babak diisi cap KOA.
- Nama kartu: tulisan "Nama-nama Kartu Koa/Ceki/Kowah" di blog lapaugalak (2015).
