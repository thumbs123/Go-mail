export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function extractVariables(text: string): string[] {
  const found = new Set<string>();
  const regex = /\{\{([a-zA-Z0-9_]+)\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    found.add(match[1]);
  }
  return Array.from(found);
}

export function renderVariables(raw: string, vars: Record<string, string>): string {
  return raw.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => vars[key] ?? '');
}

function formatInlineText(escapedLine: string, trackingClickBase?: string): string {
  let out = escapedLine;
  // Tombol: [Tombol: Label](https://url)
  out = out.replace(
    /\[Tombol:\s*([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, label, url) => {
      const target = trackingClickBase
        ? `${trackingClickBase}&url=${encodeURIComponent(url)}`
        : url;
      return `<a href="${target}" style="display:inline-block;background:#0f766e;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;margin:4px 0;">${label}</a>`;
    }
  );
  // Tautan: [Label](https://url)
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, label, url) => {
      const target = trackingClickBase
        ? `${trackingClickBase}&url=${encodeURIComponent(url)}`
        : url;
      return `<a href="${target}" style="color:#0f766e;text-decoration:underline;">${label}</a>`;
    }
  );
  // Tebal **teks**
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // Miring _teks_
  out = out.replace(/(^|\s)_([^_]+)_/g, '$1<em>$2</em>');
  // Garis bawah ~teks~
  out = out.replace(/~([^~]+)~/g, '<u>$1</u>');
  return out;
}

export function plainTextToEmailHtml(
  text: string,
  options?: { trackingClickBase?: string; trackingOpenPixelUrl?: string }
): string {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';

  const blocks = normalized.split(/\n{2,}/);
  const renderedBlocks = blocks.map((block) => {
    const lines = block.split('\n');
    const isList = lines.every((l) => l.trim().startsWith('- '));
    if (isList) {
      const items = lines
        .map((l) => `<li>${formatInlineText(escapeHtml(l.trim().slice(2)), options?.trackingClickBase)}</li>`)
        .join('');
      return `<ul style="margin:0 0 14px 20px;padding:0;line-height:1.6;">${items}</ul>`;
    }
    const htmlLines = lines
      .map((l) => formatInlineText(escapeHtml(l), options?.trackingClickBase))
      .join('<br />');
    return `<p style="margin:0 0 14px 0;line-height:1.6;color:#1f2937;">${htmlLines}</p>`;
  });

  const pixel = options?.trackingOpenPixelUrl
    ? `<img src="${options.trackingOpenPixelUrl}" width="1" height="1" alt="" style="display:none;" />`
    : '';

  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1f2937;max-width:600px;">${renderedBlocks.join('\n')}${pixel}</div>`;
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}
