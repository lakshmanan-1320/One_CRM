import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Bold, Check, Download, Eye, FileText, Italic, List, ListOrdered, Pencil, Plus, Save, Trash2, Underline } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import { createPdfBlob, safeFilename, saveBlob } from './documentPdf';
import { importDocumentContent } from './importDocumentContent';
import { PageHeader } from '../../components/ui/PageHeader';
import './DocumentsPage.css';
import './documents-redesign.css';

const unwrap = (response) => response.data?.data ?? response.data;
const TEMPLATES = {
  professional: { label: 'Professional', primaryColor: '#244a73', textColor: '#243247', mutedColor: '#718096', header: '<h2>Company name</h2><p>Address · Email · Phone</p>', body: '<h1>Document title</h1><p>Start writing your document here. Use the formatting toolbar to create clear, professional content.</p>', footer: '<p>Confidential · Prepared for your customer</p>' },
  proposal: { label: 'Business Proposal', primaryColor: '#087e8b', textColor: '#263746', mutedColor: '#627985', header: '<h2>BUSINESS PROPOSAL</h2><p>Prepared by Company name</p>', body: '<h1>Proposal title</h1><p>Prepared for: Client name</p><h2>Executive summary</h2><p>Describe the opportunity and the outcome you propose.</p><h2>Scope and deliverables</h2><p>List the work, milestones, and deliverables.</p><h2>Investment</h2><p>Enter pricing and payment terms.</p>', footer: '<p>We look forward to working together.</p>' },
  letter: { label: 'Business Letter', primaryColor: '#315c3b', textColor: '#26372a', mutedColor: '#718076', header: '<h2>Company name</h2><p>Address · Email · Phone</p>', body: '<p>Date</p><p>Recipient name<br>Recipient address</p><p>Dear Recipient,</p><p>Write your letter here.</p><p>Sincerely,</p><p>Your name<br>Your title</p>', footer: '<p>Company name</p>' },
};
const TEMPLATE_HELP = {
  professional: 'A clean layout for reports and everyday business documents.',
  proposal: 'A ready-made structure for pitching work, scope, and pricing.',
  letter: 'A familiar format for customer and business correspondence.',
};
const allowedTags = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'div', 'span', 'hr']);
function cleanHtml(value) { return String(value || '').replace(/<(script|style|iframe|object|embed|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi, '').replace(/<(script|style|iframe|object|embed|svg|math)[^>]*\/?>/gi, '').replace(/<\/?([a-z][a-z0-9-]*)\b([^>]*)>/gi, (tag, name, attrs) => { const tagName = name.toLowerCase(); if (!allowedTags.has(tagName)) return ''; if (tag.startsWith('</')) return `</${tagName}>`; const align = String(attrs || '').match(/\bstyle\s*=\s*["'][^"']*text-align\s*:\s*(left|center|right|justify)[^"']*["']/i)?.[1]; return `<${tagName}${align ? ` style="text-align:${align.toLowerCase()}"` : ''}${['br', 'hr'].includes(tagName) ? ' />' : '>'}`; }); }
function RichField({ label, value, onChange, className = '', placeholder }) {
  const ref = useRef(null);
  const previousValue = useRef(value);
  const lastTypedValue = useRef(null);
  const initialized = useRef(false);
  useEffect(() => {
    if (!ref.current) return;
    if (!initialized.current) {
      ref.current.innerHTML = value || '';
      initialized.current = true;
      previousValue.current = value;
      return;
    }
    if (value === previousValue.current) return;
    // Keep the browser's live editing DOM intact after keystrokes. Replacing
    // innerHTML on every state update resets the caret and makes typing hard.
    if (value !== lastTypedValue.current) ref.current.innerHTML = value || '';
    previousValue.current = value;
    lastTypedValue.current = null;
  }, [value]);
  return <section className={`document-rich-field ${className}`}><span>{label}</span><div ref={ref} role="textbox" aria-label={label} aria-multiline="true" contentEditable suppressContentEditableWarning spellCheck onInput={(event) => { const next = cleanHtml(event.currentTarget.innerHTML); lastTypedValue.current = next; onChange(next); }} data-placeholder={placeholder} /></section>;
}
function PreviewField({ value }) { return <div dangerouslySetInnerHTML={{ __html: cleanHtml(value) }} />; }
export default function DocumentBuilderPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: '', templateKey: 'professional', headerHtml: TEMPLATES.professional.header, bodyHtml: TEMPLATES.professional.body, pages: [TEMPLATES.professional.body], footerHtml: TEMPLATES.professional.footer, style: { ...TEMPLATES.professional }, category: 'Other', signatureStatus: 'not_required', expiryDate: '', reminderDays: 30 });
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [preview, setPreview] = useState(false);
  const [ocrRequest, setOcrRequest] = useState(null);
  const [ocrLanguage, setOcrLanguage] = useState('eng');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState({ status: 'Preparing OCR…', progress: 0 });
  useEffect(() => {
    if (!id) return;
    let active = true;
    (async () => {
      try {
        const doc = unwrap(await axiosClient.get(`/documents/${id}`));
        let pages = doc.pages_html;
        if (typeof pages === 'string') { try { pages = JSON.parse(pages); } catch { pages = null; } }
        if ((!Array.isArray(pages) || !pages.length || !pages.some(page => String(page || '').trim())) && doc.source_type === 'uploaded') {
          const file = await axiosClient.get(`/documents/${id}/file`, { responseType: 'blob' });
          const imported = await importDocumentContent(file.data, doc.original_filename);
          if (imported.needsOcr) { if (active) setOcrRequest({ document: doc, file: file.data }); return; }
          pages = imported.pages;
          toast.info(imported.notice, { autoClose: 7000 });
        }
        if (!Array.isArray(pages) || !pages.length) pages = [doc.body_html || ''];
        if (active) setForm({ ...doc, pages, bodyHtml: pages[0] || '', category: doc.category || 'Other', signatureStatus: doc.signature_status || 'not_required', expiryDate: doc.expiry_date ? String(doc.expiry_date).slice(0, 10) : '', reminderDays: doc.reminder_days ?? 30, style: { ...(TEMPLATES[doc.template_key] || TEMPLATES.professional), ...doc.style } });
      } catch (error) {
        toast.error(error.response?.data?.error?.message || error.message || 'Unable to open document.');
        if (active) navigate('/module/documents');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [id]);
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const setPage = (index, value) => setForm((current) => { const pages = [...current.pages]; pages[index] = value; return { ...current, pages, bodyHtml: pages[0] || '' }; });
  const addPage = () => setForm((current) => ({ ...current, pages: [...current.pages, '<p><br></p>'] }));
  const removePage = (index) => setForm((current) => { if (current.pages.length === 1) return current; const pages = current.pages.filter((_, pageIndex) => pageIndex !== index); return { ...current, pages, bodyHtml: pages[0] || '' }; });
  const chooseTemplate = (key) => { const template = TEMPLATES[key]; setForm((current) => ({ ...current, templateKey: key, headerHtml: template.header, bodyHtml: template.body, pages: [template.body], footerHtml: template.footer, style: { primaryColor: template.primaryColor, textColor: template.textColor, mutedColor: template.mutedColor } })); };
  const save = async () => {
    if (!form.title.trim()) { toast.error('Add a title before saving.'); return; }
    setSaving(true);
    try { if (id) await axiosClient.put(`/documents/${id}`, form); else await axiosClient.post('/documents', form); toast.success('Document saved to All Documents.'); navigate('/module/documents'); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to save document.'); }
    finally { setSaving(false); }
  };
  const exportPdf = async () => {
    setDownloading(true);
    try { saveBlob(await createPdfBlob(form), safeFilename(form.title)); toast.success('PDF downloaded.'); }
    catch (error) { toast.error(error.message || 'Unable to download PDF.'); }
    finally { setDownloading(false); }
  };
  const startOcrImport = async () => {
    if (!ocrRequest) return;
    setOcrBusy(true); setOcrProgress({ status: 'Starting OCR…', progress: 0 });
    try {
      const imported = await importDocumentContent(ocrRequest.file, ocrRequest.document.original_filename, {
        ocrLanguage,
        onOcrProgress: (progress) => setOcrProgress({ status: progress.status || 'Recognizing page…', progress: progress.progress || 0, page: progress.page, total: progress.total }),
      });
      const doc = ocrRequest.document;
      setForm({ ...doc, pages: imported.pages, bodyHtml: imported.pages[0] || '', category: doc.category || 'Other', signatureStatus: doc.signature_status || 'not_required', expiryDate: doc.expiry_date ? String(doc.expiry_date).slice(0, 10) : '', reminderDays: doc.reminder_days ?? 30, style: { ...(TEMPLATES[doc.template_key] || TEMPLATES.professional), ...doc.style } });
      setOcrRequest(null); toast.info(imported.notice, { autoClose: 8000 });
    } catch (error) { toast.error(error.message || 'Unable to read text from this scanned PDF.'); }
    finally { setOcrBusy(false); }
  };
  const command = (name, value) => { window.document.execCommand(name, false, value); };
  if (loading) return <main className="ui-page documents-page dc-builder"><div className="documents-empty">Loading document…</div></main>;
  if (ocrRequest) return <main className="ui-page documents-page dc-builder"><section className="documents-ocr-card"><div className="documents-ocr-icon"><FileText size={24}/></div><span className="documents-eyebrow">SCANNED PDF</span><h1>Recognize text to edit</h1><p>This PDF is made of scanned page images. OCR will read the pages and put the recognized text into the editor.</p><label>Recognition language<select value={ocrLanguage} onChange={event => setOcrLanguage(event.target.value)} disabled={ocrBusy}><option value="eng">English</option><option value="tam">Tamil</option><option value="eng+tam">English + Tamil</option></select></label>{ocrBusy && <div className="documents-ocr-progress"><span>{ocrProgress.status}{ocrProgress.page && ocrProgress.total ? ` (${ocrProgress.page}/${ocrProgress.total})` : ''}</span><progress max="1" value={ocrProgress.progress}/></div>}<div className="documents-ocr-actions"><Link className="documents-secondary-button" to="/module/documents">Cancel</Link><button className="documents-primary-button" type="button" onClick={startOcrImport} disabled={ocrBusy}>{ocrBusy ? 'Recognizing…' : 'Recognize and edit'}</button></div><small>First use downloads the OCR engine and language data and needs an internet connection. The PDF content stays in this browser during recognition.</small></section></main>;
  const currentStyle = form.style || TEMPLATES.professional;

  return <main className="ui-page documents-page document-builder-page dc-builder">
    <PageHeader crumbs={['Documents', id ? 'Edit document' : 'Document Builder']} title={id ? 'Edit document' : 'Document Builder'} subtitle="Choose a template, edit the page, then save or download it." icon={FileText}
      actions={<>
        <Link className="ui-btn ui-btn--ghost" to="/module/documents"><ArrowLeft size={15} /> All Documents</Link>
        <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setPreview((value) => !value)}>{preview ? <Pencil size={15} /> : <Eye size={15} />}{preview ? 'Back to editing' : 'Preview'}</button>
        <button type="button" className="ui-btn ui-btn--secondary" onClick={exportPdf} disabled={downloading}>{downloading ? 'Preparing PDF…' : <><Download size={15} /> Download PDF</>}</button>
        <button type="button" className="ui-btn ui-btn--primary" onClick={save} disabled={saving}><Save size={15} /> {saving ? 'Saving…' : 'Save document'}</button>
      </>} />
    <div className="document-steps"><span className="complete"><b>1</b> Choose a template</span><i /><span className="complete"><b>2</b> Add your content</span><i /><span><b>3</b> Save or download</span></div>
      <section className="document-builder-layout"><aside className="document-builder-settings"><div className="document-settings-section"><h2><span>1</span> Start with a template</h2><div className="document-template-list">{Object.entries(TEMPLATES).map(([key, item]) => <button type="button" key={key} className={`document-template-card ${form.templateKey === key ? 'selected' : ''}`} onClick={() => chooseTemplate(key)}><span className="document-template-icon"><FileText size={17} /></span><span><strong>{item.label}</strong><small>{TEMPLATE_HELP[key]}</small></span>{form.templateKey === key && <Check className="document-template-check" size={16} />}</button>)}</div></div><label className="document-input-label"><span>Document name</span><input value={form.title} onChange={(event) => set('title', event.target.value)} placeholder="e.g. Customer proposal" maxLength={240} /></label><div className="document-settings-section document-record-details"><h2><span>3</span> Save details</h2><label>Category<select value={form.category} onChange={event => set('category', event.target.value)}><option>Contracts</option><option>Proposals</option><option>Invoices</option><option>Other</option></select></label><label>Signing status<select value={form.signatureStatus} onChange={event => set('signatureStatus', event.target.value)}><option value="not_required">Unsigned / not required</option><option value="draft">Draft</option><option value="sent">Sent for signing</option><option value="signed">Signed</option><option value="declined">Declined</option></select></label><label>Expiry date<input type="date" value={form.expiryDate || ''} onChange={event => set('expiryDate', event.target.value)}/></label><label>Expiry reminder<select value={form.reminderDays} onChange={event => set('reminderDays', Number(event.target.value))}><option value={0}>On expiry date</option><option value={7}>7 days before</option><option value={14}>14 days before</option><option value={30}>30 days before</option><option value={60}>60 days before</option><option value={90}>90 days before</option></select></label></div><div className="document-color-fields"><label>Brand color<input type="color" value={currentStyle.primaryColor || '#244a73'} onChange={(event) => set('style', { ...currentStyle, primaryColor: event.target.value })} /></label><label>Text color<input type="color" value={currentStyle.textColor || '#243247'} onChange={(event) => set('style', { ...currentStyle, textColor: event.target.value })} /></label></div><div className="document-settings-hint"><strong>Quick tip</strong><span>Click any text on the page to edit it. Highlight text first, then choose a formatting button.</span></div></aside>
      <div className="document-editor-stage"><div className="document-paper" style={{ '--doc-primary': currentStyle.primaryColor, '--doc-text': currentStyle.textColor, '--doc-muted': currentStyle.mutedColor }}>{preview ? <div className="document-live-preview"><section className="document-live-header"><PreviewField value={form.headerHtml} /></section>{form.pages.map((page, index) => <section className="document-live-page" key={`preview-${index}`}><small>Page {index + 1}</small><PreviewField value={page} /></section>)}<section className="document-live-footer"><PreviewField value={form.footerHtml} /></section></div> : <><RichField label="Header" className="document-editor-header" value={form.headerHtml} onChange={(value) => set('headerHtml', value)} placeholder="Add your company name, logo details, and contact information" /><div className="document-format-toolbar" aria-label="Text formatting"><button type="button" title="Bold" aria-label="Bold" onMouseDown={(event) => event.preventDefault()} onClick={() => command('bold')}><Bold size={16} /></button><button type="button" title="Italic" aria-label="Italic" onMouseDown={(event) => event.preventDefault()} onClick={() => command('italic')}><Italic size={16} /></button><button type="button" title="Underline" aria-label="Underline" onMouseDown={(event) => event.preventDefault()} onClick={() => command('underline')}><Underline size={16} /></button><span /><button type="button" title="Heading" onMouseDown={(event) => event.preventDefault()} onClick={() => command('formatBlock', 'H1')}>Heading</button><button type="button" title="Subheading" onMouseDown={(event) => event.preventDefault()} onClick={() => command('formatBlock', 'H2')}>Subheading</button><span /><button type="button" title="Bulleted list" aria-label="Bulleted list" onMouseDown={(event) => event.preventDefault()} onClick={() => command('insertUnorderedList')}><List size={16} /></button><button type="button" title="Numbered list" aria-label="Numbered list" onMouseDown={(event) => event.preventDefault()} onClick={() => command('insertOrderedList')}><ListOrdered size={16} /></button><span /><button type="button" title="Align left" onMouseDown={(event) => event.preventDefault()} onClick={() => command('justifyLeft')}>Left</button><button type="button" title="Center" onMouseDown={(event) => event.preventDefault()} onClick={() => command('justifyCenter')}>Center</button><button type="button" title="Align right" onMouseDown={(event) => event.preventDefault()} onClick={() => command('justifyRight')}>Right</button></div><div className="document-editable-pages">{form.pages.map((page, index) => <section className="document-editable-page" key={`page-${index}`}><div className="document-editable-page-heading"><strong>Page {index + 1}</strong><span>{index === 0 ? 'First page' : 'Separate page in PDF'}</span>{form.pages.length > 1 && <button type="button" onClick={() => removePage(index)} aria-label={`Remove page ${index + 1}`} title={`Remove page ${index + 1}`}><Trash2 size={14} /></button>}</div><RichField label={`Page ${index + 1} content`} className="document-editor-body" value={page} onChange={(value) => setPage(index, value)} placeholder="Click here and start typing…" /></section>)}</div><button type="button" className="document-add-page-button" onClick={addPage}><Plus size={16} /> Add another page</button><RichField label="Footer" className="document-editor-footer" value={form.footerHtml} onChange={(value) => set('footerHtml', value)} placeholder="Add a footer, page note, or confidentiality statement" /></>}</div><p className="document-editor-caption">{preview ? 'Preview — page breaks are included in the PDF.' : 'Each page here becomes a separate page in your PDF. Add a page whenever you need more space.'}</p></div></section>
  </main>;
}
