import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = path.resolve(__dirname, '..')
const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'larasdesa-data')
  : path.join(ROOT_DIR, 'data')
const DB_PATH = path.join(DATA_DIR, 'larasdesa.db')

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
}

export const db = new DatabaseSync(DB_PATH)

db.exec('PRAGMA foreign_keys = ON;')
try {
  db.exec('PRAGMA journal_mode = WAL;')
} catch {
  // Fallback safely on filesystems that disallow WAL
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL CHECK (role IN ('admin', 'warga')),
      username TEXT UNIQUE,
      nik TEXT UNIQUE,
      nama TEXT NOT NULL,
      no_hp TEXT DEFAULT '',
      rt_rw TEXT DEFAULT '',
      alamat TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      ktp_file TEXT DEFAULT '',
      status_akun TEXT NOT NULL DEFAULT 'Menunggu Verifikasi'
        CHECK (status_akun IN ('Menunggu Verifikasi', 'Aktif', 'Ditolak')),
      alasan_tolak TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS residents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nik TEXT UNIQUE NOT NULL,
      no_kk TEXT DEFAULT '',
      nama TEXT NOT NULL,
      jenis_kelamin TEXT NOT NULL DEFAULT 'L' CHECK (jenis_kelamin IN ('L', 'P')),
      tempat_lahir TEXT DEFAULT 'Bandung',
      tanggal_lahir TEXT DEFAULT '',
      rt_rw TEXT NOT NULL,
      dusun TEXT DEFAULT 'Dusun I',
      alamat TEXT NOT NULL,
      no_hp TEXT DEFAULT '',
      pekerjaan TEXT DEFAULT 'Wiraswasta',
      status_kependudukan TEXT NOT NULL DEFAULT 'Aktif'
        CHECK (status_kependudukan IN ('Aktif', 'Pindah', 'Meninggal')),
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode TEXT UNIQUE NOT NULL,
      nama TEXT NOT NULL,
      deskripsi TEXT NOT NULL,
      estimasi TEXT NOT NULL DEFAULT '1 Hari Kerja',
      persyaratan TEXT NOT NULL,
      kode_klasifikasi TEXT NOT NULL DEFAULT '470',
      template_isi TEXT NOT NULL DEFAULT '',
      aktif INTEGER NOT NULL DEFAULT 1,
      populer INTEGER NOT NULL DEFAULT 0,
      urutan INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kode_tiket TEXT UNIQUE NOT NULL,
      nomor_surat TEXT DEFAULT '',
      nik TEXT NOT NULL,
      nama_pemohon TEXT NOT NULL,
      no_hp TEXT NOT NULL,
      rt_rw TEXT NOT NULL,
      alamat TEXT NOT NULL,
      service_id INTEGER NOT NULL,
      jenis_surat_nama TEXT NOT NULL,
      keperluan TEXT DEFAULT '',
      berkas_files TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'Diproses'
        CHECK (status IN ('Diproses', 'Disetujui', 'Ditolak')),
      catatan_admin TEXT DEFAULT '',
      approved_by TEXT DEFAULT '',
      approved_at TEXT DEFAULT '',
      tanggal_pengajuan TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS news (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      judul TEXT NOT NULL,
      kategori TEXT NOT NULL DEFAULT 'Pemerintahan',
      ringkasan TEXT NOT NULL,
      konten TEXT NOT NULL,
      badge_visual TEXT DEFAULT 'DESA SUKAMAJU',
      caption_visual TEXT DEFAULT 'Ilustrasi / Foto Kegiatan Utama Desa Sukamaju',
      tanggal TEXT NOT NULL,
      featured INTEGER NOT NULL DEFAULT 0,
      urutan INTEGER NOT NULL DEFAULT 1,
      aktif INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS village_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_submissions_nik ON submissions(nik);
    CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);
    CREATE INDEX IF NOT EXISTS idx_submissions_tanggal ON submissions(tanggal_pengajuan);
    CREATE INDEX IF NOT EXISTS idx_residents_rt_rw ON residents(rt_rw);
  `)
}

export function getSettingsMap() {
  const rows = db.prepare('SELECT key, value FROM village_settings').all()
  const map = {}
  for (const row of rows) {
    map[row.key] = row.value
  }
  return map
}

export function romanMonth(dateStr) {
  const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']
  const d = dateStr ? new Date(dateStr) : new Date()
  const m = Number.isNaN(d.getTime()) ? new Date().getMonth() : d.getMonth()
  return romans[m] || 'XII'
}

export function generateTicketCode(dateStr) {
  const cleanDate = (dateStr || new Date().toISOString().slice(0, 10)).replace(/-/g, '')
  const prefix = `LRD-${cleanDate}-`
  const row = db
    .prepare('SELECT kode_tiket FROM submissions WHERE kode_tiket LIKE ? ORDER BY kode_tiket DESC LIMIT 1')
    .get(`${prefix}%`)
  let seq = 1
  if (row?.kode_tiket) {
    const parts = row.kode_tiket.split('-')
    const lastNum = Number.parseInt(parts[2], 10)
    if (!Number.isNaN(lastNum)) seq = lastNum + 1
  }
  return `${prefix}${String(seq).padStart(4, '0')}`
}

export function generateOfficialLetterNumber(kodeKlasifikasi = '470', dateStr = '') {
  const d = dateStr ? new Date(dateStr) : new Date()
  const year = Number.isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear()
  const roman = romanMonth(dateStr)
  const countRow = db
    .prepare("SELECT COUNT(*) AS total FROM submissions WHERE nomor_surat != '' AND nomor_surat IS NOT NULL")
    .get()
  const nextNum = (countRow?.total || 0) + 1
  return `${kodeKlasifikasi}/${String(nextNum).padStart(3, '0')}/DS-SKM/${roman}/${year}`
}
