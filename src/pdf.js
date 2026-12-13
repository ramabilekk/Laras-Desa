import PDFDocument from 'pdfkit'
import QRCode from 'qrcode'
import { getSettingsMap } from './db.js'

function formatIndonesianDate(dateStr) {
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ]
  const d = dateStr ? new Date(dateStr) : new Date()
  if (Number.isNaN(d.getTime())) return dateStr || ''
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`
}

export function renderLetterBodyText(submission, service) {
  const template =
    service?.template_isi ||
    'Yang bertanda tangan di bawah ini Kepala Desa Sukamaju menerangkan dengan sebenarnya bahwa {{NAMA}} (NIK: {{NIK}}), bertempat tinggal di {{ALAMAT}} ({{RT_RW}}), adalah benar warga Desa Sukamaju. Surat ini diterbitkan untuk keperluan: {{KEPERLUAN}}.'

  return template
    .replace(/\{\{NAMA\}\}/g, submission.nama_pemohon || '-')
    .replace(/\{\{NIK\}\}/g, submission.nik || '-')
    .replace(/\{\{ALAMAT\}\}/g, submission.alamat || '-')
    .replace(/\{\{RT_RW\}\}/g, submission.rt_rw || '-')
    .replace(/\{\{KEPERLUAN\}\}/g, submission.keperluan || 'Keperluan administrasi resmi')
    .replace(/\{\{TANGGAL\}\}/g, formatIndonesianDate(submission.approved_at || submission.tanggal_pengajuan))
}

export function buildVerifyUrl(baseUrl, submission) {
  const cleanBase = (baseUrl || 'http://localhost:3000').replace(/\/$/, '')
  const params = new URLSearchParams({
    ticket: submission.kode_tiket,
    no: submission.nomor_surat || ''
  })
  return `${cleanBase}/verify.html?${params.toString()}`
}

export async function generateQrDataUrl(url) {
  return QRCode.toDataURL(url, {
    width: 180,
    margin: 1,
    color: { dark: '#1B5E20', light: '#FFFFFF' }
  })
}

export async function streamOfficialLetterPdf(res, { submission, service, resident, baseUrl }) {
  const settings = getSettingsMap()
  const verifyUrl = buildVerifyUrl(baseUrl, submission)
  const qrBuffer = await QRCode.toBuffer(verifyUrl, {
    type: 'png',
    width: 160,
    margin: 1,
    color: { dark: '#1B5E20', light: '#FFFFFF' }
  })

  const safeFile = `${submission.kode_tiket}-${(service?.kode || 'SURAT')}.pdf`.replace(/[^a-zA-Z0-9._-]/g, '_')
  res.setHeader('Content-Type', 'application/pdf')
  res.setHeader('Content-Disposition', `inline; filename="${safeFile}"`)

  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 48, bottom: 48, left: 60, right: 60 },
    info: {
      Title: `${submission.jenis_surat_nama} - ${submission.nama_pemohon}`,
      Author: `Pemerintah ${settings.nama_desa || 'Desa Sukamaju'}`,
      Subject: `Nomor Surat: ${submission.nomor_surat || submission.kode_tiket}`
    }
  })

  doc.pipe(res)

  const pageWidth = doc.page.width
  const left = 60
  const right = pageWidth - 60
  const contentWidth = right - left

  // --- KOP SURAT PEMERINTAH DESA SUKAMAJU ---
  // Village shield mark (vector)
  doc.save()
  doc.roundedRect(left, 46, 46, 52, 8).fill('#1B5E20')
  doc.circle(left + 23, 72, 13).lineWidth(2).stroke('#FFF8E1')
  doc.font('Helvetica-Bold').fontSize(12).fillColor('#FFF8E1').text('DS', left, 66, { width: 46, align: 'center' })
  doc.restore()

  doc.fillColor('#1B5E20').font('Helvetica-Bold').fontSize(12)
    .text('PEMERINTAH KABUPATEN BANDUNG', left + 54, 46, { width: contentWidth - 54, align: 'center' })
  doc.fontSize(13)
    .text('KECAMATAN BOJONG', left + 54, 62, { width: contentWidth - 54, align: 'center' })
  doc.fontSize(16)
    .text((settings.nama_desa || 'DESA SUKAMAJU').toUpperCase(), left + 54, 79, { width: contentWidth - 54, align: 'center' })

  doc.fillColor('#526152').font('Helvetica').fontSize(9)
    .text(
      `${settings.alamat || 'Jl. Raya Sukamaju No. 01, Kec. Bojong, Kab. Bandung, Jawa Barat 40288.'} | Telp: ${settings.telepon || '(022) 594-1208'} | Email: ${settings.email || 'pelayanan@desasukamaju.desa.id'}`,
      left,
      102,
      { width: contentWidth, align: 'center' }
    )

  // Double horizontal rule under Kop Surat
  doc.moveTo(left, 118).lineTo(right, 118).lineWidth(2.5).stroke('#1B5E20')
  doc.moveTo(left, 122).lineTo(right, 122).lineWidth(1).stroke('#795548')

  // --- JUDUL & NOMOR SURAT ---
  doc.moveDown(1.8)
  const titleY = 142
  const letterTitle = (submission.jenis_surat_nama || 'SURAT KETERANGAN').toUpperCase()
  doc.fillColor('#1E2A1E').font('Helvetica-Bold').fontSize(14)
    .text(letterTitle, left, titleY, { width: contentWidth, align: 'center', underline: true })

  doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#1B5E20')
    .text(`Nomor: ${submission.nomor_surat || '(Draft — Belum Diterbitkan)'}`, left, titleY + 22, {
      width: contentWidth,
      align: 'center'
    })

  // --- PEMBUKA ---
  doc.fillColor('#1E2A1E').font('Helvetica').fontSize(10.5)
    .text(
      'Yang bertanda tangan di bawah ini Kepala Desa Sukamaju, Kecamatan Bojong, Kabupaten Bandung, Provinsi Jawa Barat, dengan ini menerangkan bahwa:',
      left,
      titleY + 54,
      { width: contentWidth, align: 'justify', lineGap: 4 }
    )

  // --- DATA PEMOHON ---
  let y = doc.y + 14
  const fields = [
    ['Nama Lengkap', submission.nama_pemohon],
    ['NIK (16 Digit)', submission.nik],
    ['Jenis Kelamin', resident?.jenis_kelamin === 'P' ? 'Perempuan' : 'Laki-laki'],
    [
      'Tempat / Tgl. Lahir',
      resident?.tanggal_lahir
        ? `${resident.tempat_lahir || 'Bandung'}, ${formatIndonesianDate(resident.tanggal_lahir)}`
        : 'Bandung'
    ],
    ['Pekerjaan', resident?.pekerjaan || 'Warga Desa Sukamaju'],
    ['RT / RW', submission.rt_rw],
    ['Alamat Lengkap', submission.alamat],
    ['Nomor Telepon / WA', submission.no_hp],
    ['Keperluan', submission.keperluan || 'Keperluan administrasi resmi']
  ]

  for (const [label, value] of fields) {
    doc.font('Helvetica').fontSize(10.5).fillColor('#526152').text(label, left + 16, y, { width: 135 })
    doc.fillColor('#1E2A1E').text(':', left + 152, y, { width: 10 })
    doc.font(label === 'Nama Lengkap' || label === 'NIK (16 Digit)' ? 'Helvetica-Bold' : 'Helvetica')
      .fillColor('#1E2A1E')
      .text(String(value || '-'), left + 164, y, { width: contentWidth - 168 })
    y = Math.max(y + 19, doc.y + 5)
  }

  // --- ISI KETERANGAN ---
  y += 12
  const bodyParagraph = renderLetterBodyText(submission, service)
  doc.font('Helvetica').fontSize(10.5).fillColor('#1E2A1E')
    .text(bodyParagraph, left, y, { width: contentWidth, align: 'justify', lineGap: 4 })

  doc.moveDown(0.8)
  doc.text(
    'Demikian surat keterangan ini dibuat dengan sebenarnya agar dapat dipergunakan sebagaimana mestinya. Apabila di kemudian hari terdapat kekeliruan, surat ini akan ditinjau kembali sesuai ketentuan yang berlaku.',
    { width: contentWidth, align: 'justify', lineGap: 4 }
  )

  // --- BLOK QR VERIFIKASI (KIRI) & TANDA TANGAN DIGITAL (KANAN) ---
  const sigTop = Math.max(doc.y + 28, 560)

  // Left: QR Verification Box
  doc.save()
  doc.roundedRect(left, sigTop, 210, 124, 8).fillAndStroke('#FFF8E1', '#D7E2D0')
  doc.image(qrBuffer, left + 10, sigTop + 14, { width: 82, height: 82 })
  doc.fillColor('#1B5E20').font('Helvetica-Bold').fontSize(8.5)
    .text('VERIFIKASI KEASLIAN', left + 100, sigTop + 16, { width: 102 })
  doc.fillColor('#1E2A1E').font('Helvetica').fontSize(7.5)
    .text(`Kode Tiket:\n${submission.kode_tiket}`, left + 100, sigTop + 31, { width: 102, lineGap: 2 })
  doc.fillColor('#526152').fontSize(7)
    .text('Pindai QR untuk cek status resmi pada portal LarasDesa Sukamaju.', left + 100, sigTop + 62, {
      width: 102,
      lineGap: 2
    })
  doc.fillColor('#2E7D32').font('Helvetica-Bold').fontSize(7.5)
    .text(`Status: ${submission.status.toUpperCase()}`, left + 10, sigTop + 102, { width: 190 })
  doc.restore()

  // Right: Digital Signature & Stamp
  const sigX = right - 210
  const tglTerbit = formatIndonesianDate(submission.approved_at || submission.tanggal_pengajuan)
  doc.fillColor('#1E2A1E').font('Helvetica').fontSize(10)
    .text(`Desa Sukamaju, ${tglTerbit}`, sigX, sigTop, { width: 210, align: 'center' })
  doc.font('Helvetica-Bold').fontSize(10)
    .text(settings.jabatan_kades || 'Kepala Desa Sukamaju', sigX, sigTop + 16, { width: 210, align: 'center' })

  // Circular village stamp + stylized vector signature
  doc.save()
  const stampCx = sigX + 70
  const stampCy = sigTop + 62
  doc.circle(stampCx, stampCy, 28).lineWidth(1.5).strokeOpacity(0.45).stroke('#1B5E20')
  doc.circle(stampCx, stampCy, 23).lineWidth(0.8).strokeOpacity(0.45).stroke('#1B5E20')
  doc.fillColor('#1B5E20').fillOpacity(0.55).font('Helvetica-Bold').fontSize(6)
    .text('PEMERINTAH DESA', stampCx - 22, stampCy - 10, { width: 44, align: 'center' })
    .text('SUKAMAJU', stampCx - 22, stampCy - 1, { width: 44, align: 'center' })
    .text('KAB. BANDUNG', stampCx - 22, stampCy + 8, { width: 44, align: 'center' })
  doc.restore()

  // Signature stroke
  doc.save()
  doc.moveTo(sigX + 62, sigTop + 72)
    .bezierCurveTo(sigX + 82, sigTop + 36, sigX + 106, sigTop + 84, sigX + 128, sigTop + 56)
    .bezierCurveTo(sigX + 142, sigTop + 42, sigX + 152, sigTop + 76, sigX + 166, sigTop + 66)
    .lineWidth(1.8)
    .stroke('#1B5E20')
  doc.restore()

  doc.fillColor('#1E2A1E').font('Helvetica-Bold').fontSize(10.5)
    .text(settings.nama_kades || 'H. Dedi Kurniawan, S.Sos.', sigX, sigTop + 98, {
      width: 210,
      align: 'center',
      underline: true
    })
  doc.fillColor('#526152').font('Helvetica').fontSize(8.5)
    .text(`NIP. ${settings.nip_kades || '19750412 200501 1 004'}`, sigX, sigTop + 114, {
      width: 210,
      align: 'center'
    })

  // Footer note
  doc.fillColor('#526152').font('Helvetica-Oblique').fontSize(8)
    .text(
      `Dokumen diterbitkan secara elektronik oleh LarasDesa — Pemerintah ${settings.nama_desa || 'Desa Sukamaju'} (${verifyUrl})`,
      left,
      doc.page.height - 62,
      { width: contentWidth, align: 'center' }
    )

  doc.end()
}
