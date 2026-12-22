# KOA Online

Permainan kartu Koa (ceki) 2 lawan 2 di browser. Bisa main lawan 3 bot, atau online bersama teman lewat link undangan. Kursi yang kosong diisi bot.

- Tidak perlu server berbayar: situsnya cuma halaman statis. Pemain tersambung langsung antar browser (WebRTC lewat [PeerJS](https://peerjs.com)), atau lewat perantara MQTT publik gratis dengan isi terenkripsi kalau jaringannya memblokir sambungan langsung.
- Browser **pembuat meja** menjalankan mejanya. Tiap pemain lain hanya dikirimi kartunya sendiri.
- Teman cukup membuka link undangan (misalnya dari WhatsApp), mengisi nama, lalu menekan **Gabung meja**. Tidak perlu akun.
- Pemain yang memuat ulang halaman atau sempat putus sinyal bisa masuk lagi ke kursinya sendiri dengan kartu yang sama.

## Isi folder

| File | Gunanya |
|---|---|
| `public/index.html` | Halaman permainan. |
| `public/core.js` | Aturan permainan dan otak bot. |
| `public/hub.js` | Pengatur meja online, berjalan di browser pembuat meja. |
| `public/link.js` | Sambungan antar pemain: jalur langsung, jalur perantara terenkripsi, dan sambung ulang otomatis. |
| `public/lib/` | Pustaka PeerJS dan MQTT.js (lisensi MIT). |
| `public/sfx/` | Suara kartu (Kenney "Casino Audio", CC0). Ganti filenya untuk mengganti suara. |
| `public/cards/` | Gambar 30 jenis kartu ceki (pindaian domain publik dari Wikimedia Commons). |
| `.github/workflows/pages.yml` | Memasang folder `public/` ke GitHub Pages secara otomatis. |
| `server.js` | Server kecil untuk mencoba di komputer sendiri (`npm start`, lalu buka `http://localhost:3000`). |

## Memasang gratis di GitHub Pages

1. Buka repository ini di GitHub, lalu **Settings → General → Danger Zone → Change visibility → Public**. GitHub Pages gratis hanya untuk repository publik.
2. Buka **Settings → Pages**. Di bagian **Build and deployment → Source**, pilih **GitHub Actions**.
3. Buka tab **Actions**, pilih **Pasang ke GitHub Pages**, lalu tekan **Run workflow** (atau **Re-run** pada percobaan yang gagal sebelum Pages dinyalakan).
4. Tunggu sekitar 1 menit sampai tandanya hijau. Situsnya ada di `https://NAMA-AKUN.github.io/koa-online/`.

Setelah itu setiap perubahan di branch `main` terpasang otomatis.

Cara lain: unggah isi folder `public/` ke hosting statis apa saja, misalnya **Hugging Face Space** dengan SDK **Static** (gratis).

## Cara main online

1. Satu orang membuka situsnya, mengisi nama, lalu menekan **Buat meja**.
2. Tekan **Salin link undangan** dan kirim ke teman (atau sebutkan kodenya, misalnya `koa-7hq2`).
3. Pembuat meja memilih siapa duduk di kursi mana. Kursi 1 dan 3 satu tim, kursi 2 dan 4 satu tim. Kursi kosong diisi bot.
4. Tekan **Mulai permainan**. Pemain pertama yang menang 3 ronde membawa timnya menang.

Yang perlu diingat:
- **Pembuat meja harus tetap membuka halamannya** selama main (layar sebaiknya tetap menyala). Kalau dia pindah aplikasi, permainan berhenti sementara dan lanjut saat dia kembali. Kalau halamannya termuat ulang, mejanya dilanjutkan otomatis di browser yang sama.
- Pemain lain yang terputus bisa masuk lagi lewat link yang sama. Pembuat meja juga bisa menekan **jadikan bot** di kursinya.
- Pembuat meja secara teknis bisa mengintip kartu semua pemain lewat alat pengembang browser, karena mejanya berjalan di browsernya. Pemain lain tidak bisa.
- Layanan perantara yang dipakai gratis dan milik pihak ketiga (PeerJS, EMQX, HiveMQ, Mosquitto). Cukup salah satunya yang hidup supaya bisa main.

## Aturan singkat

- 180 kartu (3 lakon), tiap pemain memegang 11 kartu. Cabut 1 atau ambil buangan pemain di kiri, lalu buang 1.
- **Koa:** 1 mata (3 kartu sama persis) + 2 kaki (3 kartu berbingkai sama) + 2 kartu koa (sama persis, bukan Hiu). Menang dari kartu cabutan siapa pun yang sama dengan kartu koa.
- **Hiu** tidak boleh jadi kaki atau kartu koa. Buangan Hiu hanya boleh diambil kalau langsung jadi mata.
- **Kartu geser:** buangan yang diambil ditampilkan di panel pengambilnya. Paling banyak 5 per ronde.
- **Takabek:** buangan yang digeser pemain kanan tidak boleh dibuang lagi oleh pembuangnya sampai geseran itu dibuang. Hiu tidak membuat takabek.
- **Giliran:** pemenang ronde jalan terakhir di ronde berikutnya.
- **Batu:** pemain yang sudah menang 2 ronde tidak boleh memakai Hiu sebagai mata.
- Begitu seorang pemain menang 3 ronde, timnya memenangkan permainan (kemenangan setim tidak dijumlahkan).

Aturan lengkap ada di tombol **Aturan** di dalam permainan.

## Sumber

- Gambar kartu: pindaian ceki dari artikel "Ceki" di Wikipedia bahasa Indonesia (Wikimedia Commons, domain publik). Kotak cap pembuat di kartu Hiu Babak diisi cap KOA.
- Nama kartu: tulisan "Nama-nama Kartu Koa/Ceki/Kowah" di blog lapaugalak (2015).
