// Shared utilities, navbar, footer, and auth helpers for LarasDesa Public & Warga Portal

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function formatTanggalIndo(dateStr = '') {
  if (!dateStr) return '-'
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ]
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return dateStr
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`
}

export function formatTanggalSingkat(dateStr = '') {
  if (!dateStr) return '-'
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return dateStr
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`
}

export async function apiFetch(url, options = {}) {
  const isFormData = options.body instanceof FormData
  const headers = { ...(options.headers || {}) }
  if (!isFormData && options.body && typeof options.body === 'object') {
    headers['Content-Type'] = 'application/json'
    options.body = JSON.stringify(options.body)
  }
  const resp = await fetch(url, { credentials: 'same-origin', ...options, headers })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    throw new Error(data.error || `Permintaan gagal (${resp.status})`)
  }
  return data
}

export function renderStatusBadge(status = 'Diproses') {
  const map = {
    Diproses: 'ld-badge ld-badge--diproses',
    Disetujui: 'ld-badge ld-badge--disetujui',
    Aktif: 'ld-badge ld-badge--disetujui',
    Ditolak: 'ld-badge ld-badge--ditolak',
    Nonaktif: 'ld-badge ld-badge--ditolak',
    'Menunggu Verifikasi': 'ld-badge ld-badge--diproses'
  }
  const cls = map[status] || 'ld-badge ld-badge--diproses'
  return `<span class="${cls}">${escapeHtml(status)}</span>`
}

export async function getSessionUser() {
  try {
    const res = await apiFetch('/api/auth/me')
    return res.authenticated ? res.user : null
  } catch {
    return null
  }
}

export async function logoutAndRedirect(target = '/login.html') {
  try {
    await apiFetch('/api/auth/logout', { method: 'POST' })
  } finally {
    window.location.href = target
  }
}

export async function mountPublicChrome(activePage = 'beranda') {
  const user = await getSessionUser()
  const navSlot = document.getElementById('ld-public-navbar')
  const footerSlot = document.getElementById('ld-public-footer')

  if (navSlot) {
    const authDesktop = user
      ? `<div class="d-none lg:d-flex align-items-center gap-2">
          <a href="${user.role === 'admin' ? '/admin/index.html' : '/warga/dashboard.html'}" class="ld-btn-cream">
            <i class="bi bi-person-circle"></i> ${escapeHtml(user.role === 'admin' ? 'Panel Admin' : 'Dashboard Warga')}
          </a>
          <button type="button" id="ld-nav-logout" class="ld-btn-earth" style="padding:9px 14px;">Keluar</button>
        </div>`
      : `<a href="/login.html" class="ld-btn-cream d-none lg:d-inline-flex">Login</a>`

    const mobileAuthLabel = user
      ? `<a href="${user.role === 'admin' ? '/admin/index.html' : '/warga/dashboard.html'}" style="color:var(--ld-green-accent);text-decoration:none;font-weight:700;">Dashboard</a>`
      : `<a href="/login.html" style="color:var(--ld-green-accent);text-decoration:none;font-weight:700;">Login</a>`

    navSlot.innerHTML = `
      <header class="ld-navbar">
        <div class="ld-container">
          <div class="ld-navbar-inner">
            <a href="/index.html" class="ld-brand">
              <img src="/assets/img/logo-desa.svg" alt="Logo Desa Sukamaju" width="42" height="42">
              <div>
                <div class="ld-brand-title">Desa Sukamaju</div>
                <div class="ld-brand-sub">Pelayanan Administrasi Desa</div>
              </div>
            </a>

            <ul class="ld-nav-links" aria-label="Navigasi utama">
              <li><a href="/index.html" class="${activePage === 'beranda' ? 'active' : ''}">Beranda</a></li>
              <li><a href="/layanan.html" class="${activePage === 'layanan' ? 'active' : ''}">Layanan</a></li>
              <li><a href="/berita.html" class="${activePage === 'berita' ? 'active' : ''}">Berita</a></li>
              <li><a href="/lacak.html" class="${activePage === 'lacak' ? 'active' : ''}">Lacak Surat</a></li>
              <li><a href="/index.html#kontak">Kontak</a></li>
            </ul>

            <div class="d-flex align-items-center gap-2">
              ${authDesktop}
              <div class="ld-mobile-toggle" role="group" aria-label="Menu mobile">
                ${mobileAuthLabel}
                <span aria-hidden="true">|</span>
                <button type="button" id="ld-mobile-menu-btn" aria-expanded="false" aria-controls="ld-mobile-menu" style="background:transparent;border:0;color:inherit;padding:0;font-size:1.1rem;cursor:pointer;" aria-label="Buka menu navigasi">
                  <i class="bi bi-list"></i>
                </button>
              </div>
            </div>
          </div>
        </div>
        <div id="ld-mobile-menu" class="ld-mobile-drawer d-none">
          <div class="ld-container d-flex flex-column gap-1">
            <a href="/index.html" class="${activePage === 'beranda' ? 'active' : ''}">Beranda</a>
            <a href="/layanan.html" class="${activePage === 'layanan' ? 'active' : ''}">Layanan</a>
            <a href="/berita.html" class="${activePage === 'berita' ? 'active' : ''}">Berita & Pengumuman</a>
            <a href="/pengajuan.html" class="${activePage === 'pengajuan' ? 'active' : ''}">Ajukan Surat Online</a>
            <a href="/lacak.html" class="${activePage === 'lacak' ? 'active' : ''}">Lacak Status Surat</a>
            <a href="/verify.html" class="${activePage === 'verify' ? 'active' : ''}">Verifikasi QR Surat</a>
            <a href="/index.html#kontak">Kontak Balai Desa</a>
            ${
              user
                ? `<button type="button" id="ld-mobile-logout" class="ld-btn-earth mt-2">Keluar (${escapeHtml(user.nama)})</button>`
                : `<a href="/login.html" class="ld-btn-cream mt-2">Login / Masuk Akun</a>`
            }
          </div>
        </div>
      </header>
    `

    const menuBtn = document.getElementById('ld-mobile-menu-btn')
    const menuEl = document.getElementById('ld-mobile-menu')
    if (menuBtn && menuEl) {
      menuBtn.addEventListener('click', () => {
        const isHidden = menuEl.classList.toggle('d-none')
        menuBtn.setAttribute('aria-expanded', String(!isHidden))
      })
    }

    document.getElementById('ld-nav-logout')?.addEventListener('click', () => logoutAndRedirect('/index.html'))
    document.getElementById('ld-mobile-logout')?.addEventListener('click', () => logoutAndRedirect('/index.html'))
  }

  if (footerSlot) {
    footerSlot.innerHTML = `
      <footer id="kontak" class="ld-footer">
        <div class="ld-container">
          <div class="ld-footer-grid">
            <div>
              <h3 class="ld-footer-heading">Pemerintah Desa Sukamaju</h3>
              <p class="ld-footer-text">
                Jl. Raya Sukamaju No. 01, Kec. Bojong, Kab. Bandung, Jawa Barat 40288.<br>
                Portal pelayanan surat warga yang ramah dan transparan.
              </p>
            </div>
            <div>
              <h3 class="ld-footer-heading">Jam Pelayanan Balai Desa</h3>
              <p class="ld-footer-text">
                Senin – Kamis: 08.00 – 15.00 WIB<br>
                Jumat: 08.00 – 11.30 WIB<br>
                Pengajuan Online: 24 Jam
              </p>
            </div>
            <div>
              <h3 class="ld-footer-heading">Kontak Resmi</h3>
              <p class="ld-footer-text">
                Telp: (022) 594-1208<br>
                WhatsApp: 0812-2000-4501<br>
                Email: pelayanan@desasukamaju.desa.id
              </p>
              <div class="d-flex flex-wrap gap-3 mt-2" style="font-size:0.8125rem;">
                <a href="/lacak.html" style="color:var(--ld-green-accent);font-weight:600;">Lacak Tiket Surat</a>
                <a href="/verify.html" style="color:var(--ld-green-accent);font-weight:600;">Verifikasi QR Code</a>
                <a href="/login.html" style="color:var(--ld-green-accent);font-weight:600;">Login Perangkat / Warga</a>
              </div>
            </div>
          </div>
          <p class="ld-footer-copy">
            © 2026 Pemerintah Desa Sukamaju — Sistem Informasi Pelayanan Administrasi Desa (LarasDesa)
          </p>
        </div>
      </footer>
    `
  }

  return user
}
