import jwt from 'jsonwebtoken'
import { db } from './db.js'

const JWT_SECRET = process.env.LARASDESA_JWT_SECRET || 'larasdesa-sukamaju-jwt-secret-2026'
export const COOKIE_NAME = 'larasdesa_token'

export function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      nik: user.nik || null,
      username: user.username || null,
      nama: user.nama
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  )
}

export function extractUserFromRequest(req) {
  let token = req.cookies?.[COOKIE_NAME]
  if (!token) {
    const authHeader = req.headers.authorization || ''
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim()
    }
  }
  if (!token) return null

  try {
    const decoded = jwt.verify(token, JWT_SECRET)
    const user = db
      .prepare('SELECT id, role, username, nik, nama, no_hp, rt_rw, alamat, status_akun FROM users WHERE id = ?')
      .get(decoded.id)
    if (!user || user.status_akun !== 'Aktif') return null
    return user
  } catch {
    return null
  }
}

export function attachOptionalUser(req, _res, next) {
  req.user = extractUserFromRequest(req)
  next()
}

export function requireAuth(roles = []) {
  return (req, res, next) => {
    const user = extractUserFromRequest(req)
    if (!user) {
      return res.status(401).json({ error: 'Silakan login terlebih dahulu.' })
    }
    if (roles.length > 0 && !roles.includes(user.role)) {
      return res.status(403).json({ error: 'Anda tidak memiliki izin mengakses resource ini.' })
    }
    req.user = user
    next()
  }
}

export function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production'),
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/'
  })
}

export function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' })
}
