import express from 'express'
import bcrypt from 'bcryptjs'
import { db } from '../db.js'
import { attachOptionalUser, clearAuthCookie, setAuthCookie, signToken } from '../auth.js'
import { uploadBerkas } from './public.js'

const router = express.Router()

router.post('/login', (req, res) => {
  const identifier = String(req.body.identifier || req.body.nik || req.body.username || '').trim()
  const password = String(req.body.password || '')

  if (!identifier || !password) {
    return res.status(400).json({ error: 'NIK/Username dan Password wajib diisi.' })
  }

  const user = db
    .prepare('SELECT * FROM users WHERE nik = ? OR LOWER(username) = LOWER(?)')
    .get(identifier, identifier)

  if (!user) {
    return res.status(401).json({ error: 'NIK / Username atau password tidak ditemukan.' })
  }

  const valid = bcrypt.compareSync(password, user.password_hash)
  if (!valid) {
    return res.status(401).json({ error: 'Password yang Anda masukkan salah.' })
  }

  if (user.status_akun === 'Menunggu Verifikasi') {
    return res.status(403).json({
      error: 'Akun warga Anda sedang menunggu verifikasi Perangkat Desa Sukamaju. Silakan coba kembali setelah disetujui.',
      status_akun: user.status_akun
    })
  }

  if (user.status_akun === 'Ditolak') {
    return res.status(403).json({
      error: `Pendaftaran akun ditolak: ${user.alasan_tolak || 'Data KTP tidak sesuai data kependudukan desa.'}`,
      status_akun: user.status_akun
    })
  }

  const token = signToken(user)
  setAuthCookie(res, token)

  res.json({
    message: 'Login berhasil!',
    redirect: user.role === 'admin' ? '/admin/index.html' : '/warga/dashboard.html',
    user: {
      id: user.id,
      role: user.role,
      username: user.username,
      nik: user.nik,
      nama: user.nama,
      no_hp: user.no_hp,
      rt_rw: user.rt_rw,
      alamat: user.alamat,
      status_akun: user.status_akun
    }
  })
})

router.post('/register', (req, res) => {
  uploadBerkas.single('ktp')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Gagal mengunggah foto KTP.' })
    }

    const nik = String(req.body.nik || '').replace(/\D/g, '')
    const nama = String(req.body.nama || '').trim()
    const no_hp = String(req.body.no_hp || '').trim()
    const rt_rw = String(req.body.rt_rw || '').trim()
    const alamat = String(req.body.alamat || '').trim()
    const password = String(req.body.password || '')

    if (nik.length !== 16) {
      return res.status(400).json({ error: 'NIK harus terdiri dari tepat 16 digit angka.' })
    }
    if (nama.length < 3) {
      return res.status(400).json({ error: 'Nama lengkap minimal 3 karakter.' })
    }
    if (!no_hp || no_hp.replace(/\D/g, '').length < 10) {
      return res.status(400).json({ error: 'Nomor WhatsApp aktif minimal 10 digit.' })
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password minimal 6 karakter.' })
    }

    const exists = db.prepare('SELECT id FROM users WHERE nik = ?').get(nik)
    if (exists) {
      return res.status(409).json({ error: 'NIK ini sudah terdaftar. Silakan masuk melalui halaman Login.' })
    }

    const residentMatch = db.prepare('SELECT id, rt_rw, alamat FROM residents WHERE nik = ?').get(nik)
    const password_hash = bcrypt.hashSync(password, 10)
    const ktp_file = req.file ? `/uploads/${req.file.filename}` : ''

    db.prepare(`
      INSERT INTO users (role, nik, nama, no_hp, rt_rw, alamat, password_hash, ktp_file, status_akun)
      VALUES ('warga', ?, ?, ?, ?, ?, ?, ?, 'Menunggu Verifikasi')
    `).run(
      nik,
      nama,
      no_hp,
      rt_rw || residentMatch?.rt_rw || 'RT 01 / RW 01 (Dusun I)',
      alamat || residentMatch?.alamat || 'Desa Sukamaju',
      password_hash,
      ktp_file
    )

    res.status(201).json({
      message: 'Pendaftaran berhasil! Akun Anda berstatus Menunggu Verifikasi oleh Perangkat Desa Sukamaju.',
      nik_matched_resident: Boolean(residentMatch)
    })
  })
})

router.post('/logout', (_req, res) => {
  clearAuthCookie(res)
  res.json({ message: 'Berhasil keluar dari sistem.' })
})

router.get('/me', attachOptionalUser, (req, res) => {
  if (!req.user) {
    return res.json({ authenticated: false, user: null })
  }
  const resident = req.user.nik
    ? db.prepare('SELECT * FROM residents WHERE nik = ?').get(req.user.nik)
    : null
  res.json({ authenticated: true, user: req.user, resident })
})

export default router
