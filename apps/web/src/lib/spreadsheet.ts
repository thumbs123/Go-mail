import { inflateRawSync } from 'zlib';

export interface ParsedSpreadsheet {
  headers: string[];
  rows: Record<string, string>[];
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvBuffer(buffer: Buffer): ParsedSpreadsheet {
  const raw = buffer.toString('utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };

  const firstLine = lines[0];
  const delimiter =
    (firstLine.match(/;/g)?.length || 0) > (firstLine.match(/,/g)?.length || 0) ? ';' : ',';

  const rawHeaders = parseCsvLine(firstLine, delimiter).map((h, idx) =>
    h ? normalizeHeader(h) : `kolom_${idx + 1}`
  );

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i], delimiter);
    if (cells.every((c) => c === '')) continue;
    const row: Record<string, string> = {};
    rawHeaders.forEach((h, idx) => {
      row[h] = (cells[idx] ?? '').trim();
    });
    rows.push(row);
  }

  return { headers: rawHeaders, rows };
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function extractZipEntries(buffer: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  // Cari End of Central Directory (PK\x05\x06) dari akhir file
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('File Excel (.xlsx) tidak valid');
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  let cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > buffer.length) break;
    if (buffer.readUInt32LE(cdOffset) !== 0x02014b50) break;

    const method = buffer.readUInt16LE(cdOffset + 10);
    const compSize = buffer.readUInt32LE(cdOffset + 20);
    const nameLen = buffer.readUInt16LE(cdOffset + 28);
    const extraLen = buffer.readUInt16LE(cdOffset + 30);
    const commentLen = buffer.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = buffer.readUInt32LE(cdOffset + 42);
    const fileName = buffer.toString('utf8', cdOffset + 46, cdOffset + 46 + nameLen);

    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (localHeaderOffset + 30 > buffer.length) continue;
    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const slice = buffer.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      entries.set(fileName, slice);
    } else if (method === 8) {
      entries.set(fileName, inflateRawSync(slice));
    }
  }

  return entries;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

// ponytail: pembaca .xlsx minimal berbasis zlib + XML worksheet pertama; ganti ke library penuh jika butuh multi-sheet/formula kompleks
export function parseXlsxBuffer(buffer: Buffer): ParsedSpreadsheet {
  const entries = extractZipEntries(buffer);
  const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8') || '';
  const sharedStrings: string[] = [];
  const siMatches = sharedStringsXml.match(/<si[\s\S]*?<\/si>/g) || [];
  for (const si of siMatches) {
    const parts = Array.from(si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((m) =>
      decodeXmlEntities(m[1])
    );
    sharedStrings.push(parts.join(''));
  }

  const sheetEntry =
    entries.get('xl/worksheets/sheet1.xml') ||
    Array.from(entries.entries()).find(([name]) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))?.[1];
  if (!sheetEntry) {
    throw new Error('Lembar kerja tidak ditemukan di file Excel');
  }

  const sheetXml = sheetEntry.toString('utf8');
  const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];
  const table: string[][] = [];

  for (const rowXml of rowMatches) {
    const rowCells: string[] = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cMatch: RegExpExecArray | null;
    while ((cMatch = cellRegex.exec(rowXml)) !== null) {
      const attrs = cMatch[1];
      const body = cMatch[2];
      const refMatch = attrs.match(/r="([A-Z]+\d+)"/i);
      const typeMatch = attrs.match(/t="([^"]+)"/);
      const colIdx = refMatch ? colRefToIndex(refMatch[1]) : rowCells.length;
      const cellType = typeMatch?.[1] || '';

      let value = '';
      if (cellType === 'inlineStr') {
        const parts = Array.from(body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((m) =>
          decodeXmlEntities(m[1])
        );
        value = parts.join('');
      } else {
        const vMatch = body.match(/<v>([\s\S]*?)<\/v>/);
        if (vMatch) {
          const rawVal = decodeXmlEntities(vMatch[1]);
          if (cellType === 's') {
            value = sharedStrings[Number(rawVal)] ?? '';
          } else {
            value = rawVal;
          }
        }
      }
      rowCells[colIdx] = value.trim();
    }
    if (rowCells.some((c) => c && c.length > 0)) {
      table.push(rowCells);
    }
  }

  if (table.length === 0) return { headers: [], rows: [] };
  const headers = table[0].map((h, idx) => (h ? normalizeHeader(h) : `kolom_${idx + 1}`));
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < table.length; i++) {
    const row: Record<string, string> = {};
    let hasValue = false;
    headers.forEach((h, idx) => {
      const val = (table[i][idx] ?? '').trim();
      if (val) hasValue = true;
      row[h] = val;
    });
    if (hasValue) rows.push(row);
  }
  return { headers, rows };
}

export function parseRecipientFile(fileName: string, buffer: Buffer): ParsedSpreadsheet {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx')) {
    return parseXlsxBuffer(buffer);
  }
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) {
    return parseCsvBuffer(buffer);
  }
  throw new Error('Gunakan file Excel (.xlsx) atau CSV (.csv)');
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim().toLowerCase());
}

export function autoGuessMapping(headers: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const h of headers) {
    if (['email', 'alamat_email', 'e_mail', 'surel'].includes(h)) {
      map[h] = 'email';
    } else if (['nama', 'nama_lengkap', 'name', 'peserta', 'nama_peserta'].includes(h)) {
      map[h] = 'nama';
    } else if (['nomor', 'no_sertifikat', 'nomor_sertifikat', 'no_surat', 'no'].includes(h)) {
      map[h] = 'nomor';
    } else if (['instansi', 'perusahaan', 'asal_instansi', 'organisasi', 'unit'].includes(h)) {
      map[h] = 'instansi';
    } else if (['tanggal', 'tgl', 'jadwal'].includes(h)) {
      map[h] = 'tanggal';
    } else if (['telepon', 'no_hp', 'hp', 'wa'].includes(h)) {
      map[h] = ''; // tidak dipakai default
    } else {
      map[h] = h;
    }
  }
  if (!Object.values(map).includes('email')) {
    const firstEmailLike = headers.find((h) => h.includes('email') || h.includes('mail'));
    if (firstEmailLike) map[firstEmailLike] = 'email';
  }
  return map;
}
