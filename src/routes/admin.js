import express from 'express'
import { db, generateOfficialLetterNumber, generateTicketCode, getSettingsMap } from '../db.js'
import { requireAuth } from '../auth.js'

const router = express.Router()

router.use(requireAuth(['admin']))

function formatPhoneToWa(noHp = '') {
  const digits = String(noHp).replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('0')) return `62${digits.slice(1)}`
  if (digits.startsWith('62')) return digits
  return `62${digits}`
}

function buildWhatsAppUrl(submission, baseUrl) {
  const phone = formatPhoneToWa(submission.no_hp)
  if (!phone) return null
  const trackUrl = `${baseUrl.replace(/\/$/, '')}/lacak.html?q=${encodeURIComponent(submission.kode_tiket)}`
  let statusMessage = ''
  if (submission.status === 'Disetujui') {
    statusMessage = `Kabar baik! Permohonan surat Anda telah *DISETUJUI* dengan Nomor Surat *${submission.nomor_surat || '-'}*.\n\nAnda dapat mengunduh PDF resmi ber-QR Code melalui Dashboard Warga LarasDesa atau mengambil salinan cetak di loket Balai Desa Sukamaju.`
  } else if (submission.status === 'Ditolak') {
    statusMessage = `Mohon maaf, permohonan surat Anda belum dapat disetujui (*DITOLAK*).\nCatatan perangkat desa: _${submission.catatan_admin || 'Mohon lengkapi kembali berkas pendukung.'}_\n\nSilakan ajukan ulang melalui portal LarasDesa.`
  } else {
    statusMessage = `Permohonan surat Anda saat ini berstatus *DIPROSES* oleh Perangkat Desa Sukamaju.\nCatatan: ${submission.catatan_admin || 'Berkas sedang dalam tahap verifikasi.'}`
  }

  const text = [
    `Halo Bapak/Ibu *${submission.nama_pemohon}*,`,
    `Ini informasi resmi dari *LarasDesa — Pemerintah Desa Sukamaju*.`,
    '',
    `• Kode Tiket: *${submission.kode_tiket}*`,
    `• Jenis Surat: *${submission.jenis_surat_nama}*`,
    `• Status Terkini: *${submission.status}*`,
    '',
    statusMessage,
    '',
    `Pantau status kapan saja: ${trackUrl}`,
    `_LarasDesa — Melayani Sepenuh Hati_`
  ].join('\n')

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
}

// =========================================================
// DASHBOARD KPI + CHARTS + RECENT SUBMISSIONS
// =========================================================
router.get('/dashboard', (req, res) => {
  const settings = getSettingsMap()
  const totalResidentsRows = db.prepare("SELECT COUNT(*) AS c FROM residents WHERE status_kependudukan = 'Aktif'").get().c
  const totalSubmissionsMonth = db
    .prepare("SELECT COUNT(*) AS c FROM submissions WHERE strftime('%Y-%m', tanggal_pengajuan) = (SELECT MAX(strftime('%Y-%m', tanggal_pengajuan)) FROM submissions)")
    .get().c
  const totalSubmissionsAll = db.prepare('SELECT COUNT(*) AS c FROM submissions').get().c
  const pendingSubmissions = db.prepare("SELECT COUNT(*) AS c FROM submissions WHERE status = 'Diproses'").get().c
  const activeServices = db.prepare('SELECT COUNT(*) AS c FROM services WHERE aktif = 1').get().c
  const pendingUsers = db
    .prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'warga' AND status_akun = 'Menunggu Verifikasi'")
    .get().c

  const recentSubmissions = db
    .prepare('SELECT * FROM submissions ORDER BY tanggal_pengajuan DESC, id DESC LIMIT 6')
    .all()
    .map((row) => ({
      ...row,
      berkas_files: JSON.parse(row.berkas_files || '[]'),
      whatsapp_url: buildWhatsAppUrl(row, `${req.protocol}://${req.get('host')}`)
    }))

  // Monthly trend (last 6 months available)
  const monthlyTrend = db
    .prepare(`
      SELECT strftime('%Y-%m', tanggal_pengajuan) AS bulan,
             COUNT(*) AS total,
             SUM(CASE WHEN status = 'Disetujui' THEN 1 ELSE 0 END) AS disetujui,
             SUM(CASE WHEN status = 'Diproses' THEN 1 ELSE 0 END) AS diproses,
             SUM(CASE WHEN status = 'Ditolak' THEN 1 ELSE 0 END) AS ditolak
      FROM submissions
      GROUP BY strftime('%Y-%m', tanggal_pengajuan)
      ORDER BY bulan ASC
      LIMIT 6
    `)
    .all()

  // Distribution by service type
  const serviceDistribution = db
    .prepare(`
      SELECT jenis_surat_nama AS label, COUNT(*) AS total
      FROM submissions
      GROUP BY jenis_surat_nama
      ORDER BY total DESC
    `)
    .all()

  // Distinct RT/RW count
  const rtCount = db.prepare('SELECT COUNT(DISTINCT rt_rw) AS c FROM residents').get().c

  res.json({
    kpi: {
      total_warga: totalResidentsRows,
      total_warga_label: `${rtCount} RT aktif • basis desa ${settings.total_warga_basis || '1.248'}`,
      pengajuan_bulan_ini: totalSubmissionsMonth,
      total_pengajuan: totalSubmissionsAll,
      menunggu_diproses: pendingSubmissions,
      layanan_aktif: activeServices,
      akun_menunggu_verifikasi: pendingUsers
    },
    charts: {
      monthly_trend: monthlyTrend,
      service_distribution: serviceDistribution
    },
    recent_submissions: recentSubmissions
  })
})

// =========================================================
// RESIDENTS (DATA WARGA) CRUD + FILTER + PAGINATION
// =========================================================
router.get('/residents', (req, res) => {
  const q = String(req.query.q || '').trim()
  const rt_rw = String(req.query.rt_rw || '').trim()
  const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1)
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '5', 10) || 5))
  const offset = (page - 1) * limit

  const clauses = []
  const params = []
  if (q) {
    clauses.push('(nik LIKE ? OR nama LIKE ? OR alamat LIKE ? OR no_hp LIKE ?)')
    const like = `%${q}%`
    params.push(like, like, like, like)
  }
  if (rt_rw && rt_rw !== 'Semua') {
    clauses.push('rt_rw LIKE ?')
    params.push(`%${rt_rw}%`)
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''

  const total = db.prepare(`SELECT COUNT(*) AS c FROM residents ${where}`).get(...params).c
  const items = db
    .prepare(`SELECT * FROM residents ${where} ORDER BY id ASC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset)
  const rtOptions = db.prepare('SELECT DISTINCT rt_rw FROM residents ORDER BY rt_rw ASC').all().map((r) => r.rt_rw)

  res.json({
    items,
    rt_options: rtOptions,
    pagination: {
      page,
      limit,
      total,
      total_pages: Math.max(1, Math.ceil(total / limit))
    }
  })
})

router.get('/residents/:id', (req, res) => {
  const item = db.prepare('SELECT * FROM residents WHERE id = ?').get(Number(req.params.id))
  if (!item) return res.status(404).json({ error: 'Data warga tidak ditemukan.' })
  res.json({ item })
})

router.post('/residents', (req, res) => {
  const nik = String(req.body.nik || '').replace(/\D/g, '')
  const nama = String(req.body.nama || '').trim()
  const rt_rw = String(req.body.rt_rw || '').trim()
  const alamat = String(req.body.alamat || '').trim()
  const no_hp = String(req.body.no_hp || '').trim()
  const no_kk = String(req.body.no_kk || '').replace(/\D/g, '')
  const jenis_kelamin = req.body.jenis_kelamin === 'P' ? 'P' : 'L'
  const tempat_lahir = String(req.body.tempat_lahir || 'Bandung').trim()
  const tanggal_lahir = String(req.body.tanggal_lahir || '').trim()
  const dusun = String(req.body.dusun || 'Dusun I').trim()
  const pekerjaan = String(req.body.pekerjaan || 'Wiraswasta').trim()
  const status_kependudukan = ['Aktif', 'Pindah', 'Meninggal'].includes(req.body.status_kependudukan)
    ? req.body.status_kependudukan
    : 'Aktif'

  if (nik.length !== 16) return res.status(400).json({ error: 'NIK wajib 16 digit angka.' })
  if (nama.length < 3) return res.status(400).json({ error: 'Nama lengkap minimal 3 karakter.' })
  if (!rt_rw || !alamat) return res.status(400).json({ error: 'RT/RW dan Alamat wajib diisi.' })

  try {
    const result = db
      .prepare(`
        INSERT INTO residents (nik, no_kk, nama, jenis_kelamin, tempat_lahir, tanggal_lahir, rt_rw, dusun, alamat, no_hp, pekerjaan, status_kependudukan)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(nik, no_kk, nama, jenis_kelamin, tempat_lahir, tanggal_lahir, rt_rw, dusun, alamat, no_hp, pekerjaan, status_kependudukan)

    const item = db.prepare('SELECT * FROM residents WHERE id = ?').get(result.lastInsertRowid)
    res.status(201).json({ message: 'Data warga berhasil ditambahkan.', item })
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'NIK sudah terdaftar di data kependudukan.' })
    }
    res.status(500).json({ error: e.message })
  }
})

router.put('/residents/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = db.prepare('SELECT * FROM residents WHERE id = ?').get(id)
  if (!existing) return res.status(404).json({ error: 'Data warga tidak ditemukan.' })

  const nik = String(req.body.nik ?? existing.nik).replace(/\D/g, '')
  const nama = String(req.body.nama ?? existing.nama).trim()
  const rt_rw = String(req.body.rt_rw ?? existing.rt_rw).trim()
  const alamat = String(req.body.alamat ?? existing.alamat).trim()
  const no_hp = String(req.body.no_hp ?? existing.no_hp).trim()
  const no_kk = String(req.body.no_kk ?? existing.no_kk).replace(/\D/g, '')
  const jenis_kelamin = req.body.jenis_kelamin === 'P' ? 'P' : (req.body.jenis_kelamin === 'L' ? 'L' : existing.jenis_kelamin)
  const tempat_lahir = String(req.body.tempat_lahir ?? existing.tempat_lahir).trim()
  const tanggal_lahir = String(req.body.tanggal_lahir ?? existing.tanggal_lahir).trim()
  const dusun = String(req.body.dusun ?? existing.dusun).trim()
  const pekerjaan = String(req.body.pekerjaan ?? existing.pekerjaan).trim()
  const status_kependudukan = ['Aktif', 'Pindah', 'Meninggal'].includes(req.body.status_kependudukan)
    ? req.body.status_kependudukan
    : existing.status_kependudukan

  if (nik.length !== 16) return res.status(400).json({ error: 'NIK wajib 16 digit angka.' })

  try {
    db.prepare(`
      UPDATE residents
      SET nik = ?, no_kk = ?, nama = ?, jenis_kelamin = ?, tempat_lahir = ?, tanggal_lahir = ?,
          rt_rw = ?, dusun = ?, alamat = ?, no_hp = ?, pekerjaan = ?, status_kependudukan = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(nik, no_kk, nama, jenis_kelamin, tempat_lahir, tanggal_lahir, rt_rw, dusun, alamat, no_hp, pekerjaan, status_kependudukan, id)

    const item = db.prepare('SELECT * FROM residents WHERE id = ?').get(id)
    res.json({ message: 'Data warga berhasil diperbarui.', item })
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'NIK sudah digunakan oleh warga lain.' })
    }
    res.status(500).json({ error: e.message })
  }
})

router.delete('/residents/:id', (req, res) => {
  const id = Number(req.params.id)
  const info = db.prepare('DELETE FROM residents WHERE id = ?').run(id)
  if (!info.changes) return res.status(404).json({ error: 'Data warga tidak ditemukan.' })
  res.json({ message: 'Data warga berhasil dihapus.' })
})

// =========================================================
// SUBMISSIONS (PENGAJUAN SURAT) CRUD + VERIFIKASI + WA
// =========================================================
router.get('/submissions', (req, res) => {
  const q = String(req.query.q || '').trim()
  const status = String(req.query.status || '').trim()
  const page = Math.max(1, Number.parseInt(req.query.page || '1', 10) || 1)
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || '10', 10) || 10))
  const offset = (page - 1) * limit

  const clauses = []
  const params = []
  if (q) {
    clauses.push('(nama_pemohon LIKE ? OR jenis_surat_nama LIKE ? OR kode_tiket LIKE ? OR nik LIKE ? OR nomor_surat LIKE ?)')
    const like = `%${q}%`
    params.push(like, like, like, like, like)
  }
  if (status && status !== 'Semua') {
    clauses.push('status = ?')
    params.push(status)
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const total = db.prepare(`SELECT COUNT(*) AS c FROM submissions ${where}`).get(...params).c
  const baseUrl = `${req.protocol}://${req.get('host')}`
  const items = db
    .prepare(`SELECT * FROM submissions ${where} ORDER BY tanggal_pengajuan DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset)
    .map((row) => ({
      ...row,
      berkas_files: JSON.parse(row.berkas_files || '[]'),
      whatsapp_url: buildWhatsAppUrl(row, baseUrl)
    }))

  res.json({
    items,
    pagination: {
      page,
      limit,
      total,
      total_pages: Math.max(1, Math.ceil(total / limit))
    }
  })
})

router.get('/submissions/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM submissions WHERE id = ?').get(Number(req.params.id))
  if (!row) return res.status(404).json({ error: 'Pengajuan tidak ditemukan.' })
  const resident = db.prepare('SELECT * FROM residents WHERE nik = ?').get(row.nik)
  const baseUrl = `${req.protocol}://${req.get('host')}`
  res.json({
    item: {
      ...row,
      berkas_files: JSON.parse(row.berkas_files || '[]'),
      nik_matched_resident: Boolean(resident),
      whatsapp_url: buildWhatsAppUrl(row, baseUrl)
    }
  })
})

router.post('/submissions', (req, res) => {
  const nama_pemohon = String(req.body.nama_pemohon || '').trim()
  const nik = String(req.body.nik || '3204120000000000').replace(/\D/g, '').padEnd(16, '0').slice(0, 16)
  const no_hp = String(req.body.no_hp || '0812-0000-0000').trim()
  const rt_rw = String(req.body.rt_rw || 'RT 01 / RW 01 (Dusun I)').trim()
  const alamat = String(req.body.alamat || 'Desa Sukamaju').trim()
  const service_id = Number(req.body.service_id)
  const tanggal_pengajuan = String(req.body.tanggal_pengajuan || new Date().toISOString().slice(0, 10)).trim()
  const status = ['Diproses', 'Disetujui', 'Ditolak'].includes(req.body.status) ? req.body.status : 'Diproses'
  const catatan_admin = String(req.body.catatan_admin || '').trim()
  const keperluan = String(req.body.keperluan || '').trim()

  if (!nama_pemohon) return res.status(400).json({ error: 'Nama pemohon wajib diisi.' })
  const service = db.prepare('SELECT * FROM services WHERE id = ?').get(service_id)
  if (!service) return res.status(400).json({ error: 'Jenis surat tidak valid.' })

  const settings = getSettingsMap()
  const kode_tiket = generateTicketCode(tanggal_pengajuan)
  const nomor_surat = status === 'Disetujui' ? generateOfficialLetterNumber(service.kode_klasifikasi, tanggal_pengajuan) : ''
  const approved_by = status === 'Disetujui' ? (settings.nama_kades || req.user.nama) : ''
  const approved_at = status === 'Disetujui' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : ''

  const result = db
    .prepare(`
      INSERT INTO submissions (
        kode_tiket, nomor_surat, nik, nama_pemohon, no_hp, rt_rw, alamat,
        service_id, jenis_surat_nama, keperluan, berkas_files, status,
        catatan_admin, approved_by, approved_at, tanggal_pengajuan
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?, ?, ?, ?)
    `)
    .run(
      kode_tiket,
      nomor_surat,
      nik,
      nama_pemohon,
      no_hp,
      rt_rw,
      alamat,
      service.id,
      service.nama,
      keperluan || `Permohonan ${service.nama}`,
      status,
      catatan_admin,
      approved_by,
      approved_at,
      tanggal_pengajuan
    )

  const item = db.prepare('SELECT * FROM submissions WHERE id = ?').get(result.lastInsertRowid)
  res.status(201).json({ message: 'Pengajuan surat berhasil ditambahkan.', item })
})

router.put('/submissions/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id)
  if (!existing) return res.status(404).json({ error: 'Pengajuan surat tidak ditemukan.' })

  const service_id = req.body.service_id ? Number(req.body.service_id) : existing.service_id
  const service = db.prepare('SELECT * FROM services WHERE id = ?').get(service_id)
  if (!service) return res.status(400).json({ error: 'Jenis surat tidak valid.' })

  const nama_pemohon = String(req.body.nama_pemohon ?? existing.nama_pemohon).trim()
  const nik = req.body.nik ? String(req.body.nik).replace(/\D/g, '') : existing.nik
  const no_hp = String(req.body.no_hp ?? existing.no_hp).trim()
  const rt_rw = String(req.body.rt_rw ?? existing.rt_rw).trim()
  const alamat = String(req.body.alamat ?? existing.alamat).trim()
  const keperluan = String(req.body.keperluan ?? existing.keperluan).trim()
  const tanggal_pengajuan = String(req.body.tanggal_pengajuan ?? existing.tanggal_pengajuan).trim()
  const status = ['Diproses', 'Disetujui', 'Ditolak'].includes(req.body.status) ? req.body.status : existing.status
  const catatan_admin = String(req.body.catatan_admin ?? existing.catatan_admin).trim()

  if (status === 'Ditolak' && !catatan_admin) {
    return res.status(400).json({ error: 'Catatan / alasan penolakan wajib diisi jika status Ditolak.' })
  }

  const settings = getSettingsMap()
  let nomor_surat = existing.nomor_surat || ''
  let approved_by = existing.approved_by || ''
  let approved_at = existing.approved_at || ''

  if (status === 'Disetujui' && !nomor_surat) {
    nomor_surat = generateOfficialLetterNumber(service.kode_klasifikasi, tanggal_pengajuan)
    approved_by = settings.nama_kades || req.user.nama
    approved_at = new Date().toISOString().slice(0, 19).replace('T', ' ')
  }

  db.prepare(`
    UPDATE submissions
    SET nama_pemohon = ?, nik = ?, no_hp = ?, rt_rw = ?, alamat = ?,
        service_id = ?, jenis_surat_nama = ?, keperluan = ?,
        tanggal_pengajuan = ?, status = ?, catatan_admin = ?,
        nomor_surat = ?, approved_by = ?, approved_at = ?,
        updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(
    nama_pemohon,
    nik,
    no_hp,
    rt_rw,
    alamat,
    service.id,
    service.nama,
    keperluan,
    tanggal_pengajuan,
    status,
    catatan_admin,
    nomor_surat,
    approved_by,
    approved_at,
    id
  )

  const item = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id)
  res.json({
    message: 'Pengajuan surat berhasil diperbarui.',
    item: {
      ...item,
      berkas_files: JSON.parse(item.berkas_files || '[]'),
      whatsapp_url: buildWhatsAppUrl(item, `${req.protocol}://${req.get('host')}`)
    }
  })
})

router.delete('/submissions/:id', (req, res) => {
  const info = db.prepare('DELETE FROM submissions WHERE id = ?').run(Number(req.params.id))
  if (!info.changes) return res.status(404).json({ error: 'Pengajuan surat tidak ditemukan.' })
  res.json({ message: 'Pengajuan surat berhasil dihapus.' })
})

// =========================================================
// SERVICES (MASTER LAYANAN) CRUD
// =========================================================
router.get('/services', (req, res) => {
  const q = String(req.query.q || '').trim()
  let rows
  if (q) {
    const like = `%${q}%`
    rows = db
      .prepare('SELECT * FROM services WHERE nama LIKE ? OR kode LIKE ? OR deskripsi LIKE ? ORDER BY urutan ASC, id ASC')
      .all(like, like, like)
  } else {
    rows = db.prepare('SELECT * FROM services ORDER BY urutan ASC, id ASC').all()
  }
  res.json({ items: rows })
})

router.get('/services/:id', (req, res) => {
  const item = db.prepare('SELECT * FROM services WHERE id = ?').get(Number(req.params.id))
  if (!item) return res.status(404).json({ error: 'Layanan tidak ditemukan.' })
  res.json({ item })
})

router.post('/services', (req, res) => {
  const nama = String(req.body.nama || '').trim()
  const kode = String(req.body.kode || nama.split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 6)).trim().toUpperCase()
  const deskripsi = String(req.body.deskripsi || '').trim()
  const estimasi = String(req.body.estimasi || '1 Hari Kerja').trim()
  const persyaratan = String(req.body.persyaratan || '').trim()
  const kode_klasifikasi = String(req.body.kode_klasifikasi || '470').trim()
  const template_isi = String(req.body.template_isi || '').trim()
  const aktif = req.body.aktif === false || req.body.aktif === 0 || req.body.aktif === '0' ? 0 : 1
  const populer = req.body.populer === true || req.body.populer === 1 || req.body.populer === '1' ? 1 : 0

  if (!nama || !deskripsi || !persyaratan) {
    return res.status(400).json({ error: 'Nama layanan, deskripsi, dan persyaratan berkas wajib diisi.' })
  }

  try {
    const maxUrutan = db.prepare('SELECT COALESCE(MAX(urutan), 0) AS m FROM services').get().m
    const result = db
      .prepare(`
        INSERT INTO services (kode, nama, deskripsi, estimasi, persyaratan, kode_klasifikasi, template_isi, aktif, populer, urutan)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(kode, nama, deskripsi, estimasi, persyaratan, kode_klasifikasi, template_isi, aktif, populer, maxUrutan + 1)
    const item = db.prepare('SELECT * FROM services WHERE id = ?').get(result.lastInsertRowid)
    res.status(201).json({ message: 'Layanan administrasi berhasil ditambahkan.', item })
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Kode layanan sudah digunakan. Gunakan kode singkat yang unik.' })
    }
    res.status(500).json({ error: e.message })
  }
})

router.put('/services/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = db.prepare('SELECT * FROM services WHERE id = ?').get(id)
  if (!existing) return res.status(404).json({ error: 'Layanan tidak ditemukan.' })

  const nama = String(req.body.nama ?? existing.nama).trim()
  const kode = String(req.body.kode ?? existing.kode).trim().toUpperCase()
  const deskripsi = String(req.body.deskripsi ?? existing.deskripsi).trim()
  const estimasi = String(req.body.estimasi ?? existing.estimasi).trim()
  const persyaratan = String(req.body.persyaratan ?? existing.persyaratan).trim()
  const kode_klasifikasi = String(req.body.kode_klasifikasi ?? existing.kode_klasifikasi).trim()
  const template_isi = String(req.body.template_isi ?? existing.template_isi).trim()
  const aktif = req.body.aktif === undefined ? existing.aktif : (req.body.aktif === false || req.body.aktif === 0 || req.body.aktif === '0' ? 0 : 1)
  const populer = req.body.populer === undefined ? existing.populer : (req.body.populer === true || req.body.populer === 1 || req.body.populer === '1' ? 1 : 0)

  try {
    db.prepare(`
      UPDATE services
      SET kode = ?, nama = ?, deskripsi = ?, estimasi = ?, persyaratan = ?,
          kode_klasifikasi = ?, template_isi = ?, aktif = ?, populer = ?,
          updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(kode, nama, deskripsi, estimasi, persyaratan, kode_klasifikasi, template_isi, aktif, populer, id)
    const item = db.prepare('SELECT * FROM services WHERE id = ?').get(id)
    res.json({ message: 'Layanan administrasi berhasil diperbarui.', item })
  } catch (e) {
    res.status(500).json({ error: e.message })
  }
})

router.delete('/services/:id', (req, res) => {
  const id = Number(req.params.id)
  const used = db.prepare('SELECT COUNT(*) AS c FROM submissions WHERE service_id = ?').get(id).c
  if (used > 0) {
    return res.status(409).json({
      error: `Layanan ini masih dipakai pada ${used} pengajuan surat. Ubah statusnya menjadi Nonaktif alih-alih menghapus.`
    })
  }
  const info = db.prepare('DELETE FROM services WHERE id = ?').run(id)
  if (!info.changes) return res.status(404).json({ error: 'Layanan tidak ditemukan.' })
  res.json({ message: 'Layanan berhasil dihapus.' })
})

// =========================================================
// NEWS & ANNOUNCEMENTS (BERITA) CRUD
// =========================================================
router.get('/news', (req, res) => {
  const q = String(req.query.q || '').trim()
  const kategori = String(req.query.kategori || '').trim()
  const clauses = []
  const params = []
  if (q) {
    clauses.push('(judul LIKE ? OR ringkasan LIKE ? OR kategori LIKE ?)')
    const like = `%${q}%`
    params.push(like, like, like)
  }
  if (kategori && kategori !== 'Semua') {
    clauses.push('kategori = ?')
    params.push(kategori)
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
  const items = db.prepare(`SELECT * FROM news ${where} ORDER BY featured DESC, urutan ASC, tanggal DESC`).all(...params)
  res.json({ items })
})

router.get('/news/:id', (req, res) => {
  const item = db.prepare('SELECT * FROM news WHERE id = ?').get(Number(req.params.id))
  if (!item) return res.status(404).json({ error: 'Berita tidak ditemukan.' })
  res.json({ item })
})

router.post('/news', (req, res) => {
  const judul = String(req.body.judul || '').trim()
  const kategori = String(req.body.kategori || 'Pemerintahan').trim()
  const ringkasan = String(req.body.ringkasan || '').trim()
  const konten = String(req.body.konten || ringkasan).trim()
  const badge_visual = String(req.body.badge_visual || kategori.toUpperCase()).trim()
  const caption_visual = String(req.body.caption_visual || 'Ilustrasi / Foto Kegiatan Utama Desa Sukamaju').trim()
  const tanggal = String(req.body.tanggal || new Date().toISOString().slice(0, 10)).trim()
  const featured = req.body.featured === true || req.body.featured === 1 || req.body.featured === '1' ? 1 : 0
  const aktif = req.body.aktif === false || req.body.aktif === 0 || req.body.aktif === '0' ? 0 : 1

  if (!judul || !ringkasan) return res.status(400).json({ error: 'Judul dan ringkasan berita wajib diisi.' })

  const maxUrutan = db.prepare('SELECT COALESCE(MAX(urutan), 0) AS m FROM news').get().m
  const result = db
    .prepare(`
      INSERT INTO news (judul, kategori, ringkasan, konten, badge_visual, caption_visual, tanggal, featured, urutan, aktif)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(judul, kategori, ringkasan, konten, badge_visual, caption_visual, tanggal, featured, maxUrutan + 1, aktif)
  const item = db.prepare('SELECT * FROM news WHERE id = ?').get(result.lastInsertRowid)
  res.status(201).json({ message: 'Berita berhasil dipublikasikan.', item })
})

router.put('/news/:id', (req, res) => {
  const id = Number(req.params.id)
  const existing = db.prepare('SELECT * FROM news WHERE id = ?').get(id)
  if (!existing) return res.status(404).json({ error: 'Berita tidak ditemukan.' })

  const judul = String(req.body.judul ?? existing.judul).trim()
  const kategori = String(req.body.kategori ?? existing.kategori).trim()
  const ringkasan = String(req.body.ringkasan ?? existing.ringkasan).trim()
  const konten = String(req.body.konten ?? existing.konten).trim()
  const badge_visual = String(req.body.badge_visual ?? existing.badge_visual).trim()
  const caption_visual = String(req.body.caption_visual ?? existing.caption_visual).trim()
  const tanggal = String(req.body.tanggal ?? existing.tanggal).trim()
  const featured = req.body.featured === undefined ? existing.featured : (req.body.featured === true || req.body.featured === 1 || req.body.featured === '1' ? 1 : 0)
  const aktif = req.body.aktif === undefined ? existing.aktif : (req.body.aktif === false || req.body.aktif === 0 || req.body.aktif === '0' ? 0 : 1)

  db.prepare(`
    UPDATE news
    SET judul = ?, kategori = ?, ringkasan = ?, konten = ?, badge_visual = ?, caption_visual = ?,
        tanggal = ?, featured = ?, aktif = ?, updated_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(judul, kategori, ringkasan, konten, badge_visual, caption_visual, tanggal, featured, aktif, id)
  const item = db.prepare('SELECT * FROM news WHERE id = ?').get(id)
  res.json({ message: 'Berita berhasil diperbarui.', item })
})

router.delete('/news/:id', (req, res) => {
  const info = db.prepare('DELETE FROM news WHERE id = ?').run(Number(req.params.id))
  if (!info.changes) return res.status(404).json({ error: 'Berita tidak ditemukan.' })
  res.json({ message: 'Berita berhasil dihapus.' })
})

// =========================================================
// CITIZEN ACCOUNT VERIFICATION (AKUN WARGA)
// =========================================================
router.get('/users', (req, res) => {
  const status = String(req.query.status || '').trim()
  const clauses = ["role = 'warga'"]
  const params = []
  if (status && status !== 'Semua') {
    clauses.push('status_akun = ?')
    params.push(status)
  }
  const rows = db
    .prepare(`
      SELECT u.id, u.nik, u.nama, u.no_hp, u.rt_rw, u.alamat, u.ktp_file,
             u.status_akun, u.alasan_tolak, u.created_at,
             CASE WHEN r.id IS NOT NULL THEN 1 ELSE 0 END AS nik_cocok_penduduk
      FROM users u
      LEFT JOIN residents r ON r.nik = u.nik
      WHERE ${clauses.join(' AND ')}
      ORDER BY CASE u.status_akun WHEN 'Menunggu Verifikasi' THEN 0 WHEN 'Aktif' THEN 1 ELSE 2 END, u.id DESC
    `)
    .all(...params)

  res.json({
    items: rows.map((r) => ({ ...r, nik_cocok_penduduk: Boolean(r.nik_cocok_penduduk) }))
  })
})

router.put('/users/:id/verify', (req, res) => {
  const id = Number(req.params.id)
  const status_akun = req.body.status_akun
  const alasan_tolak = String(req.body.alasan_tolak || '').trim()

  if (!['Aktif', 'Ditolak', 'Menunggu Verifikasi'].includes(status_akun)) {
    return res.status(400).json({ error: 'Status akun tidak valid.' })
  }
  if (status_akun === 'Ditolak' && !alasan_tolak) {
    return res.status(400).json({ error: 'Alasan penolakan wajib diisi.' })
  }

  const info = db
    .prepare("UPDATE users SET status_akun = ?, alasan_tolak = ?, updated_at = datetime('now', 'localtime') WHERE id = ? AND role = 'warga'")
    .run(status_akun, status_akun === 'Ditolak' ? alasan_tolak : '', id)

  if (!info.changes) return res.status(404).json({ error: 'Akun warga tidak ditemukan.' })
  res.json({ message: `Status akun warga diperbarui menjadi ${status_akun}.` })
})

router.delete('/users/:id', (req, res) => {
  const info = db.prepare("DELETE FROM users WHERE id = ? AND role = 'warga'").run(Number(req.params.id))
  if (!info.changes) return res.status(404).json({ error: 'Akun warga tidak ditemukan.' })
  res.json({ message: 'Akun warga berhasil dihapus.' })
})

export default router
