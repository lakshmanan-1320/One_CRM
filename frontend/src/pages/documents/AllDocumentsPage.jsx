import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Eye, FileText, Pencil, PenLine, Plus, Search, Trash2, Upload, X, CalendarDays, Files, FileUp, Clock3, Filter, Folder, BellRing } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import { createPdfBlob, safeFilename, saveBlob } from './documentPdf';
import './DocumentsPage.css';

const unwrap = (response) => response.data?.data ?? response.data;
const dateLabel = (value) => value ? new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'â€”';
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
    if (!window.confirm(`Delete â€œ${document.title}â€?`)) return;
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

  return <main className="documents-page">
    <header className="documents-page-header"><div><span className="documents-eyebrow">WORKSPACE</span><h1>Documents</h1><p>Build, upload, preview and download your documents.</p></div><div className="documents-list-actions"><input ref={fileInput} type="file" accept=".pdf,.doc,.docx,.txt,.rtf,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,application/rtf" multiple hidden onChange={uploadFiles} /><button type="button" className="documents-secondary-button" onClick={() => fileInput.current?.click()} disabled={uploading}><Upload size={16} />{uploading ? 'Uploadingâ€¦' : 'Fetch Files'}</button><Link className="documents-primary-button" to="/module/documents/builder"><Plus size={17} /> New document</Link></div></header>
    <section className="documents-metrics" aria-label="Document summary"><article><span className="documents-metric-icon blue"><Files size={19}/></span><div><strong>{metrics.total}</strong><span>All Documents</span></div></article><article><span className="documents-metric-icon violet"><FileText size={19}/></span><div><strong>{metrics.builder}</strong><span>Built in CRM</span></div></article><article><span className="documents-metric-icon amber"><FileUp size={19}/></span><div><strong>{metrics.uploaded}</strong><span>Uploaded Files</span></div></article><article><span className="documents-metric-icon green"><Clock3 size={19}/></span><div><strong>{metrics.recent}</strong><span>Updated in 30 Days</span></div></article></section>
    <section className="documents-card">
      <div className="documents-toolbar"><div><h2>All Documents</h2><span>{filtered.length} of {documents.length} saved</span></div></div>
      {expiryReminders.length > 0 && <aside className="documents-expiry-reminders"><BellRing size={17}/><div><strong>{expiryReminders.length} expiry reminder{expiryReminders.length === 1 ? '' : 's'}</strong><span>{expiryReminders.slice(0, 3).map(item => `${item.title} (${item.daysLeft < 0 ? `${Math.abs(item.daysLeft)}d overdue` : item.daysLeft === 0 ? 'today' : `${item.daysLeft}d left`})`).join(' Â· ')}{expiryReminders.length > 3 ? ` Â· +${expiryReminders.length - 3} more` : ''}</span></div></aside>}
      <div className="documents-filters"><label className="documents-search"><Search size={16} /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Search documents" /></label><label><Filter size={15}/><select value={typeFilter} onChange={event => { setTypeFilter(event.target.value); setPage(1); }}><option value="all">All types</option><option value="builder">Built in CRM</option><option value="uploaded">Uploaded files</option></select></label><label><Folder size={15}/><select aria-label="Filter by category" value={categoryFilter} onChange={event => { setCategoryFilter(event.target.value); setPage(1); }}><option value="all">All folders</option>{CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}</select></label><select aria-label="Filter by creator" value={creatorFilter} onChange={event => { setCreatorFilter(event.target.value); setPage(1); }}><option value="all">All creators</option>{creators.map(name => <option key={name} value={name}>{name}</option>)}</select><label className="documents-date"><CalendarDays size={15}/><input aria-label="Updated from" type="date" value={fromDate} onChange={event => { setFromDate(event.target.value); setPage(1); }}/></label><label className="documents-date"><CalendarDays size={15}/><input aria-label="Updated to" type="date" value={toDate} onChange={event => { setToDate(event.target.value); setPage(1); }}/></label><button type="button" className="documents-reset" onClick={resetFilters}>Reset</button></div>
      {loading ? <div className="documents-empty">Loading documentsâ€¦</div> : filtered.length === 0 ? <div className="documents-empty"><FileText size={30} /><strong>{documents.length ? 'No matching documents' : 'No documents yet'}</strong><span>Start with a template or upload a file from your computer.</span><div className="documents-empty-actions"><Link to="/module/documents/builder">Open Document Builder</Link><button type="button" onClick={() => fileInput.current?.click()}>Fetch Files</button></div></div> : <div className="documents-table-wrap"><table className="documents-table"><thead><tr><th>Document</th><th>Type</th><th>Folder</th><th>Signing</th><th>Expiry</th><th>Created by</th><th>Last updated</th><th /></tr></thead><tbody>{pageRows.map((item) => { const isPdf = item.source_type !== 'uploaded' || item.mime_type === 'application/pdf' || item.original_filename?.toLowerCase().endsWith('.pdf') || item.has_editable_content; return <tr key={item.id}><td><span className="documents-title-link"><span className="documents-file-icon"><FileText size={17} /></span>{item.title}</span></td><td>{item.source_type === 'uploaded' ? item.original_filename?.split('.').pop()?.toUpperCase() || 'FILE' : item.template_key.replaceAll('-', ' ')}</td><td><select className="documents-inline-select" aria-label={`Category for ${item.title}`} value={item.category || 'Other'} onChange={event => updateQuickMetadata(item, 'category', event.target.value)}>{CATEGORIES.map(category => <option key={category}>{category}</option>)}</select></td><td><select className={`documents-inline-select documents-signature-status status-${item.signature_status || 'not_required'}`} aria-label={`Signing status for ${item.title}`} value={item.signature_status || 'not_required'} onChange={event => updateQuickMetadata(item, 'signatureStatus', event.target.value)}>{SIGNATURE_STATUSES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></td><td>{item.expiry_date ? dateLabel(item.expiry_date) : '—'}</td><td><span className="documents-creator-name">{item.created_by_name || 'Unknown user'}</span><small className="documents-creator-role">({item.created_by_role || 'Role unavailable'})</small></td><td>{dateLabel(item.updated_at)}</td><td className="documents-row-actions">{isPdf && <button type="button" onClick={() => openPdf(item)} disabled={busyDocument === item.id} title="Preview PDF"><Eye size={16} /><span>{busyDocument === item.id ? 'Openingâ€¦' : 'Open'}</span></button>}<button type="button" onClick={() => download(item)} disabled={busyDocument === item.id} title="Download to your computer"><ArrowDownToLine size={16} /><span>Download</span></button>{(item.source_type !== 'uploaded' || item.has_editable_content) && <button type="button" onClick={() => startSignatureCapture(item)} title="Capture an electronic signature"><PenLine size={16}/><span>{item.has_signature ? 'Resign' : 'Sign'}</span></button>}<button type="button" onClick={() => openMetadata(item)} title="Edit expiry and reminder details"><Folder size={16}/><span>Details</span></button><button type="button" onClick={() => navigate(`/module/documents/${item.id}/edit`)} title="Edit document content in Document Builder"><Pencil size={16} /><span>Edit</span></button><button type="button" onClick={() => remove(item)} title="Delete document"><Trash2 size={16} /></button></td></tr>; })}</tbody></table><div className="documents-pagination"><span>Page {page} of {pageCount} Â· {filtered.length} documents</span><button disabled={page <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}>Previous</button>{Array.from({length:pageCount},(_,index)=>index+1).map(number=><button key={number} aria-current={page === number ? 'page' : undefined} className={page === number ? 'active' : ''} onClick={() => setPage(number)}>{number}</button>)}<button disabled={page >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}>Next</button></div></div>}
    </section>
    {preview && <div className="documents-preview-overlay" role="dialog" aria-modal="true" aria-label={`PDF preview: ${preview.title}`}><header><div><FileText size={17} /><strong>{preview.title}</strong></div><button type="button" onClick={closePreview} aria-label="Close PDF preview"><X size={18} /></button></header><iframe title={`PDF preview: ${preview.title}`} src={preview.url} />
    </div>}
    {editingMetadata && <div className="documents-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditingMetadata(null); }}><form className="documents-metadata-modal" role="dialog" aria-modal="true" aria-labelledby="documents-metadata-title" onSubmit={saveMetadata}><header><div><Folder size={18}/><div><h2 id="documents-metadata-title">Document details</h2><span>{editingMetadata.title}</span></div></div><button type="button" onClick={() => setEditingMetadata(null)} aria-label="Close"><X size={18}/></button></header><label>Folder / category<select value={metadataForm.category} onChange={event => setMetadataForm(form => ({ ...form, category: event.target.value }))}>{CATEGORIES.map(category => <option key={category}>{category}</option>)}</select></label><label>Signing status<select value={metadataForm.signatureStatus} onChange={event => setMetadataForm(form => ({ ...form, signatureStatus: event.target.value }))}>{SIGNATURE_STATUSES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label>Contract expiry date<input type="date" value={metadataForm.expiryDate} onChange={event => setMetadataForm(form => ({ ...form, expiryDate: event.target.value }))}/></label><label>Remind me before expiry<select value={metadataForm.reminderDays} onChange={event => setMetadataForm(form => ({ ...form, reminderDays: event.target.value }))}><option value="0">On expiry date</option><option value="7">7 days before</option><option value="14">14 days before</option><option value="30">30 days before</option><option value="60">60 days before</option><option value="90">90 days before</option></select></label><p>Expiry reminders appear in this Documents workspace when the reminder window starts. Signed documents are excluded.</p><footer><button type="button" onClick={() => setEditingMetadata(null)}>Cancel</button><button type="submit">Save details</button></footer></form></div>}
    {signingDocument && <div className="documents-modal-backdrop" role="presentation"><form className="documents-signature-modal" role="dialog" aria-modal="true" aria-labelledby="documents-signature-title" onSubmit={saveSignature}><header><div><Pencil size={18}/><div><h2 id="documents-signature-title">Sign document</h2><span>{signingDocument.title}</span></div></div><button type="button" onClick={() => setSigningDocument(null)} aria-label="Close"><X size={18}/></button></header><label>Signer name<input value={signerName} onChange={event => setSignerName(event.target.value)} maxLength={160} autoComplete="name" placeholder="Enter your full name" required/></label><div className="documents-signature-pad-label"><span>Draw your signature below</span><button type="button" onClick={clearSignature}>Clear</button></div><canvas ref={signatureCanvas} width={640} height={190} className="documents-signature-canvas" aria-label="Draw signature" onPointerDown={beginSignatureStroke} onPointerMove={continueSignatureStroke} onPointerUp={endSignatureStroke} onPointerCancel={endSignatureStroke}/><label className="documents-signature-consent"><input type="checkbox" checked={signatureConfirmed} onChange={event => setSignatureConfirmed(event.target.checked)}/><span>I intend to sign this document electronically.</span></label><p>This captures your drawn signature, name, and timestamp and adds them to the CRM generated PDF.</p><footer><button type="button" onClick={() => setSigningDocument(null)}>Cancel</button><button type="submit" disabled={!signatureHasInk || !signatureConfirmed || !signerName.trim()}>Capture signature</button></footer></form></div>}
    {pendingUploads.length > 0 && <div className="documents-modal-backdrop" role="presentation"><section className="documents-upload-details-modal" role="dialog" aria-modal="true" aria-labelledby="documents-upload-details-title"><header><div><Upload size={18}/><div><h2 id="documents-upload-details-title">Review files before saving</h2><span>Choose a category and signing details for each file.</span></div></div><button type="button" onClick={() => setPendingUploads([])} aria-label="Close" disabled={uploading}><X size={18}/></button></header><div className="documents-upload-review-list">{pendingUploads.map((entry,index) => <article key={`${entry.file.name}-${index}`}><div className="documents-upload-file-name"><FileText size={17}/><div><strong>{entry.file.name}</strong><small>{(entry.file.size/1024/1024).toFixed(1)} MB</small></div></div><label>Category<select value={entry.category} onChange={event => updatePendingUpload(index,'category',event.target.value)}><option>Contracts</option><option>Proposals</option><option>Invoices</option><option>Other</option></select></label><label>Signing status<select value={entry.signatureStatus} onChange={event => updatePendingUpload(index,'signatureStatus',event.target.value)}>{SIGNATURE_STATUSES.map(([key,label]) => <option key={key} value={key}>{key === 'not_required' ? 'Unsigned / not required' : label}</option>)}</select></label><label>Expiry date<input type="date" value={entry.expiryDate} onChange={event => updatePendingUpload(index,'expiryDate',event.target.value)}/></label><label>Reminder<select value={entry.reminderDays} onChange={event => updatePendingUpload(index,'reminderDays',Number(event.target.value))}><option value={0}>On expiry</option><option value={7}>7 days before</option><option value={14}>14 days before</option><option value={30}>30 days before</option><option value={60}>60 days before</option><option value={90}>90 days before</option></select></label><button className="documents-upload-remove" type="button" title="Remove from upload" onClick={() => setPendingUploads(current => current.filter((_,itemIndex) => itemIndex !== index))} disabled={uploading}><X size={15}/></button></article>)}</div><footer><button type="button" onClick={() => setPendingUploads([])} disabled={uploading}>Cancel</button><button type="button" onClick={savePendingUploads} disabled={uploading}>{uploading ? 'Saving files…' : `Save ${pendingUploads.length} file${pendingUploads.length === 1 ? '' : 's'}`}</button></footer></section></div>}
  </main>;
}
