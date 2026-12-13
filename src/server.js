import express from 'express'
import cookieParser from 'cookie-parser'
import helmet from 'helmet'
import compression from 'compression'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { seedIfEmpty } from './seed.js'
import publicRouter from './routes/public.js'
import authRouter from './routes/auth.js'
import wargaRouter from './routes/warga.js'
import adminRouter from './routes/admin.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT_DIR = path.resolve(__dirname, '..')
const PUBLIC_DIR = path.join(ROOT_DIR, 'public')
const UPLOADS_DIR = process.env.VERCEL
  ? path.join('/tmp', 'larasdesa-uploads')
  : path.join(ROOT_DIR, 'uploads')
const NODE_MODULES_DIR = path.join(ROOT_DIR, 'node_modules')

seedIfEmpty()

const app = express()
app.set('trust proxy', 1)
const PORT = Number(process.env.PORT || 3000)

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  })
)
app.use(compression())
app.use(cookieParser())
app.use(express.json({ limit: '2mb' }))
app.use(express.urlencoded({ extended: true, limit: '2mb' }))

// Uploaded attachments
app.use('/uploads', express.static(UPLOADS_DIR))

// API routes
app.use('/api/auth', authRouter)
app.use('/api/warga', wargaRouter)
app.use('/api/admin', adminRouter)
app.use('/api', publicRouter)

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'LarasDesa', desa: 'Desa Sukamaju', timestamp: new Date().toISOString() })
})

// Frontend static files (serves public/ including public/vendor/ on both local & Vercel)
app.use(express.static(PUBLIC_DIR))

// Local fallback vendor mounts directly from node_modules if public/vendor wasn't built yet
app.use('/vendor/bootstrap6', express.static(path.join(NODE_MODULES_DIR, 'bootstrap/dist')))
app.use('/vendor/adminlte', express.static(path.join(NODE_MODULES_DIR, 'admin-lte/dist')))
app.use('/vendor/bootstrap5', express.static(path.join(NODE_MODULES_DIR, 'bootstrap5/dist')))
app.use('/vendor/icons', express.static(path.join(NODE_MODULES_DIR, 'bootstrap-icons/font')))
app.use('/vendor/chartjs', express.static(path.join(NODE_MODULES_DIR, 'chart.js/dist')))

// Root fallback
app.get('/', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'))
})

// API 404 handler
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint API tidak ditemukan.' })
})

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`LarasDesa Desa Sukamaju server running at http://localhost:${PORT}`)
  })
}

export default app
