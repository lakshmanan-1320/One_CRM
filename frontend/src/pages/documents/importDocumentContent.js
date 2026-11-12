const escapeHtml = (value) => String(value || '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const editableTags = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'div', 'span', 'hr']);

function sanitizeImportedHtml(html) {
  const container = document.createElement('div');
  container.innerHTML = String(html || '');
  const visit = (parent) => {
    for (const node of [...parent.childNodes]) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = node.tagName.toLowerCase();
      if (['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math'].includes(tag)) { node.remove(); continue; }
      visit(node);
      if (!editableTags.has(tag)) { node.replaceWith(...node.childNodes); continue; }
      const align = node.getAttribute('style')?.match(/text-align\s*:\s*(left|center|right|justify)/i)?.[1];
      [...node.attributes].forEach(attribute => node.removeAttribute(attribute.name));
      if (align) node.setAttribute('style', `text-align:${align.toLowerCase()}`);
    }
  };
  visit(container);
  return container.innerHTML;
}

function plainTextPages(text) {
  return String(text || '').split('\f').map((page) => page.split(/\r?\n/).map((line) => `<p>${escapeHtml(line) || '<br>'}</p>`).join(''));
}

function rtfToText(source) {
  return String(source || '')
    .replace(/\\'[0-9a-f]{2}/gi, ' ')
    .replace(/\\u-?\d+\??/g, ' ')
    .replace(/\\(par|line|tab)\b ?/gi, (match, command) => command.toLowerCase() === 'tab' ? '    ' : '\n')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/\\[^a-z0-9]/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n');
}

export async function importDocumentContent(blob, filename, { ocrLanguage, onOcrProgress } = {}) {
  const extension = String(filename || '').split('.').pop().toLowerCase();
  if (extension === 'pdf') {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    if (!pdf.numPages) throw new Error('This PDF has no pages to edit.');
    if (pdf.numPages > 100) throw new Error('PDFs with more than 100 pages cannot be imported into the editor.');
    const pages = [];
    const missingPages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const items = content.items.filter((item) => item.str?.trim()).map((item) => ({
        text: item.str, x: item.transform?.[4] || 0, y: item.transform?.[5] || 0,
      })).sort((a, b) => b.y - a.y || a.x - b.x);
      const lines = [];
      for (const item of items) {
        let line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= 3);
        if (!line) { line = { y: item.y, items: [] }; lines.push(line); }
        line.items.push(item);
      }
      const html = lines.sort((a, b) => b.y - a.y).map((line) => `<p>${line.items.sort((a, b) => a.x - b.x).map((item) => escapeHtml(item.text)).join(' ')}</p>`).join('');
      if (!html) missingPages.push(pageNumber - 1);
      pages.push(html || null);
    }
    if (missingPages.length && !ocrLanguage) return { needsOcr: true, pages, missingPages };
    if (missingPages.length) {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker(ocrLanguage, 1, { logger: onOcrProgress });
      try {
        for (let index = 0; index < missingPages.length; index += 1) {
          const pageIndex = missingPages[index];
          onOcrProgress?.({ status: 'rendering and recognizing page', progress: (index + 1) / missingPages.length, page: index + 1, total: missingPages.length });
          const page = await pdf.getPage(pageIndex + 1);
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = Math.min(2.2, 2200 / baseViewport.width);
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
          const result = await worker.recognize(canvas);
          pages[pageIndex] = plainTextPages(result.data.text).join('') || '<p><br></p>';
          canvas.width = 0; canvas.height = 0;
        }
      } finally { await worker.terminate(); }
    }
    const textPages = pages.filter(Boolean).length;
    if (!textPages) throw new Error('No text could be recognized from this PDF. Try a clearer scan or a different OCR language.');
    return { pages: pages.map(page => page || '<p><br></p>'), notice: missingPages.length ? 'PDF text was recognized with OCR. Review the result for recognition errors.' : 'PDF text was imported. Original page styling and images may need to be recreated.' };
  }
  if (extension === 'docx') {
    const mammoth = await import('mammoth/mammoth.browser.js');
    const result = await mammoth.default.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
    if (!result.value?.trim()) throw new Error('No editable text was found in this Word file.');
    return { pages: [sanitizeImportedHtml(result.value)], notice: 'Word text and basic formatting were imported into the editor.' };
  }
  if (extension === 'txt') return { pages: plainTextPages(await blob.text()), notice: 'Text file imported for editing.' };
  if (extension === 'rtf') return { pages: plainTextPages(rtfToText(await blob.text())), notice: 'RTF text was imported. Some original formatting may need to be recreated.' };
  throw new Error('Content editing supports PDF, DOCX, TXT, and RTF files. Convert legacy .doc files to .docx first.');
}
