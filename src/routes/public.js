import express from 'express'
import multer from 'multer'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { db, generateTicketCode, getSettingsMap } from '../db.js'
import { attachOptionalUser } from '../auth.js'
import { buildVerifyUrl, generateQrDataUrl, renderLetterBodyText, streamOfficialLetterPdf } from '../pdf.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const UPLOADS_DIR = process.env.VERCEL
  ? path.join('/tmp', 'larasdesa-uploads')
  : path.resolve(__dirname, '../../uploads')

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true })
}

const allowedExts = new Set(['.pdf', '.jpg', '.jpeg', '.png'])
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase()
    const safeExt = allowedExts.has(ext) ? ext : '.bin'
    cb(null, `berkas-${Date.now()}-${Math.round(Math.random() * 1e6)}${safeExt}`)
  }
})

export const uploadBerkas = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase()
    if (!allowedExts.has(ext)) {
      return cb(new Error('Format berkas hanya boleh PDF, JPG, atau PNG (maks. 2 MB).'))
    }
    cb(null, true)
  }
})

function maskName(name = '') {
  return String(name)
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => {
      if (part.length <= 2) return `${part[0] || '*'}*`
      return `${part.slice(0, 2)}${'*'.repeat(Math.min(part.length - 2, 5))}`
    })
    .join(' ')
}

function parseServiceRow(row) {
  if (!row) return null
  const persyaratanList = String(row.persyaratan || '')
    .split(/\r?\n|\|/)
    .map((s) => s.replace(/^[✓•\-0-9.\s]+/, '').trim())
    .filter(Boolean)
  return {
    ...row,
    aktif: Boolean(row.aktif),
    populer: Boolean(row.populer),
    persyaratan_list: persyaratanList
  }
}

const router = express.Router()

router.get('/public/summary', (_req, res) => {
  const settings = getSettingsMap()
  const popularServices = db
    .prepare('SELECT * FROM services WHERE aktif = 1 ORDER BY populer DESC, urutan ASC, id ASC LIMIT 4')
    .all()
    .map(parseServiceRow)

  const featuredNews = db
    .prepare('SELECT * FROM news WHERE aktif = 1 AND featured = 1 ORDER BY urutan ASC, tanggal DESC LIMIT 6')
    .all()

  const archiveNews = db
    .prepare('SELECT * FROM news WHERE aktif = 1 AND featured = 0 ORDER BY tanggal DESC, id DESC LIMIT 6')
    .all()

  const residentCount = db
    .prepare("SELECT COUNT(*) AS count FROM residents WHERE status_kependudukan = 'Aktif'")
    .get().count
  const activeServicesCount = db.prepare('SELECT COUNT(*) AS count FROM services WHERE aktif = 1').get().count
  const approvedCount = db
    .prepare("SELECT COUNT(*) AS count FROM submissions WHERE status = 'Disetujui'")
    .get().count

  res.json({
    settings,
    stats: {
      total_warga_tercatat: residentCount,
      total_warga_desa: Math.max(Number(settings.total_warga_basis || 1248), residentCount),
      layanan_aktif: activeServicesCount,
      surat_disetujui: approvedCount
    },
    popular_services: popularServices,
    featured_news: featuredNews,
    archive_news: archiveNews
  })
})

router.get('/services', (req, res) => {
  const q = String(req.query.q || '').trim()
  let rows
  if (q) {
    const like = `%${q}%`
    rows = db
      .prepare(
        'SELECT * FROM services WHERE aktif = 1 AND (nama LIKE ? OR kode LIKE ? OR deskripsi LIKE ? OR persyaratan LIKE ?) ORDER BY urutan ASC, id ASC'
      )
      .all(like, like, like, like)
  } else {
    rows = db.prepare('SELECT * FROM services WHERE aktif = 1 ORDER BY urutan ASC, id ASC').all()
  }
  res.json({ items: rows.map(parseServiceRow) })
})

router.get('/news', (req, res) => {
  const kategori = String(req.query.kategori || '').trim()
  const q = String(req.query.q || '').trim()

  const clauses = ['aktif = 1']
  const params = []
  if (kategori && kategori !== 'Semua') {
    clauses.push('kategori = ?')
    params.push(kategori)
  }
  if (q) {
    clauses.push('(judul LIKE ? OR ringkasan LIKE ? OR konten LIKE ?)')
    const like = `%${q}%`
    params.push(like, like, like)
  }

  const all = db
    .prepare(`SELECT * FROM news WHERE ${clauses.join(' AND ')} ORDER BY featured DESC, urutan ASC, tanggal DESC`)
    .all(...params)

  res.json({
    featured: all.filter((n) => n.featured === 1),
    archive: all.filter((n) => n.featured === 0),
    items: all
  })
})

router.get('/news/:id', (req, res) => {
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID berita tidak valid.' })
  const item = db.prepare('SELECT * FROM news WHERE id = ? AND aktif = 1').get(id)
  if (!item) return res.status(404).json({ error: 'Berita tidak ditemukan.' })
  res.json({ item })
})

router.post('/submissions', attachOptionalUser, (req, res) => {
  uploadBerkas.array('berkas', 5)(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Gagal mengunggah berkas.' })
    }

    try {
      const nik = String(req.body.nik || '').replace(/\D/g, '')
      const nama_pemohon = String(req.body.nama_pemohon || req.body.nama || '').trim()
      const no_hp = String(req.body.no_hp || '').trim()
      const rt_rw = String(req.body.rt_rw || '').trim()
      const alamat = String(req.body.alamat || '').trim()
      const service_id = Number(req.body.service_id)
      const keperluan = String(req.body.keperluan || '').trim()

      if (nik.length !== 16) {
        return res.status(400).json({ error: 'NIK wajib terdiri dari tepat 16 digit angka.' })
      }
      if (nama_pemohon.length < 3) {
        return res.status(400).json({ error: 'Nama lengkap minimal 3 karakter.' })
      }
      if (!no_hp || no_hp.replace(/\D/g, '').length < 10) {
        return res.status(400).json({ error: 'Nomor HP / WhatsApp aktif minimal 10 digit.' })
      }
      if (!rt_rw) {
        return res.status(400).json({ error: 'Silakan pilih wilayah RT / RW.' })
      }
      if (alamat.length < 5) {
        return res.status(400).json({ error: 'Alamat lengkap wajib diisi.' })
      }
      if (!Number.isInteger(service_id)) {
        return res.status(400).json({ error: 'Silakan pilih jenis layanan surat.' })
      }

      const service = db.prepare('SELECT * FROM services WHERE id = ? AND aktif = 1').get(service_id)
      if (!service) {
        return res.status(404).json({ error: 'Jenis layanan surat tidak ditemukan atau tidak aktif.' })
      }

      const files = (req.files || []).map((f) => ({
        originalName: f.originalname,
        filename: f.filename,
        url: `/uploads/${f.filename}`,
        size: f.size,
        mimetype: f.mimetype
      }))

      const today = new Date().toISOString().slice(0, 10)
      const kode_tiket = generateTicketCode(today)

      const result = db
        .prepare(`
          INSERT INTO submissions (
            kode_tiket, nik, nama_pemohon, no_hp, rt_rw, alamat,
            service_id, jenis_surat_nama, keperluan, berkas_files,
            status, tanggal_pengajuan
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Diproses', ?)
        `)
        .run(
          kode_tiket,
          nik,
          nama_pemohon,
          no_hp,
          rt_rw,
          alamat,
          service.id,
          service.nama,
          keperluan || `Permohonan ${service.nama}`,
          JSON.stringify(files),
          today
        )

      const created = db.prepare('SELECT * FROM submissions WHERE id = ?').get(result.lastInsertRowid)
      res.status(201).json({
        message: 'Pengajuan surat berhasil dikirim!',
        submission: {
          ...created,
          berkas_files: files
        }
      })
    } catch (e) {
      res.status(500).json({ error: `Terjadi kesalahan saat menyimpan pengajuan: ${e.message}` })
    }
  })
})

router.get('/track', attachOptionalUser, (req, res) => {
  const query = String(req.query.q || req.query.kode || req.query.nik || '').trim()
  if (!query) {
    return res.status(400).json({ error: 'Masukkan Kode Tiket (LRD-...) atau NIK 16 digit.' })
  }

  const cleanNik = query.replace(/\D/g, '')
  let rows = []
  if (query.toUpperCase().startsWith('LRD-')) {
    rows = db.prepare('SELECT * FROM submissions WHERE UPPER(kode_tiket) = UPPER(?) ORDER BY id DESC').all(query)
  } else if (cleanNik.length === 16) {
    rows = db.prepare('SELECT * FROM submissions WHERE nik = ? ORDER BY tanggal_pengajuan DESC, id DESC').all(cleanNik)
  } else {
    rows = db
      .prepare('SELECT * FROM submissions WHERE UPPER(kode_tiket) LIKE UPPER(?) ORDER BY id DESC LIMIT 10')
      .all(`%${query}%`)
  }

  const isAdmin = req.user?.role === 'admin'
  const items = rows.map((row) => {
    const isOwner = req.user?.role === 'warga' && req.user.nik === row.nik
    const canSeePrivate = isAdmin || isOwner
    return {
      id: row.id,
      kode_tiket: row.kode_tiket,
      nomor_surat: row.nomor_surat || null,
      jenis_surat_nama: row.jenis_surat_nama,
      nama_pemohon: canSeePrivate ? row.nama_pemohon : maskName(row.nama_pemohon),
      nik_masked: canSeePrivate ? row.nik : `${row.nik.slice(0, 4)}********${row.nik.slice(-4)}`,
      rt_rw: row.rt_rw,
      tanggal_pengajuan: row.tanggal_pengajuan,
      status: row.status,
      catatan_admin: row.catatan_admin || '',
      approved_at: row.approved_at || '',
      updated_at: row.updated_at,
      can_download_pdf: canSeePrivate && row.status === 'Disetujui'
    }
  })

  res.json({ items, total: items.length })
})

router.get('/verify', (req, res) => {
  const ticket = String(req.query.ticket || req.query.kode || '').trim()
  const no = String(req.query.no || '').trim()

  if (!ticket && !no) {
    return res.status(400).json({ valid: false, error: 'Parameter kode tiket atau nomor surat diperlukan.' })
  }

  let row = null
  if (ticket && no) {
    row = db
      .prepare('SELECT * FROM submissions WHERE UPPER(kode_tiket) = UPPER(?) AND UPPER(nomor_surat) = UPPER(?)')
      .get(ticket, no)
  } else if (ticket) {
    row = db.prepare('SELECT * FROM submissions WHERE UPPER(kode_tiket) = UPPER(?)').get(ticket)
  } else {
    row = db.prepare('SELECT * FROM submissions WHERE UPPER(nomor_surat) = UPPER(?)').get(no)
  }

  if (!row || row.status !== 'Disetujui') {
    return res.json({
      valid: false,
      status_label: row ? `SURAT BELUM DISETUJUI (${row.status.toUpperCase()})` : 'DOKUMEN TIDAK DITEMUKAN',
      message: row
        ? 'Kode tiket terdaftar tetapi surat belum berstatus Disetujui oleh Kepala Desa.'
        : 'Nomor surat atau kode tiket tidak tercatat dalam sistem resmi Pemerintah Desa Sukamaju.'
    })
  }

  const settings = getSettingsMap()
  res.json({
    valid: true,
    status_label: 'DOKUMEN SAH TERCATAT',
    document: {
      kode_tiket: row.kode_tiket,
      nomor_surat: row.nomor_surat,
      jenis_surat_nama: row.jenis_surat_nama,
      nama_pemohon_masked: maskName(row.nama_pemohon),
      nik_masked: `${row.nik.slice(0, 4)}********${row.nik.slice(-4)}`,
      tanggal_pengajuan: row.tanggal_pengajuan,
      approved_at: row.approved_at || row.updated_at,
      approved_by: row.approved_by || settings.nama_kades || 'Kepala Desa Sukamaju',
      instansi: `Pemerintah ${settings.nama_desa || 'Desa Sukamaju'}, ${settings.kecamatan || 'Kec. Bojong'}, ${settings.kabupaten || 'Kab. Bandung'}`
    }
  })
})

router.get('/submissions/:id/preview', attachOptionalUser, async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Silakan login terlebih dahulu untuk melihat pratinjau surat.' })
  }
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID tidak valid.' })

  const submission = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id)
  if (!submission) return res.status(404).json({ error: 'Pengajuan tidak ditemukan.' })

  const isOwner = req.user.role === 'warga' && req.user.nik === submission.nik
  if (req.user.role !== 'admin' && !isOwner) {
    return res.status(403).json({ error: 'Anda tidak berhak melihat surat milik warga lain.' })
  }
  if (req.user.role === 'warga' && submission.status !== 'Disetujui') {
    return res.status(400).json({ error: 'Surat hanya dapat diunduh setelah berstatus Disetujui.' })
  }

  const service = db.prepare('SELECT * FROM services WHERE id = ?').get(submission.service_id)
  const resident = db.prepare('SELECT * FROM residents WHERE nik = ?').get(submission.nik)
  const settings = getSettingsMap()
  const baseUrl = `${req.protocol}://${req.get('host')}`
  const verifyUrl = buildVerifyUrl(baseUrl, submission)
  const qrDataUrl = await generateQrDataUrl(verifyUrl)

  res.json({
    submission,
    service,
    resident,
    settings,
    body_text: renderLetterBodyText(submission, service),
    verify_url: verifyUrl,
    qr_data_url: qrDataUrl
  })
})

router.get('/submissions/:id/pdf', attachOptionalUser, async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Silakan login terlebih dahulu untuk mengunduh PDF surat.' })
  }
  const id = Number(req.params.id)
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID tidak valid.' })

  const submission = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id)
  if (!submission) return res.status(404).json({ error: 'Pengajuan tidak ditemukan.' })

  const isOwner = req.user.role === 'warga' && req.user.nik === submission.nik
  if (req.user.role !== 'admin' && !isOwner) {
    return res.status(403).json({ error: 'Anda tidak berhak mengunduh surat milik warga lain.' })
  }
  if (req.user.role === 'warga' && submission.status !== 'Disetujui') {
    return res.status(400).json({ error: 'PDF surat hanya tersedia setelah disetujui oleh Perangkat Desa.' })
  }

  const service = db.prepare('SELECT * FROM services WHERE id = ?').get(submission.service_id)
  const resident = db.prepare('SELECT * FROM residents WHERE nik = ?').get(submission.nik)
  const baseUrl = `${req.protocol}://${req.get('host')}`

  try {
    await streamOfficialLetterPdf(res, { submission, service, resident, baseUrl })
  } catch (e) {
    if (!res.headersSent) {
      res.status(500).json({ error: `Gagal membuat PDF: ${e.message}` })
    }
  }
})

export default router
