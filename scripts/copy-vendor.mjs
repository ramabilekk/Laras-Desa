import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT = path.resolve(__dirname, '..')
const NM = path.join(ROOT, 'node_modules')
const OUT = path.join(ROOT, 'public', 'vendor')

function copyFile(srcRel, destRel) {
  const src = path.join(NM, srcRel)
  const dest = path.join(OUT, destRel)
  if (!fs.existsSync(src)) {
    throw new Error(`Vendor asset not found: ${src}`)
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
}

function copyDir(srcRel, destRel) {
  const src = path.join(NM, srcRel)
  const dest = path.join(OUT, destRel)
  if (!fs.existsSync(src)) {
    throw new Error(`Vendor directory not found: ${src}`)
  }
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name)
    const d = path.join(dest, entry.name)
    if (entry.isDirectory()) {
      copyDir(path.join(srcRel, entry.name), path.join(destRel, entry.name))
    } else {
      fs.copyFileSync(s, d)
    }
  }
}

// Copy exact runtime vendor assets into public/vendor for Vercel CDN & local serving
copyFile('bootstrap/dist/js/bootstrap.bundle.min.js', 'bootstrap6/js/bootstrap.bundle.min.js')
copyFile('admin-lte/dist/css/adminlte.min.css', 'adminlte/css/adminlte.min.css')
copyFile('admin-lte/dist/js/adminlte.min.js', 'adminlte/js/adminlte.min.js')
copyFile('bootstrap5/dist/js/bootstrap.bundle.min.js', 'bootstrap5/js/bootstrap.bundle.min.js')
copyFile('bootstrap-icons/font/bootstrap-icons.min.css', 'icons/bootstrap-icons.min.css')
copyDir('bootstrap-icons/font/fonts', 'icons/fonts')
copyFile('chart.js/dist/chart.umd.js', 'chartjs/chart.umd.js')

console.log('Copied runtime vendor assets into public/vendor/')
