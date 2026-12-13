import bcrypt from 'bcryptjs'
import { db, initSchema } from './db.js'
import { fileURLToPath } from 'node:url'

export function seedIfEmpty() {
  initSchema()

  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count
  if (userCount > 0) {
    return false
  }

  const adminPass = bcrypt.hashSync('admin123', 10)
  const wargaPass = bcrypt.hashSync('warga123', 10)

  // 1. Village settings (Desa Sukamaju — exact match to Figma)
  const settings = {
    nama_desa: 'Desa Sukamaju',
    tagline: 'Melayani Sepenuh Hati',
    sub_brand: 'Pelayanan Administrasi Desa',
    kecamatan: 'Kec. Bojong',
    kabupaten: 'Kab. Bandung',
    provinsi: 'Jawa Barat',
    kode_pos: '40288',
    alamat: 'Jl. Raya Sukamaju No. 01, Kec. Bojong, Kab. Bandung, Jawa Barat 40288.',
    deskripsi_footer: 'Portal pelayanan surat warga yang ramah dan transparan.',
    jam_senin_kamis: 'Senin – Kamis: 08.00 – 15.00 WIB',
    jam_jumat: 'Jumat: 08.00 – 11.30 WIB',
    jam_online: 'Pengajuan Online: 24 Jam',
    telepon: '(022) 594-1208',
    whatsapp: '0812-2000-4501',
    whatsapp_raw: '6281220004501',
    email: 'pelayanan@desasukamaju.desa.id',
    nama_kades: 'H. Dedi Kurniawan, S.Sos.',
    nip_kades: '19750412 200501 1 004',
    jabatan_kades: 'Kepala Desa Sukamaju',
    jumlah_dusun_label: '4 Dusun / 12 RT',
    total_warga_basis: '1248'
  }
  const insertSetting = db.prepare('INSERT OR REPLACE INTO village_settings (key, value) VALUES (?, ?)')
  for (const [k, v] of Object.entries(settings)) {
    insertSetting.run(k, v)
  }

  // 2. Users (Admin + Active Citizen + Pending Citizen for verification demo)
  const insertUser = db.prepare(`
    INSERT INTO users (role, username, nik, nama, no_hp, rt_rw, alamat, password_hash, status_akun)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  insertUser.run(
    'admin',
    'admin.sukamaju',
    null,
    'Rina Marlina (Operator Desa)',
    '0812-2000-4501',
    'Balai Desa',
    'Jl. Raya Sukamaju No. 01, Desa Sukamaju',
    adminPass,
    'Aktif'
  )
  insertUser.run(
    'warga',
    null,
    '3204121506850001',
    'Hendra Wijaya',
    '0812-3456-7890',
    'RT 01 / RW 01 (Dusun I)',
    'Dusun I, Jl. Melati No. 12, Desa Sukamaju',
    wargaPass,
    'Aktif'
  )
  insertUser.run(
    'warga',
    null,
    '3204124208900002',
    'Siti Aminah',
    '0813-2211-4455',
    'RT 01 / RW 01 (Dusun I)',
    'Dusun I, Jl. Padi Indah No. 4, Desa Sukamaju',
    wargaPass,
    'Aktif'
  )
  insertUser.run(
    'warga',
    null,
    '3204120911780003',
    'Budi Santoso',
    '0857-9988-1122',
    'RT 02 / RW 01 (Dusun II)',
    'Dusun II, Jl. Bambu No. 8, Desa Sukamaju',
    wargaPass,
    'Menunggu Verifikasi'
  )

  // 3. Residents (exact 5 Figma rows + 5 additional realistic residents for pagination 1-5 dari 10 warga!)
  const residents = [
    ['3204121506850001', '3204120101080001', 'Hendra Wijaya', 'L', 'Bandung', '1985-06-15', 'RT 01 / RW 01', 'Dusun I', 'Dusun I, Jl. Melati No. 12 (RT 01/RW 01)', '0812-3456-7890', 'Wiraswasta'],
    ['3204124208900002', '3204120101080002', 'Siti Aminah', 'P', 'Bandung', '1990-08-02', 'RT 01 / RW 01', 'Dusun I', 'Dusun I, Jl. Padi Indah No. 4 (RT 01/RW 01)', '0813-2211-4455', 'Ibu Rumah Tangga'],
    ['3204120911780003', '3204120201090003', 'Budi Santoso', 'L', 'Garut', '1978-11-09', 'RT 02 / RW 01', 'Dusun II', 'Dusun II, Jl. Bambu No. 8 (RT 02/RW 01)', '0857-9988-1122', 'Pedagang UMKM'],
    ['3204125603950004', '3204120202100004', 'Rina Kusumawati', 'P', 'Bandung', '1995-03-16', 'RT 02 / RW 02', 'Dusun II', 'Dusun II, Gg. Sawah No. 3 (RT 02/RW 02)', '0821-7766-3344', 'Guru Honorer'],
    ['3204122401820005', '3204120302110005', 'Ahmad Fauzi', 'L', 'Sumedang', '1982-01-24', 'RT 03 / RW 02', 'Dusun III', 'Dusun III, Jl. Raya Desa No. 45 (RT 03/RW 02)', '0819-4433-2211', 'Petani'],
    ['3204126107880006', '3204120301120006', 'Dewi Lestari', 'P', 'Bandung', '1988-07-21', 'RT 01 / RW 02', 'Dusun III', 'Dusun III, Jl. Kenanga No. 19 (RT 01/RW 02)', '0812-8877-6655', 'Penjahit'],
    ['3204121405910007', '3204120401130007', 'Asep Sunandar', 'L', 'Bandung', '1991-05-14', 'RT 01 / RW 03', 'Dusun IV', 'Dusun IV, Kp. Cibodas No. 7 (RT 01/RW 03)', '0852-3344-5566', 'Karyawan Swasta'],
    ['3204125209960008', '3204120402140008', 'Neng Kartika', 'P', 'Cianjur', '1996-09-12', 'RT 02 / RW 03', 'Dusun IV', 'Dusun IV, Jl. Cempaka No. 14 (RT 02/RW 03)', '0878-1122-9900', 'Bidan Desa'],
    ['3204120304750009', '3204120102150009', 'Ujang Supriatna', 'L', 'Bandung', '1975-04-03', 'RT 02 / RW 01', 'Dusun I', 'Dusun I, Jl. Cendana No. 22 (RT 02/RW 01)', '0813-5566-7788', 'Peternak'],
    ['3204124812010010', '3204120303160010', 'Fitri Handayani', 'P', 'Bandung', '2001-12-08', 'RT 03 / RW 02', 'Dusun III', 'Dusun III, Gg. Mawar No. 9 (RT 03/RW 02)', '0896-2233-4411', 'Mahasiswa']
  ]
  const insertResident = db.prepare(`
    INSERT INTO residents (nik, no_kk, nama, jenis_kelamin, tempat_lahir, tanggal_lahir, rt_rw, dusun, alamat, no_hp, pekerjaan)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (const r of residents) {
    insertResident.run(...r)
  }

  // 4. Services (exact 6 services from Figma 01 Landing, 04 Daftar Layanan & 11 List Layanan!)
  const services = [
    [
      'SKD',
      'Surat Keterangan Domisili',
      'Keterangan tempat tinggal resmi bagi warga yang menetap di wilayah Desa Sukamaju.',
      '1 Hari Kerja',
      'Fotokopi KTP\nFotokopi KK\nSurat Pengantar RT/RW',
      '470',
      'Yang bertanda tangan di bawah ini Kepala Desa Sukamaju, Kecamatan Bojong, Kabupaten Bandung menerangkan dengan sebenarnya bahwa warga bernama {{NAMA}} (NIK: {{NIK}}) benar-benar berdomisili dan bertempat tinggal di {{ALAMAT}} ({{RT_RW}}), Desa Sukamaju. Surat keterangan ini diterbitkan untuk keperluan: {{KEPERLUAN}}.',
      1,
      1,
      1
    ],
    [
      'SKTM',
      'Surat Keterangan Tidak Mampu (SKTM)',
      'Surat Keterangan Tidak Mampu untuk pengajuan KIP, beasiswa, BPJS, atau bansos.',
      '1 Hari Kerja',
      'Fotokopi KTP & KK\nSurat Pengantar RT/RW\nSurat Pernyataan Penghasilan',
      '401',
      'Yang bertanda tangan di bawah ini Kepala Desa Sukamaju menerangkan bahwa {{NAMA}} (NIK: {{NIK}}), beralamat di {{ALAMAT}} ({{RT_RW}}), berdasarkan data kependudukan dan pengantar RT/RW setempat tergolong keluarga kurang mampu secara ekonomi. Surat ini diberikan untuk keperluan: {{KEPERLUAN}}.',
      1,
      1,
      2
    ],
    [
      'KTP',
      'Surat Pengantar KTP / KK',
      'Pengantar administrasi kependudukan ke Kecamatan untuk pembuatan atau pembaruan KTP/KK.',
      'Hari yang Sama',
      'KK Asli / Fotokopi\nAkta Kelahiran / Buku Nikah\nSurat Pengantar RT/RW',
      '474',
      'Dengan ini Pemerintah Desa Sukamaju memberikan surat pengantar kepada {{NAMA}} (NIK: {{NIK}}), alamat {{ALAMAT}} ({{RT_RW}}), untuk mengurus penerbitan/pembaruan dokumen kependudukan (KTP-el / Kartu Keluarga) di Kantor Kecamatan Bojong / Disdukcapil Kabupaten Bandung. Keperluan: {{KEPERLUAN}}.',
      1,
      1,
      3
    ],
    [
      'SKU',
      'Surat Keterangan Usaha (SKU)',
      'Keterangan legalitas usaha mikro/UMKM warga desa untuk pengajuan KUR dan perizinan.',
      '1 Hari Kerja',
      'Fotokopi KTP & KK\nFoto Lokasi Usaha\nSurat Pengantar RT/RW',
      '510',
      'Yang bertanda tangan di bawah ini Kepala Desa Sukamaju menerangkan bahwa {{NAMA}} (NIK: {{NIK}}), bertempat tinggal di {{ALAMAT}} ({{RT_RW}}), benar memiliki dan menjalankan kegiatan usaha mikro/UMKM aktif di wilayah Desa Sukamaju. Surat keterangan usaha ini dipergunakan untuk: {{KEPERLUAN}}.',
      1,
      1,
      4
    ],
    [
      'SKL',
      'Surat Keterangan Kelahiran',
      'Syarat penerbitan Akta Kelahiran bagi warga baru lahir di wilayah Desa Sukamaju.',
      '1 Hari Kerja',
      'Surat Keterangan Bidan / RS\nKTP Kedua Orang Tua\nKK & Buku Nikah',
      '472',
      'Yang bertanda tangan di bawah ini Kepala Desa Sukamaju menerangkan bahwa berdasarkan permohonan dari {{NAMA}} (NIK: {{NIK}}), alamat {{ALAMAT}} ({{RT_RW}}), telah tercatat pelaporan kelahiran anak untuk kelengkapan penerbitan Akta Kelahiran di Disdukcapil. Keterangan: {{KEPERLUAN}}.',
      1,
      0,
      5
    ],
    [
      'SIK',
      'Surat Izin Keramaian Desa',
      'Rekomendasi desa untuk penyelenggaraan hajatan, pengajian, atau kegiatan warga.',
      '2 Hari Kerja',
      'KTP Penanggung Jawab\nJadwal & Lokasi Kegiatan\nPersetujuan RT/RW',
      '300',
      'Pemerintah Desa Sukamaju memberikan rekomendasi izin keramaian kepada penanggung jawab {{NAMA}} (NIK: {{NIK}}), alamat {{ALAMAT}} ({{RT_RW}}), dengan ketentuan tetap menjaga ketertiban dan keamanan lingkungan. Keterangan kegiatan: {{KEPERLUAN}}.',
      0,
      0,
      6
    ]
  ]
  const insertService = db.prepare(`
    INSERT INTO services (kode, nama, deskripsi, estimasi, persyaratan, kode_klasifikasi, template_isi, aktif, populer, urutan)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (const s of services) {
    insertService.run(...s)
  }

  const serviceByKode = {}
  for (const row of db.prepare('SELECT id, kode, nama FROM services').all()) {
    serviceByKode[row.kode] = row
  }

  // 5. Submissions (exact 5 Figma rows + historical months for Chart.js analytics!)
  const submissions = [
    [
      'LRD-20261209-0001',
      '470/001/DS-SKM/XII/2026',
      '3204121506850001',
      'Hendra Wijaya',
      '0812-3456-7890',
      'RT 01 / RW 01 (Dusun I)',
      'Dusun I, Jl. Melati No. 12, Desa Sukamaju',
      serviceByKode.SKD.id,
      'Surat Keterangan Domisili',
      'Persyaratan administrasi pindah domisili dan pembukaan rekening bank daerah.',
      '[]',
      'Disetujui',
      'Berkas lengkap dan terverifikasi sesuai data kependudukan Dusun I.',
      'H. Dedi Kurniawan, S.Sos.',
      '2026-12-09 14:20:00',
      '2026-12-09'
    ],
    [
      'LRD-20261210-0002',
      '',
      '3204124208900002',
      'Siti Aminah',
      '0813-2211-4455',
      'RT 01 / RW 01 (Dusun I)',
      'Dusun I, Jl. Padi Indah No. 4, Desa Sukamaju',
      serviceByKode.SKTM.id,
      'Surat Keterangan Tidak Mampu (SKTM)',
      'Pengajuan beasiswa KIP Kuliah anak pertama di perguruan tinggi negeri.',
      '[]',
      'Diproses',
      'Berkas pengantar RT/RW lengkap, siap diverifikasi Kasi Kesejahteraan.',
      '',
      '',
      '2026-12-10'
    ],
    [
      'LRD-20261210-0003',
      '',
      '3204120911780003',
      'Budi Santoso',
      '0857-9988-1122',
      'RT 02 / RW 01 (Dusun II)',
      'Dusun II, Jl. Bambu No. 8, Desa Sukamaju',
      serviceByKode.SKU.id,
      'Surat Keterangan Usaha (SKU)',
      'Pengajuan modal usaha mikro KUR Bank BRI untuk warung sembako dan keripik singkong.',
      '[]',
      'Diproses',
      'Menunggu pengecekan foto lokasi usaha dari perangkat Dusun II.',
      '',
      '',
      '2026-12-10'
    ],
    [
      'LRD-20261208-0004',
      '474/002/DS-SKM/XII/2026',
      '3204125603950004',
      'Rina Kusumawati',
      '0821-7766-3344',
      'RT 02 / RW 02 (Dusun II)',
      'Dusun II, Gg. Sawah No. 3, Desa Sukamaju',
      serviceByKode.KTP.id,
      'Surat Pengantar KTP / KK',
      'Pembaruan Kartu Keluarga dan perubahan status pekerjaan pada KTP-el.',
      '[]',
      'Disetujui',
      'Surat pengantar sudah ditandatangani Kepala Desa dan siap diambil/diunduh.',
      'H. Dedi Kurniawan, S.Sos.',
      '2026-12-08 11:05:00',
      '2026-12-08'
    ],
    [
      'LRD-20261207-0005',
      '',
      '3204122401820005',
      'Ahmad Fauzi',
      '0819-4433-2211',
      'RT 03 / RW 02 (Dusun III)',
      'Dusun III, Jl. Raya Desa No. 45, Desa Sukamaju',
      serviceByKode.SKD.id,
      'Surat Keterangan Domisili',
      'Pembuatan surat keterangan domisili untuk pendaftaran kerja luar kota.',
      '[]',
      'Ditolak',
      'Foto Kartu Keluarga buram dan surat pengantar RT/RW belum dilampirkan. Silakan ajukan ulang dengan berkas jelas.',
      '',
      '',
      '2026-12-07'
    ],
    // Historical rows for richer analytics charts (Jul–Nov 2026)
    [
      'LRD-20261118-0001',
      '510/003/DS-SKM/XI/2026',
      '3204126107880006',
      'Dewi Lestari',
      '0812-8877-6655',
      'RT 01 / RW 02 (Dusun III)',
      'Dusun III, Jl. Kenanga No. 19, Desa Sukamaju',
      serviceByKode.SKU.id,
      'Surat Keterangan Usaha (SKU)',
      'Legalitas usaha jahit rumahan untuk kemitraan koperasi desa.',
      '[]',
      'Disetujui',
      'Disetujui oleh Kepala Desa.',
      'H. Dedi Kurniawan, S.Sos.',
      '2026-11-19 09:30:00',
      '2026-11-18'
    ],
    [
      'LRD-20261105-0002',
      '472/004/DS-SKM/XI/2026',
      '3204121405910007',
      'Asep Sunandar',
      '0852-3344-5566',
      'RT 01 / RW 03 (Dusun IV)',
      'Dusun IV, Kp. Cibodas No. 7, Desa Sukamaju',
      serviceByKode.SKL.id,
      'Surat Keterangan Kelahiran',
      'Penerbitan Akta Kelahiran anak kedua di Disdukcapil Kab. Bandung.',
      '[]',
      'Disetujui',
      'Sesuai surat keterangan bidan.',
      'H. Dedi Kurniawan, S.Sos.',
      '2026-11-06 10:15:00',
      '2026-11-05'
    ],
    [
      'LRD-20261014-0001',
      '401/005/DS-SKM/X/2026',
      '3204124812010010',
      'Fitri Handayani',
      '0896-2233-4411',
      'RT 03 / RW 02 (Dusun III)',
      'Dusun III, Gg. Mawar No. 9, Desa Sukamaju',
      serviceByKode.SKTM.id,
      'Surat Keterangan Tidak Mampu (SKTM)',
      'Keringanan UKT semester genap Universitas.',
      '[]',
      'Disetujui',
      'Terverifikasi.',
      'H. Dedi Kurniawan, S.Sos.',
      '2026-10-15 13:45:00',
      '2026-10-14'
    ],
    [
      'LRD-20260922-0001',
      '474/006/DS-SKM/IX/2026',
      '3204120304750009',
      'Ujang Supriatna',
      '0813-5566-7788',
      'RT 02 / RW 01 (Dusun I)',
      'Dusun I, Jl. Cendana No. 22, Desa Sukamaju',
      serviceByKode.KTP.id,
      'Surat Pengantar KTP / KK',
      'Penggantian KTP rusak.',
      '[]',
      'Disetujui',
      'Selesai diterbitkan.',
      'H. Dedi Kurniawan, S.Sos.',
      '2026-09-22 14:10:00',
      '2026-09-22'
    ],
    [
      'LRD-20260811-0001',
      '470/007/DS-SKM/VIII/2026',
      '3204125209960008',
      'Neng Kartika',
      '0878-1122-9900',
      'RT 02 / RW 03 (Dusun IV)',
      'Dusun IV, Jl. Cempaka No. 14, Desa Sukamaju',
      serviceByKode.SKD.id,
      'Surat Keterangan Domisili',
      'Kelengkapan berkas penugasan tenaga kesehatan desa.',
      '[]',
      'Disetujui',
      'Selesai diterbitkan.',
      'H. Dedi Kurniawan, S.Sos.',
      '2026-08-12 09:00:00',
      '2026-08-11'
    ]
  ]
  const insertSubmission = db.prepare(`
    INSERT INTO submissions (
      kode_tiket, nomor_surat, nik, nama_pemohon, no_hp, rt_rw, alamat,
      service_id, jenis_surat_nama, keperluan, berkas_files, status,
      catatan_admin, approved_by, approved_at, tanggal_pengajuan
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (const sub of submissions) {
    insertSubmission.run(...sub)
  }

  // 6. News & Announcements (exact Figma 4-slide Carousel + 3 Archive cards!)
  const newsItems = [
    [
      'Musyawarah Desa (Musdes) Penyusunan RKPDes Tahun 2027 Resmi Digelar',
      'Pemerintahan',
      'Perangkat desa, BPD, dan perwakilan tokoh masyarakat dari Dusun I hingga IV menyepakati prioritas pembangunan irigasi dan digitalisasi layanan surat.',
      'Pemerintah Desa Sukamaju bersama Badan Permusyawaratan Desa (BPD), ketua RT/RW, serta perwakilan masyarakat dari Dusun I sampai Dusun IV resmi melaksanakan Musyawarah Desa (Musdes) penyusunan RKPDes Tahun Anggaran 2027 di Aula Balai Desa Sukamaju.\n\nBeberapa prioritas utama yang disepakati meliputi rehabilitasi saluran irigasi pertanian sepanjang 2,5 km, peningkatan fasilitas Posyandu balita, serta perluasan layanan administrasi digital LarasDesa agar seluruh warga dapat mengajukan surat keterangan secara online tanpa antre.\n\nKepala Desa Sukamaju menyampaikan bahwa seluruh dokumen hasil Musdes terbuka untuk diakses warga di papan informasi Balai Desa maupun melalui portal resmi ini.',
      'MUSDES 2026',
      'Ilustrasi / Foto Kegiatan Utama Desa Sukamaju',
      '2026-12-10',
      1,
      1,
      1
    ],
    [
      'Peluncuran Portal Layanan Digital LarasDesa 24 Jam untuk Warga Sukamaju',
      'Pemerintahan',
      'Kini pengajuan Surat Domisili, SKTM, Pengantar KTP/KK, dan SKU dapat dilakukan langsung dari ponsel dengan nomor resi pelacakan real-time.',
      'Untuk memangkas waktu antre di loket pelayanan, Pemerintah Desa Sukamaju menghadirkan sistem LarasDesa berbasis web yang dapat diakses selama 24 jam. Warga cukup mengisi formulir data diri, memilih jenis layanan, mengunggah foto KTP/KK dan pengantar RT/RW, lalu memantau progres pengajuan menggunakan Kode Tiket LRD.\n\nSetelah diverifikasi dan disetujui Kepala Desa, surat resmi ber-QR Code verifikasi dapat langsung diunduh dalam format PDF dari Dashboard Warga atau diambil salinan fisiknya di Balai Desa tanpa dipungut biaya apa pun.',
      'LARASDESA 24 JAM',
      'Transformasi Pelayanan Publik Desa Sukamaju',
      '2026-12-09',
      1,
      2,
      1
    ],
    [
      'Pelatihan Pemasaran Digital & Legalitas SKU bagi 45 Pelaku UMKM Desa',
      'Kegiatan Warga',
      'BUMDes Sukamaju bersama perangkat desa memfasilitasi penerbitan Surat Keterangan Usaha (SKU) gratis dan pelatihan foto produk bagi pelaku usaha lokal.',
      'Sebanyak 45 pelaku UMKM dari sektor kuliner olahan, kerajinan bambu, dan hasil pertanian mengikuti pelatihan pemasaran digital di Balai Desa Sukamaju. Peserta juga dibantu langsung mendaftarkan Surat Keterangan Usaha (SKU) melalui LarasDesa sebagai syarat akses pembiayaan KUR berbunga rendah.',
      'UMKM SUKAMAJU',
      'Pemberdayaan Ekonomi & Legalitas Usaha Warga',
      '2026-12-06',
      1,
      3,
      1
    ],
    [
      'Jadwal Pelayanan Administrasi Akhir Tahun & Libur Bersama Balai Desa',
      'Pengumuman',
      'Pelayanan tatap muka tetap buka Senin–Kamis pukul 08.00–15.00 WIB dan Jumat 08.00–11.30 WIB, sementara pengajuan online aktif 24 jam.',
      'Diberitahukan kepada seluruh warga Desa Sukamaju bahwa loket tatap muka Balai Desa tetap melayani seperti biasa pada hari kerja menjelang akhir tahun. Untuk pengajuan mendesak di luar jam kerja, warga dianjurkan mengirim berkas lewat portal online LarasDesa agar langsung masuk antrean verifikasi hari kerja berikutnya.',
      'INFO LAYANAN',
      'Jadwal Resmi Loket & Portal Online Desa',
      '2026-12-04',
      1,
      4,
      1
    ],
    [
      'Jadwal Posyandu Balita & Imunisasi Rutin',
      'Kesehatan',
      'Pelayanan pemeriksaan balita & ibu hamil serentak di 4 dusun mulai pukul 08.00 WIB.',
      'Kader Posyandu bersama Bidan Desa Sukamaju akan melaksanakan penimbangan balita, pemberian vitamin A, imunisasi rutin, serta konsultasi gizi ibu hamil secara serentak di Posyandu Melati (Dusun I), Mawar (Dusun II), Kenanga (Dusun III), dan Cempaka (Dusun IV) mulai pukul 08.00 WIB. Mohon membawa buku KIA.',
      'POSYANDU',
      'Layanan Kesehatan Ibu & Balita Desa',
      '2026-12-08',
      0,
      5,
      1
    ],
    [
      'Kerja Bakti Gotong Royong Bersih Saluran Irigasi',
      'Kegiatan Warga',
      'Warga membersihkan saluran persawahan sepanjang 2 km menjelang musim tanam.',
      'Seluruh warga dari 12 RT bahu-membahu membersihkan endapan lumpur dan sampah di saluran irigasi utama persawahan Desa Sukamaju sepanjang 2 kilometer. Kegiatan gotong royong ini dilakukan guna melancarkan pasokan air menghadapi musim tanam padi awal tahun.',
      'GOTONG ROYONG',
      'Kebersamaan Warga Menjelang Musim Tanam',
      '2026-12-05',
      0,
      6,
      1
    ],
    [
      'Penyaluran BLT Dana Desa Tahap IV',
      'Pengumuman',
      'Keluarga Penerima Manfaat membawa KTP asli & KK sesuai jadwal per-RT di Balai Desa.',
      'Penyaluran Bantuan Langsung Tunai (BLT) Dana Desa Tahap IV bagi Keluarga Penerima Manfaat (KPM) Desa Sukamaju dilaksanakan di Aula Balai Desa sesuai jadwal per-RT. Penerima diwajibkan membawa KTP-el asli dan fotokopi Kartu Keluarga untuk verifikasi tanda terima.',
      'BLT TAHAP IV',
      'Penyaluran Transparan di Balai Desa',
      '2026-12-02',
      0,
      7,
      1
    ]
  ]
  const insertNews = db.prepare(`
    INSERT INTO news (judul, kategori, ringkasan, konten, badge_visual, caption_visual, tanggal, featured, urutan, aktif)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  for (const n of newsItems) {
    insertNews.run(...n)
  }

  return true
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const seeded = seedIfEmpty()
  console.log(seeded ? 'LarasDesa SQLite database seeded successfully.' : 'Database already contains data (skipping seed).')
}
