import { mkdir, readFile, writeFile } from 'fs/promises';
import path from 'path';

export function getStorageRoot(): string {
  return process.env.STORAGE_DIR || path.resolve(process.cwd(), 'storage');
}

export function detectImageMetadata(
  buf: Buffer
): { mime: string; ext: string; width: number; height: number } | null {
  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR width at 16..20, height at 20..24
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return {
      mime: 'image/png',
      ext: '.png',
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }

  // JPEG: FF D8 FF ... scan SOF0 (FFC0) / SOF2 (FFC2)
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        const height = buf.readUInt16BE(offset + 5);
        const width = buf.readUInt16BE(offset + 7);
        return { mime: 'image/jpeg', ext: '.jpg', width, height };
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const len = buf.readUInt16BE(offset + 2);
      if (len < 2) break;
      offset += 2 + len;
    }
    return { mime: 'image/jpeg', ext: '.jpg', width: 0, height: 0 };
  }

  // WEBP: RIFF....WEBP
  if (
    buf.length >= 30 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    let width = 0;
    let height = 0;
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    }
    return { mime: 'image/webp', ext: '.webp', width, height };
  }

  return null;
}

export async function saveOrgFile(
  organisasiId: string,
  berkasId: string,
  ext: string,
  buffer: Buffer
): Promise<string> {
  const safeOrg = organisasiId.replace(/[^a-zA-Z0-9-]/g, '');
  const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, '');
  const dir = path.join(getStorageRoot(), safeOrg);
  await mkdir(dir, { recursive: true });
  const relPath = path.join(safeOrg, `${berkasId}${safeExt}`);
  await writeFile(path.join(getStorageRoot(), relPath), buffer);
  return relPath;
}

export async function readStoredFile(relPath: string): Promise<Buffer> {
  const root = path.resolve(getStorageRoot());
  const full = path.resolve(root, relPath);
  if (!full.startsWith(root + path.sep) && full !== root) {
    throw new Error('Jalur berkas tidak valid');
  }
  return readFile(full);
}
