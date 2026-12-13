// Shared AdminLTE 4 chrome, route guard, and utilities for LarasDesa Admin Backend

export function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) }
  if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json'
    options.body = JSON.stringify(options.body)
  }
  const resp = await fetch(url, { credentials: 'same-origin', ...options, headers })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      window.location.href = '/login.html'
    }
    throw new Error(data.error || `Permintaan gagal (${resp.status})`)
  }
  return data
}

export function renderStatusBadge(status = 'Diproses') {
  const map = {
    Diproses: 'ld-badge ld-badge--diproses',
    'Menunggu Verifikasi': 'ld-badge ld-badge--diproses',
    Disetujui: 'ld-badge ld-badge--disetujui',
    Aktif: 'ld-badge ld-badge--disetujui',
    Ditolak: 'ld-badge ld-badge--ditolak',
    Nonaktif: 'ld-badge ld-badge--ditolak'
  }
  return `<span class="${map[status] || 'ld-badge ld-badge--diproses'}">${escapeHtml(status)}</span>`
}

export function showBannerMessage(containerId, message, type = 'success') {
  const el = document.getElementById(containerId)
  if (!el) return
  el.classList.remove('d-none')
  if (type === 'error') {
    el.style.background = 'var(--ld-status-tolak-bg)'
    el.style.color = 'var(--ld-status-tolak-text)'
  } else {
    el.style.background = 'var(--ld-status-setuju-bg)'
    el.style.color = 'var(--ld-status-setuju-text)'
  }
  el.textContent = message
}

export async function mountAdminShell({ activeMenu, title, subtitle }) {
  const me = await apiFetch('/api/auth/me')
  if (!me.authenticated || me.user?.role !== 'admin') {
    window.location.href = '/login.html'
    return null
  }

  const sidebarSlot = document.getElementById('ld-admin-sidebar-slot')
  const headerSlot = document.getElementById('ld-admin-header-slot')

  const navItems = [
    { key: 'dashboard', label: 'Dashboard', href: '/admin/index.html', icon: 'bi-speedometer2' },
    { key: 'warga', label: 'Data Warga', href: '/admin/warga.html', icon: 'bi-people-fill' },
    { key: 'layanan', label: 'Layanan', href: '/admin/layanan.html', icon: 'bi-file-earmark-text-fill' },
    { key: 'pengajuan', label: 'Pengajuan Surat', href: '/admin/pengajuan.html', icon: 'bi-inbox-fill' },
    { key: 'berita', label: 'Berita', href: '/admin/berita.html', icon: 'bi-newspaper' },
    { key: 'akun-warga', label: 'Verifikasi Akun', href: '/admin/akun-warga.html', icon: 'bi-person-check-fill' }
  ]

  if (sidebarSlot) {
    sidebarSlot.outerHTML = `
      <aside class="app-sidebar ld-admin-sidebar" data-bs-theme="dark">
        <div class="sidebar-brand">
          <a href="/admin/index.html" class="ld-sidebar-brand-link">
            <img src="/assets/img/logo-desa.svg" alt="Logo Desa Sukamaju" width="36" height="36">
            <div>
              <span class="brand-main">Admin LarasDesa</span>
              <span class="brand-sub">Desa Sukamaju</span>
            </div>
          </a>
        </div>
        <div class="sidebar-wrapper">
          <nav aria-label="Menu Admin LarasDesa">
            <ul class="nav sidebar-menu flex-column" role="menu">
              ${navItems
                .map(
                  (item) => `
                  <li class="nav-item">
                    <a href="${item.href}" class="nav-link ${activeMenu === item.key ? 'active' : ''}">
                      <i class="bi ${item.icon}"></i>
                      <span>${item.label}</span>
                    </a>
                  </li>
                `
                )
                .join('')}
              <li class="nav-item mt-3 pt-3" style="border-top:1px solid rgba(165,214,167,0.22);">
                <a href="/index.html" target="_blank" class="nav-link">
                  <i class="bi bi-box-arrow-up-right"></i>
                  <span>Portal Publik</span>
                </a>
              </li>
            </ul>
          </nav>

          <div class="pt-3">
            <div class="mb-2 px-2" style="font-size:0.75rem;color:var(--ld-green-accent);">
              Masuk sebagai: <strong style="color:var(--ld-cream-bg);">${escapeHtml(me.user.nama)}</strong>
            </div>
            <button type="button" id="ld-admin-logout" class="ld-sidebar-logout">
              <i class="bi bi-box-arrow-left"></i>
              <span>Logout</span>
            </button>
          </div>
        </div>
      </aside>
    `
  }

  if (headerSlot) {
    headerSlot.outerHTML = `
      <nav class="app-header navbar navbar-expand ld-admin-topbar">
        <div class="container-fluid px-0 d-flex align-items-center justify-content-between gap-3">
          <div class="d-flex align-items-center gap-3">
            <button type="button" id="ld-sidebar-toggle-btn" class="nav-link p-2 d-lg-none" aria-label="Buka sidebar" style="background:transparent;color:var(--ld-green-dark);border:1px solid var(--ld-border);border-radius:8px;cursor:pointer;">
              <i class="bi bi-list" style="font-size:1.25rem;"></i>
            </button>
            <div>
              <h1 class="ld-topbar-title">${escapeHtml(title)}</h1>
              <p class="ld-topbar-subtitle">${escapeHtml(subtitle)}</p>
            </div>
          </div>
          <div class="d-flex align-items-center gap-2">
            <span class="ld-badge ld-badge--disetujui">Aktif</span>
          </div>
        </div>
      </nav>
    `
  }

  // Wire responsive sidebar drawer toggle cleanly after dynamic mount
  const toggleBtn = document.getElementById('ld-sidebar-toggle-btn')
  if (toggleBtn) {
    toggleBtn.addEventListener('click', (e) => {
      e.preventDefault()
      document.body.classList.toggle('sidebar-open')
    })
  }
  document.querySelector('.app-main')?.addEventListener('click', () => {
    if (document.body.classList.contains('sidebar-open')) {
      document.body.classList.remove('sidebar-open')
    }
  })

  document.getElementById('ld-admin-logout')?.addEventListener('click', async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' })
    window.location.href = '/login.html'
  })

  return me.user
}
