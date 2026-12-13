// Automated end-to-end API, Auth, SQLite, QR, and PDF verification for LarasDesa
import assert from 'node:assert/strict'

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099'

async function req(path, opts = {}, cookie = '') {
  const headers = { ...(opts.headers || {}) }
  if (cookie) headers.Cookie = cookie
  if (opts.body && typeof opts.body === 'object' && !(opts.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
    opts.body = JSON.stringify(opts.body)
  }
  const res = await fetch(`${BASE}${path}`, { ...opts, headers })
  const setCookie = res.headers.get('set-cookie') || ''
  const ct = res.headers.get('content-type') || ''
  const body = ct.includes('application/json') ? await res.json() : await res.arrayBuffer()
  return { status: res.status, body, cookie: setCookie.split(';')[0] || cookie, contentType: ct }
}

async function main() {
  // 1. Health & static HTML + compiled CSS + Figma SVGs
  const health = await req('/api/health')
  assert.equal(health.status, 200)
  assert.equal(health.body.ok, true)

  for (const asset of [
    '/index.html', '/layanan.html', '/berita.html', '/pengajuan.html',
    '/lacak.html', '/verify.html', '/login.html', '/register.html',
    '/warga/dashboard.html', '/admin/index.html', '/admin/warga.html',
    '/admin/pengajuan.html', '/admin/layanan.html', '/admin/berita.html',
    '/admin/akun-warga.html', '/assets/css/public.css', '/assets/css/admin-theme.css',
    '/assets/img/logo-desa.svg', '/assets/img/hero-balai-desa.svg', '/assets/img/video-panduan.svg',
    '/vendor/bootstrap6/js/bootstrap.bundle.min.js', '/vendor/adminlte/css/adminlte.min.css'
  ]) {
    const r = await req(asset)
    assert.equal(r.status, 200, `Expected 200 for ${asset}, got ${r.status}`)
    assert.ok(r.body.byteLength > 100, `Asset ${asset} is unexpectedly empty`)
  }
  console.log('[PASS] Static HTML, Bootstrap 6 CSS/JS, AdminLTE 4 CSS, and Figma SVGs served cleanly')

  // 2. Public summary, services, news
  const summary = await req('/api/public/summary')
  assert.equal(summary.status, 200)
  assert.equal(summary.body.popular_services.length, 4)
  assert.ok(summary.body.featured_news.length >= 4)

  const track = await req('/api/track?q=LRD-20261209-0001')
  assert.equal(track.status, 200)
  assert.equal(track.body.items.length, 1)
  assert.ok(track.body.items[0].nama_pemohon.includes('*'), 'Public track must mask citizen name')

  const verifyOk = await req('/api/verify?ticket=LRD-20261209-0001&no=470/001/DS-SKM/XII/2026')
  assert.equal(verifyOk.status, 200)
  assert.equal(verifyOk.body.valid, true)
  console.log('[PASS] Public summary, masked ticket tracking, and QR verification')

  // 3. Citizen pending login blocked, active login works, PDF download returns real %PDF binary
  const pendingLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { identifier: '3204120911780003', password: 'warga123' }
  })
  assert.equal(pendingLogin.status, 403)

  const wargaLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { identifier: '3204121506850001', password: 'warga123' }
  })
  assert.equal(wargaLogin.status, 200)
  const wargaCookie = wargaLogin.cookie

  const wargaDash = await req('/api/warga/dashboard', {}, wargaCookie)
  assert.equal(wargaDash.status, 200)
  assert.ok(wargaDash.body.submissions.length >= 1)
  const approvedId = wargaDash.body.submissions.find((s) => s.status === 'Disetujui').id

  const preview = await req(`/api/submissions/${approvedId}/preview`, {}, wargaCookie)
  assert.equal(preview.status, 200)
  assert.ok(preview.body.qr_data_url.startsWith('data:image/png;base64,'))

  const pdfRes = await req(`/api/submissions/${approvedId}/pdf`, {}, wargaCookie)
  assert.equal(pdfRes.status, 200)
  assert.ok(pdfRes.contentType.includes('application/pdf'))
  const pdfHead = new TextDecoder().decode(new Uint8Array(pdfRes.body.slice(0, 5)))
  assert.equal(pdfHead, '%PDF-', 'PDF must start with %PDF- signature')
  assert.ok(pdfRes.body.byteLength > 2000, 'PDF must contain full rendered document')
  console.log(`[PASS] Citizen auth, dashboard sync, QR preview, and official PDF binary (${pdfRes.body.byteLength} bytes)`)

  // 4. Admin login, dashboard KPI+charts, full submission lifecycle + cleanup
  const adminLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'admin.sukamaju', password: 'admin123' }
  })
  assert.equal(adminLogin.status, 200)
  const adminCookie = adminLogin.cookie

  const adminDash = await req('/api/admin/dashboard', {}, adminCookie)
  assert.equal(adminDash.status, 200)
  assert.ok(adminDash.body.charts.monthly_trend.length >= 4)
  assert.ok(adminDash.body.charts.service_distribution.length >= 4)

  // Public submission creation
  const fd = new FormData()
  fd.set('nik', '3204121506850001')
  fd.set('nama_pemohon', 'Hendra Wijaya')
  fd.set('no_hp', '0812-3456-7890')
  fd.set('rt_rw', 'RT 01 / RW 01 (Dusun I)')
  fd.set('alamat', 'Dusun I, Jl. Melati No. 12, Desa Sukamaju')
  fd.set('service_id', String(summary.body.popular_services[0].id))
  fd.set('keperluan', 'Uji E2E pengajuan surat otomatis')

  const createdSub = await req('/api/submissions', { method: 'POST', body: fd })
  assert.equal(createdSub.status, 201)
  const newId = createdSub.body.submission.id
  assert.ok(createdSub.body.submission.kode_tiket.startsWith('LRD-'))

  // Admin approves -> auto-generates official letter number & WhatsApp URL
  const approved = await req(
    `/api/admin/submissions/${newId}`,
    {
      method: 'PUT',
      body: { status: 'Disetujui', catatan_admin: 'Terverifikasi E2E' }
    },
    adminCookie
  )
  assert.equal(approved.status, 200)
  assert.ok(approved.body.item.nomor_surat.includes('/DS-SKM/'))
  assert.ok(approved.body.item.whatsapp_url.startsWith('https://wa.me/62'))

  // Cleanup test submission so demo DB stays clean
  const deleted = await req(`/api/admin/submissions/${newId}`, { method: 'DELETE' }, adminCookie)
  assert.equal(deleted.status, 200)

  // Check Admin Residents pagination, Services, News, Users
  const residentsPage1 = await req('/api/admin/residents?page=1&limit=5', {}, adminCookie)
  assert.equal(residentsPage1.status, 200)
  assert.equal(residentsPage1.body.items.length, 5)
  assert.equal(residentsPage1.body.pagination.total, 10)

  const usersQueue = await req('/api/admin/users', {}, adminCookie)
  assert.equal(usersQueue.status, 200)
  assert.ok(usersQueue.body.items.some((u) => u.status_akun === 'Menunggu Verifikasi' && u.nik_cocok_penduduk === true))

  console.log('[PASS] Admin dashboard, Chart.js datasets, submission approval + WA link, pagination, and citizen verification queue')
  console.log('ALL E2E CHECKS PASSED!')
}

main().catch((err) => {
  console.error('E2E FAILED:', err)
  process.exit(1)
})
