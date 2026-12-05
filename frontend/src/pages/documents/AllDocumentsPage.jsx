import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Eye, FileText, Pencil, PenLine, Plus, Search, Trash2, Upload, X, CalendarDays, Files, FileUp, Clock3, Filter, Folder, BellRing } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import { createPdfBlob, safeFilename, saveBlob } from './documentPdf';
import { PageHeader } from '../../components/ui/PageHeader';
import { SegmentedTabs } from '../../components/ui/SegmentedTabs';
import { StatusChip } from '../../components/ui/StatusChip';
import { Avatar } from '../../components/ui/Avatar';
import { Modal } from '../../components/ui/Modal';
import './DocumentsPage.css';
import './documents-redesign.css';

const unwrap = (response) => response.data?.data ?? response.data;
const dateLabel = (value) => value ? new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
const PAGE_SIZE = 10;
const CATEGORIES = ['Contracts', 'Proposals', 'Invoices', 'Other'];
const SIGNATURE_STATUSES = [['not_required', 'Not required'], ['draft', 'Draft'], ['sent', 'Sent for signing'], ['signed', 'Signed'], ['declined', 'Declined']];

export default function AllDocumentsPage() {
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const signatureCanvas = useRef(null);
  const drawingSignature = useRef(false);
  const [documents, setDocuments] = useState([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [creatorFilter, setCreatorFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [pendingUploads, setPendingUploads] = useState([]);
  const [busyDocument, setBusyDocument] = useState('');
  const [preview, setPreview] = useState(null);
  const [editingMetadata, setEditingMetadata] = useState(null);
  const [signingDocument, setSigningDocument] = useState(null);
  const [signerName, setSignerName] = useState('');
  const [signatureHasInk, setSignatureHasInk] = useState(false);
  const [signatureConfirmed, setSignatureConfirmed] = useState(false);
  const [metadataForm, setMetadataForm] = useState({ category: 'Other', signatureStatus: 'not_required', expiryDate: '', reminderDays: '30' });
  const load = async () => {
    setLoading(true);
    try { setDocuments(unwrap(await axiosClient.get('/documents')) || []); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to load documents.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);
  const creators = useMemo(() => [...new Set(documents.map(item => item.created_by_name).filter(Boolean))].sort(), [documents]);
  const filtered = useMemo(() => documents.filter((item) => {
    const updated = item.updated_at ? new Date(item.updated_at) : null;
    return item.title.toLowerCase().includes(query.trim().toLowerCase())
      && (typeFilter === 'all' || (typeFilter === 'uploaded' ? item.source_type === 'uploaded' : item.source_type !== 'uploaded'))
      && (categoryFilter === 'all' || item.category === categoryFilter)
      && (creatorFilter === 'all' || item.created_by_name === creatorFilter)
      && (!fromDate || (updated && updated >= new Date(`${fromDate}T00:00:00`)))
      && (!toDate || (updated && updated <= new Date(`${toDate}T23:59:59.999`)));
  }), [documents, query, typeFilter, categoryFilter, creatorFilter, fromDate, toDate]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  useEffect(() => { setPage(current => Math.min(current, pageCount)); }, [pageCount]);
  const recentCutoff = new Date(); recentCutoff.setDate(recentCutoff.getDate() - 30);
  const metrics = { total: documents.length, builder: documents.filter(item => item.source_type !== 'uploaded').length, uploaded: documents.filter(item => item.source_type === 'uploaded').length, recent: documents.filter(item => item.updated_at && new Date(item.updated_at) >= recentCutoff).length };
  const resetFilters = () => { setQuery(''); setTypeFilter('all'); setCategoryFilter('all'); setCreatorFilter('all'); setFromDate(''); setToDate(''); setPage(1); };
  const openMetadata = (item) => {
    setEditingMetadata(item);
    setMetadataForm({ category: item.category || 'Other', signatureStatus: item.signature_status || 'not_required', expiryDate: item.expiry_date ? String(item.expiry_date).slice(0, 10) : '', reminderDays: String(item.reminder_days ?? 30) });
  };
  const startSignatureCapture = (item) => {
    setSigningDocument(item); setSignerName(''); setSignatureHasInk(false); setSignatureConfirmed(false);
  };
  const signaturePoint = (event) => {
    const rect = signatureCanvas.current.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * signatureCanvas.current.width / rect.width, y: (event.clientY - rect.top) * signatureCanvas.current.height / rect.height };
  };
  const beginSignatureStroke = (event) => {
    const canvas = signatureCanvas.current;
    if (!canvas) return;
    event.preventDefault(); canvas.setPointerCapture(event.pointerId);
    const point = signaturePoint(event); const context = canvas.getContext('2d');
    context.beginPath(); context.moveTo(point.x, point.y); context.lineWidth = 3; context.lineCap = 'round'; context.lineJoin = 'round'; context.strokeStyle = '#173b64';
    drawingSignature.current = true;
  };
  const continueSignatureStroke = (event) => {
    if (!drawingSignature.current || !signatureCanvas.current) return;
    const point = signaturePoint(event); const context = signatureCanvas.current.getContext('2d');
    context.lineTo(point.x, point.y); context.stroke(); setSignatureHasInk(true);
  };
  const endSignatureStroke = () => { drawingSignature.current = false; };
  const clearSignature = () => {
    const canvas = signatureCanvas.current;
    if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    setSignatureHasInk(false);
  };
  const saveSignature = async (event) => {
    event.preventDefault();
    if (!signatureCanvas.current || !signatureHasInk || !signatureConfirmed || !signerName.trim()) { toast.error('Draw your signature, enter your name, and confirm your intent to sign.'); return; }
    try {
      await axiosClient.post(`/documents/${signingDocument.id}/signature`, { signatureData: signatureCanvas.current.toDataURL('image/png'), signerName: signerName.trim(), confirm: signatureConfirmed });
      toast.success('Signature captured and added to the document.'); setSigningDocument(null); await load();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to capture signature.'); }
  };
  const saveMetadata = async (event) => {
    event.preventDefault();
    try {
      await axiosClient.patch(`/documents/${editingMetadata.id}/metadata`, { ...metadataForm, reminderDays: Number(metadataForm.reminderDays), expiryDate: metadataForm.expiryDate || null });
      toast.success('Document details updated.'); setEditingMetadata(null); await load();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to update document details.'); }
  };
  const updateQuickMetadata = async (item, field, value) => {
    const next = { category: item.category || 'Other', signatureStatus: item.signature_status || 'not_required', expiryDate: item.expiry_date ? String(item.expiry_date).slice(0, 10) : null, reminderDays: Number(item.reminder_days ?? 30) };
    next[field] = value;
    try {
      await axiosClient.patch(`/documents/${item.id}/metadata`, next);
      setDocuments(current => current.map(document => document.id === item.id ? { ...document, category: next.category, signature_status: next.signatureStatus, expiry_date: next.expiryDate, reminder_days: next.reminderDays } : document));
      toast.success('Document details updated.');
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to update document details.'); }
  };
  const expiryReminders = documents.filter(item => item.expiry_date && item.signature_status !== 'signed').map(item => {
    const expiry = new Date(`${String(item.expiry_date).slice(0, 10)}T00:00:00`);
    const daysLeft = Math.ceil((expiry - new Date(new Date().toDateString())) / 86400000);
    return { ...item, daysLeft, reminderDue: daysLeft <= Number(item.reminder_days ?? 30) };
  }).filter(item => item.reminderDue).sort((a, b) => a.daysLeft - b.daysLeft);
  const remove = async (document) => {
    if (!window.confirm(`Delete “${document.title}”?`)) return;
    try { await axiosClient.delete(`/documents/${document.id}`); toast.success('Document deleted.'); await load(); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to delete document.'); }
  };
  const toBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
  const uploadFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    const acceptable = files.filter(file => {
      if (file.size > 8 * 1024 * 1024) { toast.error(`${file.name} is larger than 8 MB.`); return false; }
      return true;
    });
    if (acceptable.length) setPendingUploads(acceptable.map(file => ({ file, category: 'Other', signatureStatus: 'not_required', expiryDate: '', reminderDays: 30 })));
  };
  const updatePendingUpload = (index, field, value) => setPendingUploads(current => current.map((entry, entryIndex) => entryIndex === index ? { ...entry, [field]: value } : entry));
  const savePendingUploads = async () => {
    if (!pendingUploads.length) return;
    setUploading(true);
    const failed = [];
    let uploaded = 0;
    for (const entry of pendingUploads) {
      try {
        await axiosClient.post('/documents/upload', { fileName: entry.file.name, mimeType: entry.file.type, fileData: await toBase64(entry.file), category: entry.category, signatureStatus: entry.signatureStatus, expiryDate: entry.expiryDate || null, reminderDays: Number(entry.reminderDays) });
        uploaded += 1;
      } catch (error) { toast.error(error.response?.data?.error?.message || `Unable to upload ${entry.file.name}.`); failed.push(entry); }
    }
    if (uploaded) { toast.success(`${uploaded} file${uploaded === 1 ? '' : 's'} saved to All Documents.`); await load(); }
    setPendingUploads(failed); setUploading(false);
    if (!failed.length) setPendingUploads([]);
  };
  const getDownloadBlob = async (item) => {
    if (item.source_type === 'uploaded' && !item.has_editable_content) {
      const response = await axiosClient.get(`/documents/${item.id}/file`, { responseType: 'blob' });
      return response.data;
    }
    const response = await axiosClient.get(`/documents/${item.id}`);
    return createPdfBlob(unwrap(response));
  };
  const download = async (item) => {
    setBusyDocument(item.id);
    try {
      const blob = await getDownloadBlob(item);
      const filename = item.source_type === 'uploaded' && !item.has_editable_content
        ? String(item.original_filename || item.title).replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
        : safeFilename(item.title);
      saveBlob(blob, filename);
      toast.success('Download started.');
    } catch (error) { toast.error(error.response?.data?.error?.message || error.message || 'Unable to download document.'); }
    finally { setBusyDocument(''); }
  };
  const openPdf = async (item) => {
    setBusyDocument(item.id);
    try {
      const blob = await getDownloadBlob(item);
      setPreview({ id: item.id, title: item.title, url: URL.createObjectURL(blob) });
    }
    catch (error) { toast.error(error.response?.data?.error?.message || error.message || 'Unable to open document.'); }
    finally { setBusyDocument(''); }
  };
  const closePreview = () => {
    const url = preview?.url;
    setPreview(null);
    if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const folderCounts = CATEGORIES.map((category) => ({ category, count: documents.filter((item) => (item.category || 'Other') === category).length }));
  const signTone = { not_required: 'muted', draft: 'info', sent: 'warn', signed: 'ok', declined: 'bad' };
  const fileKind = (item) => (item.source_type === 'uploaded' ? (item.original_filename?.split('.').pop()?.toUpperCase() || 'FILE') : (item.template_key || 'doc').replaceAll('-', ' '));
  const isFiltered = query || typeFilter !== 'all' || categoryFilter !== 'all' || creatorFilter !== 'all' || fromDate || toDate;

  return <main className="ui-page documents-page dc-page">
    <input ref={fileInput} type="file" accept=".pdf,.doc,.docx,.txt,.rtf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,application/rtf" multiple hidden onChange={uploadFiles} />
    <PageHeader crumbs={['Documents', 'All Documents']} title="Documents" subtitle="Build, upload, preview and download your documents." icon={Files} variant="split"
      context={<div className="dc-stats">
        <div><b>{metrics.total}</b><small>All documents</small></div>
        <div><b>{metrics.builder}</b><small>Built in CRM</small></div>
        <div><b>{metrics.uploaded}</b><small>Uploaded</small></div>
        <div><b>{metrics.recent}</b><small>Updated in 30 days</small></div>
      </div>}
      actions={<>
        <button type="button" className="ui-btn ui-btn--secondary" onClick={() => fileInput.current?.click()} disabled={uploading}><Upload size={15} />{uploading ? 'Uploading…' : 'Fetch Files'}</button>
        <Link className="ui-btn ui-btn--primary" to="/module/documents/builder"><Plus size={15} /> New document</Link>
      </>} />

    <nav className="dc-folders" aria-label="Folders">
      <button type="button" className={categoryFilter === 'all' ? 'is-on' : ''} aria-pressed={categoryFilter === 'all'} onClick={() => { setCategoryFilter('all'); setPage(1); }}>
        <span className="dc-folder-icon"><Files size={18} /></span><span><b>All folders</b><small>{documents.length} files</small></span>
      </button>
      {folderCounts.map(({ category, count }, index) => <button key={category} type="button" className={categoryFilter === category ? 'is-on' : ''} aria-pressed={categoryFilter === category} onClick={() => { setCategoryFilter(categoryFilter === category ? 'all' : category); setPage(1); }}>
        <span className={`dc-folder-icon f${index}`}><Folder size={18} /></span><span><b>{category}</b><small>{count} file{count === 1 ? '' : 's'}</small></span>
      </button>)}
    </nav>

    {expiryReminders.length > 0 && <aside className="dc-reminders" aria-label="Expiry reminders">
      <span className="dc-reminders-icon"><BellRing size={17} /></span>
      <div><b>{expiryReminders.length} expiry reminder{expiryReminders.length === 1 ? '' : 's'}</b>
        <ul>{expiryReminders.slice(0, 4).map((item) => <li key={item.id}><span>{item.title}</span><StatusChip tone={item.daysLeft < 0 ? 'bad' : item.daysLeft <= 7 ? 'warn' : 'info'} label={item.daysLeft < 0 ? `${Math.abs(item.daysLeft)}d overdue` : item.daysLeft === 0 ? 'Today' : `${item.daysLeft}d left`} /></li>)}</ul>
        {expiryReminders.length > 4 && <small>+{expiryReminders.length - 4} more</small>}
      </div>
    </aside>}

    <section className="ui-card dc-filters" aria-label="Filter documents">
      <label className="ui-search dc-search"><Search size={15} /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search documents" aria-label="Search documents" /></label>
      <SegmentedTabs size="sm" label="Document type" value={typeFilter} onChange={(value) => { setTypeFilter(value); setPage(1); }} options={[{ value: 'all', label: 'All' }, { value: 'builder', label: 'Built in CRM' }, { value: 'uploaded', label: 'Uploaded' }]} />
      <select className="ui-select" aria-label="Filter by creator" value={creatorFilter} onChange={(event) => { setCreatorFilter(event.target.value); setPage(1); }}><option value="all">All creators</option>{creators.map((name) => <option key={name} value={name}>{name}</option>)}</select>
      <label className="dc-date"><CalendarDays size={14} /><input className="ui-input" aria-label="Updated from" type="date" value={fromDate} onChange={(event) => { setFromDate(event.target.value); setPage(1); }} /></label>
      <label className="dc-date"><CalendarDays size={14} /><input className="ui-input" aria-label="Updated to" type="date" value={toDate} onChange={(event) => { setToDate(event.target.value); setPage(1); }} /></label>
      {isFiltered && <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={resetFilters}>Reset</button>}
      <span className="dc-count">{filtered.length} of {documents.length}</span>
    </section>

    {loading ? <div className="ui-card dc-empty">Loading documents…</div> : filtered.length === 0 ? <div className="ui-card dc-empty">
      <span className="dc-empty-icon"><FileText size={26} /></span>
      <strong>{documents.length ? 'No matching documents' : 'No documents yet'}</strong>
      <span>Start with a template or upload a file from your computer.</span>
      <div className="dc-empty-actions"><Link className="ui-btn ui-btn--primary" to="/module/documents/builder">Open Document Builder</Link><button type="button" className="ui-btn ui-btn--secondary" onClick={() => fileInput.current?.click()}>Fetch Files</button></div>
    </div> : <>
      <div className="dc-grid">{pageRows.map((item) => {
        const isPdf = item.source_type !== 'uploaded' || item.mime_type === 'application/pdf' || item.original_filename?.toLowerCase().endsWith('.pdf') || item.has_editable_content;
        const busy = busyDocument === item.id;
        return <article key={item.id} className="ui-card dc-file">
          <button type="button" className={`dc-thumb ${item.source_type === 'uploaded' ? 'is-upload' : ''}`} onClick={() => (isPdf ? openPdf(item) : download(item))} disabled={busy} title={isPdf ? 'Preview' : 'Download'}>
            <span className="dc-sheet" aria-hidden="true"><i /><i /><i /><i /></span>
            <em>{fileKind(item)}</em>
            {item.has_signature && <span className="dc-signed"><PenLine size={12} /> Signed</span>}
          </button>
          <div className="dc-file-body">
            <h3 title={item.title}>{item.title}</h3>
            <p><Avatar name={item.created_by_name || '?'} /> <span>{item.created_by_name || 'Unknown user'}<small>{item.created_by_role || 'Role unavailable'} · {dateLabel(item.updated_at)}</small></span></p>
            <div className="dc-meta">
              <label className="dc-select"><Folder size={13} /><select aria-label={`Category for ${item.title}`} value={item.category || 'Other'} onChange={(event) => updateQuickMetadata(item, 'category', event.target.value)}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
              <label className={`dc-select tone-${signTone[item.signature_status || 'not_required']}`}><PenLine size={13} /><select aria-label={`Signing status for ${item.title}`} value={item.signature_status || 'not_required'} onChange={(event) => updateQuickMetadata(item, 'signatureStatus', event.target.value)}>{SIGNATURE_STATUSES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            </div>
            {item.expiry_date && <span className="dc-expiry"><CalendarDays size={13} /> Expires {dateLabel(item.expiry_date)}</span>}
          </div>
          <footer>
            {isPdf && <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => openPdf(item)} disabled={busy} title="Preview PDF"><Eye size={14} />{busy ? 'Opening…' : 'Open'}</button>}
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => download(item)} disabled={busy} title="Download to your computer" aria-label={`Download ${item.title}`}><ArrowDownToLine size={15} /></button>
            {(item.source_type !== 'uploaded' || item.has_editable_content) && <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => startSignatureCapture(item)} title={item.has_signature ? 'Re-sign' : 'Capture an electronic signature'} aria-label={`Sign ${item.title}`}><PenLine size={15} /></button>}
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => openMetadata(item)} title="Edit expiry and reminder details" aria-label={`Details for ${item.title}`}><Folder size={15} /></button>
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => navigate(`/module/documents/${item.id}/edit`)} title="Edit document content in Document Builder" aria-label={`Edit ${item.title}`}><Pencil size={15} /></button>
            <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm dc-danger" onClick={() => remove(item)} title="Delete document" aria-label={`Delete ${item.title}`}><Trash2 size={15} /></button>
          </footer>
        </article>;
      })}</div>
      <div className="dc-pages">
        <span>Page {page} of {pageCount} · {filtered.length} documents</span>
        <div>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
          {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={page === number ? 'page' : undefined} className={`ui-btn ui-btn--sm ${page === number ? 'ui-btn--secondary' : 'ui-btn--ghost'}`} onClick={() => setPage(number)}>{number}</button>)}
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button>
        </div>
      </div>
    </>}

    {preview && <div className="documents-preview-overlay" role="dialog" aria-modal="true" aria-label={`PDF preview: ${preview.title}`}><header><div><FileText size={17} /><strong>{preview.title}</strong></div><button type="button" onClick={closePreview} aria-label="Close PDF preview"><X size={18} /></button></header><iframe title={`PDF preview: ${preview.title}`} src={preview.url} /></div>}

    <Modal open={Boolean(editingMetadata)} onClose={() => setEditingMetadata(null)} title="Document details" subtitle={editingMetadata?.title}
      footer={<><button type="button" className="ui-btn ui-btn--ghost" onClick={() => setEditingMetadata(null)}>Cancel</button><button type="submit" form="dc-metadata-form" className="ui-btn ui-btn--primary">Save details</button></>}>
      <form id="dc-metadata-form" className="dc-form" onSubmit={saveMetadata}>
        <label className="ui-field"><span>Folder / category</span><select className="ui-select" value={metadataForm.category} onChange={(event) => setMetadataForm((form) => ({ ...form, category: event.target.value }))}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
        <label className="ui-field"><span>Signing status</span><select className="ui-select" value={metadataForm.signatureStatus} onChange={(event) => setMetadataForm((form) => ({ ...form, signatureStatus: event.target.value }))}>{SIGNATURE_STATUSES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="ui-field"><span>Contract expiry date</span><input className="ui-input" type="date" value={metadataForm.expiryDate} onChange={(event) => setMetadataForm((form) => ({ ...form, expiryDate: event.target.value }))} /></label>
        <label className="ui-field"><span>Remind me before expiry</span><select className="ui-select" value={metadataForm.reminderDays} onChange={(event) => setMetadataForm((form) => ({ ...form, reminderDays: event.target.value }))}><option value="0">On expiry date</option><option value="7">7 days before</option><option value="14">14 days before</option><option value="30">30 days before</option><option value="60">60 days before</option><option value="90">90 days before</option></select></label>
        <p className="dc-hint dc-span">Expiry reminders appear in this Documents workspace when the reminder window starts. Signed documents are excluded.</p>
      </form>
    </Modal>

    <Modal open={Boolean(signingDocument)} onClose={() => setSigningDocument(null)} size="lg" title="Sign document" subtitle={signingDocument?.title} closeOnBackdrop={false}
      footer={<><button type="button" className="ui-btn ui-btn--ghost" onClick={() => setSigningDocument(null)}>Cancel</button><button type="submit" form="dc-sign-form" className="ui-btn ui-btn--primary" disabled={!signatureHasInk || !signatureConfirmed || !signerName.trim()}>Capture signature</button></>}>
      <form id="dc-sign-form" className="dc-form dc-sign" onSubmit={saveSignature}>
        <label className="ui-field dc-span"><span>Signer name</span><input className="ui-input" value={signerName} onChange={(event) => setSignerName(event.target.value)} maxLength={160} autoComplete="name" placeholder="Enter your full name" required /></label>
        <div className="dc-pad-label dc-span"><span>Draw your signature below</span><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={clearSignature}>Clear</button></div>
        <canvas ref={signatureCanvas} width={640} height={190} className="documents-signature-canvas dc-span" aria-label="Draw signature" onPointerDown={beginSignatureStroke} onPointerMove={continueSignatureStroke} onPointerUp={endSignatureStroke} onPointerCancel={endSignatureStroke} />
        <label className="dc-consent dc-span"><input type="checkbox" checked={signatureConfirmed} onChange={(event) => setSignatureConfirmed(event.target.checked)} /><span>I intend to sign this document electronically.</span></label>
        <p className="dc-hint dc-span">This captures your drawn signature, name, and timestamp and adds them to the CRM generated PDF.</p>
      </form>
    </Modal>

    <Modal open={pendingUploads.length > 0} onClose={() => { if (!uploading) setPendingUploads([]); }} size="lg" title="Review files before saving" subtitle="Choose a category and signing details for each file."
      footer={<><button type="button" className="ui-btn ui-btn--ghost" onClick={() => setPendingUploads([])} disabled={uploading}>Cancel</button><button type="button" className="ui-btn ui-btn--primary" onClick={savePendingUploads} disabled={uploading}>{uploading ? 'Saving files…' : `Save ${pendingUploads.length} file${pendingUploads.length === 1 ? '' : 's'}`}</button></>}>
      <div className="dc-uploads">{pendingUploads.map((entry, index) => <article key={`${entry.file.name}-${index}`}>
        <header><span className="dc-folder-icon"><FileText size={16} /></span><div><b>{entry.file.name}</b><small>{(entry.file.size / 1024 / 1024).toFixed(1)} MB</small></div>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" title="Remove from upload" aria-label={`Remove ${entry.file.name}`} onClick={() => setPendingUploads((current) => current.filter((_, itemIndex) => itemIndex !== index))} disabled={uploading}><X size={15} /></button></header>
        <label className="ui-field"><span>Category</span><select className="ui-select" value={entry.category} onChange={(event) => updatePendingUpload(index, 'category', event.target.value)}>{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
        <label className="ui-field"><span>Signing status</span><select className="ui-select" value={entry.signatureStatus} onChange={(event) => updatePendingUpload(index, 'signatureStatus', event.target.value)}>{SIGNATURE_STATUSES.map(([key, label]) => <option key={key} value={key}>{key === 'not_required' ? 'Unsigned / not required' : label}</option>)}</select></label>
        <label className="ui-field"><span>Expiry date</span><input className="ui-input" type="date" value={entry.expiryDate} onChange={(event) => updatePendingUpload(index, 'expiryDate', event.target.value)} /></label>
        <label className="ui-field"><span>Reminder</span><select className="ui-select" value={entry.reminderDays} onChange={(event) => updatePendingUpload(index, 'reminderDays', Number(event.target.value))}><option value={0}>On expiry</option><option value={7}>7 days before</option><option value={14}>14 days before</option><option value={30}>30 days before</option><option value={60}>60 days before</option><option value={90}>90 days before</option></select></label>
      </article>)}</div>
    </Modal>
  </main>;
}
