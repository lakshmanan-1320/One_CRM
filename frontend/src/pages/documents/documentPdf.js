const SAFE_TAGS = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'div', 'span', 'hr']);

function cleanHtml(value) {
  return String(value || '')
    .replace(/<(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|style|iframe|object|embed|svg|math)[^>]*\/?>/gi, '')
    .replace(/<!--([\s\S]*?)-->/g, '')
    .replace(/<\/?([a-z][a-z0-9-]*)\b([^>]*)>/gi, (tag, name, attrs) => {
      const tagName = name.toLowerCase();
      if (!SAFE_TAGS.has(tagName)) return '';
      if (tag.startsWith('</')) return `</${tagName}>`;
      const align = String(attrs || '').match(/\bstyle\s*=\s*["'][^"']*text-align\s*:\s*(left|center|right|justify)[^"']*["']/i)?.[1];
      return `<${tagName}${align ? ` style="text-align:${align.toLowerCase()}"` : ''}${['br', 'hr'].includes(tagName) ? ' />' : '>'}`;
    });
}

export async function createPdfBlob(document) {
  const html2pdf = (await import('html2pdf.js')).default;
  const style = document.style || {};
  let pages = document.pages ?? document.pages_html;
  if (typeof pages === 'string') { try { pages = JSON.parse(pages); } catch { pages = null; } }
  if (!Array.isArray(pages) || !pages.length) pages = [document.body_html ?? document.bodyHtml ?? ''];
  const stage = window.document.createElement('div');
  stage.setAttribute('aria-label', 'Preparing PDF download');
  stage.style.cssText = 'position:fixed;inset:0;z-index:2147483000;overflow:auto;background:#eaf0f6;padding:18px 14px 28px';
  const status = window.document.createElement('div');
  status.textContent = 'Preparing your PDF…';
  status.style.cssText = 'position:sticky;top:0;z-index:1;width:max-content;margin:0 auto 12px;border:1px solid #dce5ef;border-radius:20px;padding:7px 14px;background:#fff;color:#405873;font:600 12px Arial,sans-serif;box-shadow:0 2px 8px #17345012';
  stage.appendChild(status);
  const root = window.document.createElement('article');
  root.style.cssText = `width:760px;max-width:100%;box-sizing:border-box;margin:0 auto;background:#fff;color:${style.textColor || 'var(--pa-accent, #243247)'};font:15px/1.7 Arial,sans-serif;box-shadow:0 8px 28px #1734501c`;
  const header = cleanHtml(document.header_html ?? document.headerHtml);
  const footer = cleanHtml(document.footer_html ?? document.footerHtml);
  const signer = String(document.signed_by_name || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const signedAt = document.signed_at ? new Date(document.signed_at).toLocaleString() : '';
  const signatureBlock = document.signature_data ? `<section class="document-signature"><strong>Signed electronically by ${signer}</strong><img src="${document.signature_data}" alt="Signature of ${signer}"><small>Signed ${signedAt}</small></section>` : '';
  root.innerHTML = pages.map((page, index) => `<section class="document-pdf-page" style="min-height:1000px;box-sizing:border-box;padding:45px 54px;${index < pages.length - 1 ? 'break-after:page;page-break-after:always;' : ''}">${index === 0 ? `<header class="document-pdf-header">${header}</header>` : ''}<main>${cleanHtml(page)}</main>${index === pages.length - 1 ? `<footer class="document-pdf-footer">${footer}</footer>${signatureBlock}` : ''}</section>`).join('');
  const pdfStyle = window.document.createElement('style');
  pdfStyle.textContent = `article h1,article h2,article h3{color:${style.primaryColor || 'var(--pa-accent-fg, #244a73)'};line-height:1.3}article h1{font-size:30px}article h2{font-size:21px}article p{margin:0 0 12px}article table{width:100%;border-collapse:collapse}article td,article th{border:1px solid #ccd5df;padding:8px}article img{max-width:100%}article ul,article ol{padding-left:24px}.document-pdf-header{min-height:92px;border-bottom:2px solid ${style.primaryColor || '#244a73'};padding-bottom:14px;margin-bottom:26px;color:${style.mutedColor || 'var(--pa-text-3, #718096)'};font-size:13px}.document-pdf-footer{border-top:1px solid #d7dee7;padding-top:12px;margin-top:28px;color:${style.mutedColor || 'var(--pa-text-3, #718096)'};font-size:12px}.document-signature{display:grid;justify-items:start;gap:5px;margin-top:24px;padding-top:10px;color:#35475b;font:12px Arial,sans-serif}.document-signature img{width:220px;height:72px;object-fit:contain;object-position:left center}.document-signature small{color:#748297;font-size:10px}`;
  root.prepend(pdfStyle);
  stage.appendChild(root);
  window.document.body.appendChild(stage);
  try {
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const worker = html2pdf().set({
      margin: [12, 12, 14, 12], image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: 'var(--pa-surface-1-solid, #ffffff)', scrollX: 0, scrollY: 0, windowWidth: 900, windowHeight: root.scrollHeight },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', 'blockquote', 'h1', 'h2'] },
    }).from(root).toPdf();
    const pdf = await worker.get('pdf');
    return pdf.output('blob');
  } finally { stage.remove(); }
}

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  window.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function showBlob(blob, targetWindow) {
  const url = URL.createObjectURL(blob);
  targetWindow.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
}

export const safeFilename = (name, extension = 'pdf') => `${String(name || 'document').replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').trim() || 'document'}.${extension}`;
