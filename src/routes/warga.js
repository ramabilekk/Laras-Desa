import express from 'express'
import bcrypt from 'bcryptjs'
import { db } from '../db.js'
import { requireAuth } from '../auth.js'

const router = express.Router()

router.use(requireAuth(['warga']))

router.get('/dashboard', (req, res) => {
  const nik = req.user.nik
  const submissions = db
    .prepare('SELECT * FROM submissions WHERE nik = ? ORDER BY tanggal_pengajuan DESC, id DESC')
    .all(nik)
    .map((row) => ({
      ...row,
      berkas_files: JSON.parse(row.berkas_files || '[]')
    }))

  const stats = {
    total: submissions.length,
    diproses: submissions.filter((s) => s.status === 'Diproses').length,
    disetujui: submissions.filter((s) => s.status === 'Disetujui').length,
    ditolak: submissions.filter((s) => s.status === 'Ditolak').length
  }

  const resident = db.prepare('SELECT * FROM residents WHERE nik = ?').get(nik)

  res.json({
    user: req.user,
    resident,
    stats,
    submissions
  })
})

router.put('/profile', (req, res) => {
  const nama = String(req.body.nama || '').trim()
  const no_hp = String(req.body.no_hp || '').trim()
  const rt_rw = String(req.body.rt_rw || '').trim()
  const alamat = String(req.body.alamat || '').trim()
  const newPassword = String(req.body.new_password || '')

  if (nama.length < 3) {
    return res.status(400).json({ error: 'Nama lengkap minimal 3 karakter.' })
  }

  if (newPassword) {
    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Password baru minimal 6 karakter.' })
    }
    const hash = bcrypt.hashSync(newPassword, 10)
    db.prepare(`
      UPDATE users
      SET nama = ?, no_hp = ?, rt_rw = ?, alamat = ?, password_hash = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(nama, no_hp, rt_rw, alamat, hash, req.user.id)
  } else {
    db.prepare(`
      UPDATE users
      SET nama = ?, no_hp = ?, rt_rw = ?, alamat = ?, updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(nama, no_hp, rt_rw, alamat, req.user.id)
  }

  const updated = db
    .prepare('SELECT id, role, username, nik, nama, no_hp, rt_rw, alamat, status_akun FROM users WHERE id = ?')
    .get(req.user.id)
  res.json({ message: 'Profil warga berhasil diperbarui.', user: updated })
})

export default router
