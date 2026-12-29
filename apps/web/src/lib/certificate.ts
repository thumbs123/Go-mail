import PDFDocument from 'pdfkit';
import { renderVariables } from '@/lib/text-format';
import { encodeQrMatrix } from '@/lib/qr';

export interface ElemenGaya {
  x: number; // % dari lebar halaman (0..100)
  y: number; // % dari tinggi halaman (0..100)
  lebarMaksPersen: number; // % dari lebar halaman
  huruf: 'Helvetica' | 'Times-Roman' | 'Courier';
  ukuranFont: number;
  warna: string;
  tebal: boolean;
  miring: boolean;
  kapital: boolean;
  rata: 'left' | 'center' | 'right';
  perkecilOtomatis?: boolean;
}

export interface ElemenStatis extends ElemenGaya {
  id: string;
  teks: string;
}

export interface ElemenVariabel {
  kunci: string;
  label: string;
  wajib?: boolean;
  gaya: ElemenGaya;
}

export interface ElemenBarcode {
  tujuan: 'verifikasi' | 'absensi' | 'identitas';
  jenis_kode: 'qr' | 'code128';
  variabel_sumber?: string | null;
  x: number; // % dari lebar halaman
  y: number; // % dari tinggi halaman
  ukuran: number; // dalam pt
}

export interface CertificatePayload {
  serialNumber: string;
  recipientName: string;
  recipientEmail: string;
  broadcastTitle: string;
  organisationName: string;
  issuedAt: Date;
  pageWidthPt?: number;
  pageHeightPt?: number;
  backgroundImage?: Buffer | null;
  verificationCode?: string;
  verificationUrl?: string;
  attendanceUrl?: string;
  layout?: {
    judul?: string;
    subjudul?: string;
    keterangan?: string;
    warnaAksen?: string;
    warnaTeks?: string;
    tampilkanKodeBawah?: boolean;
    elemenStatis?: ElemenStatis[];
  };
  variabel?: ElemenVariabel[];
  barcodes?: ElemenBarcode[];
  variables?: Record<string, string>;
}

function resolvePdfFont(
  huruf: string | undefined,
  tebal?: boolean,
  miring?: boolean
): string {
  const family = huruf === 'Times-Roman' || huruf === 'Courier' ? huruf : 'Helvetica';
  if (family === 'Times-Roman') {
    if (tebal && miring) return 'Times-BoldItalic';
    if (tebal) return 'Times-Bold';
    if (miring) return 'Times-Italic';
    return 'Times-Roman';
  }
  if (family === 'Courier') {
    if (tebal && miring) return 'Courier-BoldOblique';
    if (tebal) return 'Courier-Bold';
    if (miring) return 'Courier-Oblique';
    return 'Courier';
  }
  if (tebal && miring) return 'Helvetica-BoldOblique';
  if (tebal) return 'Helvetica-Bold';
  if (miring) return 'Helvetica-Oblique';
  return 'Helvetica';
}

function drawQrVector(
  doc: PDFKit.PDFDocument,
  text: string,
  xPt: number,
  yPt: number,
  sizePt: number
) {
  const { size, matrix } = encodeQrMatrix(text);
  const quiet = 2;
  const totalModules = size + quiet * 2;
  const cell = sizePt / totalModules;

  doc.save();
  doc.rect(xPt, yPt, sizePt, sizePt).fill('#ffffff');
  doc.fillColor('#0f172a');
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[r][c]) {
        doc.rect(xPt + (c + quiet) * cell, yPt + (r + quiet) * cell, cell + 0.15, cell + 0.15).fill();
      }
    }
  }
  doc.restore();
}

export function generateCertificatePdf(data: CertificatePayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pageW = Number(data.pageWidthPt) || 841.89;
    const pageH = Number(data.pageHeightPt) || 595.28;
    const doc = new PDFDocument({
      size: [pageW, pageH],
      margin: 0,
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const vars: Record<string, string> = {
      nama: data.recipientName,
      email: data.recipientEmail,
      nomor: data.serialNumber,
      kegiatan: data.broadcastTitle,
      organisasi: data.organisationName,
      ...(data.variables || {}),
    };

    const hasCustomCanvas =
      Boolean(data.backgroundImage) ||
      Boolean(data.layout?.elemenStatis && data.layout.elemenStatis.length > 0) ||
      Boolean(data.variabel && data.variabel.some((v) => v.gaya && typeof v.gaya.x === 'number'));

    // Latar gambar jika ada, atau bingkai standar
    if (data.backgroundImage) {
      try {
        doc.image(data.backgroundImage, 0, 0, { width: pageW, height: pageH });
      } catch {
        // Fallback bingkai bersih bila gambar rusak
        doc.rect(24, 24, pageW - 48, pageH - 48).lineWidth(2).stroke('#0f766e');
      }
    } else {
      doc.rect(0, 0, pageW, pageH).fill('#ffffff');
      const accent = data.layout?.warnaAksen || '#0f766e';
      doc.rect(24, 24, pageW - 48, pageH - 48).lineWidth(3).stroke(accent);
      doc.rect(34, 34, pageW - 68, pageH - 68).lineWidth(1).stroke('#cbd5e1');
    }

    if (hasCustomCanvas) {
      const renderBoxText = (rawText: string, gaya: ElemenGaya) => {
        const textVal = gaya.kapital ? rawText.toUpperCase() : rawText;
        const xPt = (Math.max(0, Math.min(95, gaya.x)) / 100) * pageW;
        const yPt = (Math.max(0, Math.min(95, gaya.y)) / 100) * pageH;
        const boxW = Math.max(40, ((gaya.lebarMaksPersen || 70) / 100) * pageW);
        const fontName = resolvePdfFont(gaya.huruf, gaya.tebal, gaya.miring);

        let fontSize = Number(gaya.ukuranFont) || 18;
        doc.font(fontName).fontSize(fontSize);

        if (gaya.perkecilOtomatis && textVal) {
          const minSize = Math.max(8, fontSize * 0.7);
          while (fontSize > minSize && doc.widthOfString(textVal) > boxW) {
            fontSize -= 0.5;
            doc.fontSize(fontSize);
          }
        }

        doc.fillColor(gaya.warna || '#1B2230').text(textVal, xPt, yPt, {
          width: boxW,
          align: gaya.rata || 'center',
        });
      };

      for (const el of data.layout?.elemenStatis || []) {
        renderBoxText(renderVariables(el.teks, vars), el);
      }

      for (const v of data.variabel || []) {
        if (!v.gaya || typeof v.gaya.x !== 'number') continue;
        const val = vars[v.kunci] ?? '';
        renderBoxText(val, v.gaya);
      }

      for (const b of data.barcodes || []) {
        const bx = (Math.max(0, Math.min(95, Number(b.x))) / 100) * pageW;
        const by = (Math.max(0, Math.min(95, Number(b.y))) / 100) * pageH;
        const bSize = Math.max(36, Math.min(240, Number(b.ukuran) || 82));

        let payload = data.verificationUrl || data.verificationCode || data.serialNumber;
        if (b.tujuan === 'absensi') {
          payload = data.attendanceUrl || data.verificationCode || data.serialNumber;
        } else if (b.tujuan === 'identitas') {
          payload = (b.variabel_sumber && vars[b.variabel_sumber]) || data.serialNumber;
        }

        try {
          drawQrVector(doc, payload, bx, by, bSize);
        } catch {
          doc.rect(bx, by, bSize, bSize).stroke('#0f172a');
        }

        if (data.layout?.tampilkanKodeBawah !== false) {
          doc
            .font('Helvetica')
            .fontSize(8)
            .fillColor('#475569')
            .text(data.verificationCode || data.serialNumber, bx - 10, by + bSize + 4, {
              width: bSize + 20,
              align: 'center',
            });
        }
      }

      doc.end();
      return;
    }

    // Mode kompatibel dokumen bawaan (Sertifikat Seminar K3 tanpa koordinat custom)
    const accent = data.layout?.warnaAksen || '#0f766e';
    const textMain = data.layout?.warnaTeks || '#18181b';

    doc.fontSize(13).fillColor('#475569').text(data.organisationName.toUpperCase(), 0, 76, {
      align: 'center',
    });

    doc.moveDown(0.8);
    doc.fontSize(36).fillColor(accent).text(data.layout?.judul || 'SERTIFIKAT', {
      align: 'center',
    });

    doc.moveDown(0.6);
    doc.fontSize(13).fillColor('#475569').text(data.layout?.subjudul || 'Diberikan kepada:', {
      align: 'center',
    });

    doc.moveDown(0.6);
    doc.fontSize(30).fillColor(textMain).text(data.recipientName, { align: 'center' });
    if (vars.instansi) {
      doc.moveDown(0.2);
      doc.fontSize(13).fillColor('#475569').text(vars.instansi, { align: 'center' });
    }

    const keteranganRaw =
      data.layout?.keterangan || `Atas partisipasi pada kegiatan "${data.broadcastTitle}"`;
    const keterangan = renderVariables(keteranganRaw, vars);

    doc.moveDown(1);
    doc.fontSize(14).fillColor('#334155').text(keterangan, 80, doc.y, {
      width: pageW - 160,
      align: 'center',
    });

    const dateStr = data.issuedAt.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    doc.fontSize(11).fillColor('#64748b').text(`Diterbitkan: ${dateStr}`, 60, pageH - 90);
    doc.fontSize(11).fillColor('#64748b').text(`Nomor: ${data.serialNumber}`, 60, pageH - 90, {
      align: 'right',
      width: pageW - 120,
    });

    doc.end();
  });
}
