/**
 * frontend/src/pages/support/CreateTicketPage.jsx
 *
 * Client Admin: Create Support Ticket Page.
 * Dynamic Category/Sub-Category selection with server-side Department & Priority derivation.
 * Includes drag-and-drop file attachment support.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Send,
  UploadCloud,
  FileText,
  X,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Tag,
  Paperclip,
  Sparkles,
  LifeBuoy,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useTicketStore } from '../../features/tickets/store/useTicketStore';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusChip } from '../../components/ui/StatusChip';
import './support-pages.css';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB per file
const ALLOWED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
];

const PRIORITY_BADGES = {
  low: { label: 'Low', color: 'var(--pa-accent-fg, #2563eb)', bg: 'var(--pa-accent-tint, #eff6ff)', border: 'var(--pa-accent-line, #bfdbfe)' },
  medium: { label: 'Medium', color: 'var(--pa-warn, #d97706)', bg: 'var(--pa-warn-bg, #fef3c7)', border: 'var(--pa-warn-line, #fde68a)' },
  high: { label: 'High', color: 'var(--pa-accent-fg, #ea580c)', bg: 'var(--pa-accent-tint, #fff7ed)', border: 'var(--pa-accent-line, #fed7aa)' },
  urgent: { label: 'Urgent', color: 'var(--pa-bad, #dc2626)', bg: 'var(--pa-bad-bg, #fef2f2)', border: 'var(--pa-bad-line, #fecaca)' },
};

export default function CreateTicketPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const {
    clientCategories,
    isLoadingCategories,
    isSubmitting,
    error,
    fieldErrors,
    fetchClientCategories,
    createTicket,
    clearErrors,
  } = useTicketStore();

  // Form State
  const [subject, setSubject] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [selectedSubCategoryId, setSelectedSubCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState([]); // [{ file_name, file_size, file_type, file_content_base64 }]
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    clearErrors();
    fetchClientCategories();
  }, [fetchClientCategories, clearErrors]);

  const isOther = selectedCategoryId === '__OTHER__';

  // Find currently selected parent category
  const activeCategory = useMemo(() => {
    if (isOther) return null;
    return clientCategories.find((cat) => cat.category_id === selectedCategoryId) || null;
  }, [clientCategories, selectedCategoryId, isOther]);

  // Available sub-categories for selected parent
  const availableSubCategories = useMemo(() => {
    if (isOther) return [];
    return activeCategory?.sub_categories || [];
  }, [activeCategory, isOther]);

  // Find currently selected sub-category
  const activeSubCategory = useMemo(() => {
    if (!selectedSubCategoryId || isOther) return null;
    return availableSubCategories.find((sub) => sub.category_id === selectedSubCategoryId) || null;
  }, [availableSubCategories, selectedSubCategoryId, isOther]);

  // Derived priority preview (informational only)
  const predictedPriority = useMemo(() => {
    const raw =
      activeSubCategory?.default_priority ||
      activeCategory?.default_priority ||
      'medium';
    return raw.toLowerCase();
  }, [activeCategory, activeSubCategory]);

  // Handle Parent Category Change
  const handleCategoryChange = (e) => {
    const catId = e.target.value;
    setSelectedCategoryId(catId);
    setSelectedSubCategoryId(''); // Reset sub-category on parent change
  };

  // Convert File to Base64
  const fileToBase64 = (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
    });
  };

  // Handle File Uploads (Drag/Drop or File Picker)
  const handleAddFiles = async (filesList) => {
    const files = Array.from(filesList);
    const newAttachments = [...attachments];

    for (const file of files) {
      if (file.size > MAX_FILE_SIZE) {
        toast.error(`"${file.name}" exceeds the 5MB size limit.`);
        continue;
      }

      if (newAttachments.some((a) => a.file_name === file.name && a.file_size === file.size)) {
        continue; // Skip duplicate
      }

      try {
        const base64Data = await fileToBase64(file);
        newAttachments.push({
          file_name: file.name,
          file_size: file.size,
          file_type: file.type || 'application/octet-stream',
          file_content_base64: base64Data,
        });
      } catch (err) {
        console.error('File conversion failed:', err);
        toast.error(`Failed to process "${file.name}".`);
      }
    }

    setAttachments(newAttachments);
  };

  const handleRemoveAttachment = (index) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  // Form Submit
  const handleSubmit = async (e) => {
    e.preventDefault();
    clearErrors();

    if (!subject.trim()) {
      toast.error('Please enter a ticket subject.');
      return;
    }

    if (!selectedCategoryId) {
      toast.error('Please select an issue category.');
      return;
    }

    if (!description.trim() || description.trim().length < 10) {
      toast.error('Please provide a detailed description (at least 10 characters).');
      return;
    }

    const payload = {
      subject: subject.trim(),
      category_id: isOther ? null : selectedCategoryId,
      sub_category_id: isOther ? null : (selectedSubCategoryId || null),
      is_other: isOther,
      description: description.trim(),
      attachments,
    };

    try {
      const createdTicket = await createTicket(payload);
      toast.success(
        `Support ticket ${createdTicket.ticket_number} submitted successfully!`
      );
      navigate('/support/tickets');
    } catch (err) {
      const message =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to submit support ticket.';
      toast.error(message);
    }
  };

  const descLength = description.trim().length;
  const steps = [
    { key: 'subject', label: 'Subject', hint: 'One line summary', done: Boolean(subject.trim()) },
    { key: 'category', label: 'Category', hint: 'Routes your ticket', done: Boolean(selectedCategoryId) },
    { key: 'description', label: 'Details', hint: 'At least 10 characters', done: descLength >= 10 },
    { key: 'attachments', label: 'Attachments', hint: 'Optional', done: attachments.length > 0, optional: true },
  ];
  const doneCount = steps.filter((step) => step.done && !step.optional).length;
  const ready = doneCount === 3;
  const priorityTone = { low: 'info', medium: 'warn', high: 'bad', urgent: 'bad' }[predictedPriority] || 'warn';
  const sizeLabel = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
  const fieldError = (key) => fieldErrors?.[key] && <small className="cr-error">{fieldErrors[key]}</small>;

  return (
    <div className="ui-page cr-page">
      <PageHeader
        crumbs={['Support', 'Create Ticket']}
        title="Create Support Ticket"
        subtitle="Submit an inquiry or report a technical issue. Our support and technical teams will review and resolve it promptly."
        icon={LifeBuoy}
        actions={<Link to="/support/tickets" className="ui-btn ui-btn--secondary"><ArrowLeft size={15} /> Back to Support Tickets</Link>}
      />

      {error && <div className="cr-alert" role="alert"><AlertCircle size={16} /> <span>{error}</span></div>}

      <form className="cr-layout" onSubmit={handleSubmit} noValidate>
        <ol className="ui-card cr-steps" aria-label="Progress">
          {steps.map((step, index) => <li key={step.key} className={step.done ? 'is-done' : ''}>
            <a href={`#cr-${step.key}`}><span className="cr-step-num">{step.done ? <CheckCircle2 size={15} /> : index + 1}</span><span><b>{step.label}</b><small>{step.hint}</small></span></a>
          </li>)}
          <li className="cr-progress" aria-label={`${doneCount} of 3 required steps done`}><span><i style={{ width: `${(doneCount / 3) * 100}%` }} /></span><small>{doneCount} of 3 required</small></li>
        </ol>

        <div className="cr-form">
          <section id="cr-subject" className="ui-card cr-section">
            <header><span className="cr-num">1</span><div><h2>What's the issue?</h2><p>A short, specific subject helps us triage faster.</p></div></header>
            <label className="ui-field"><span>Subject <i className="cr-req">*</i></span>
              <input id="input-ticket-subject" className="ui-input" type="text" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g., Payment retry failed on annual subscription renewal" maxLength={200} required /></label>
            {fieldError('subject')}
          </section>

          <section id="cr-category" className="ui-card cr-section">
            <header><span className="cr-num">2</span><div><h2>Classify it</h2><p>Your category decides the department and priority automatically.</p></div></header>
            <div className="cr-row">
              <label className="ui-field"><span>Issue category <i className="cr-req">*</i></span>
                <select id="select-ticket-category" className="ui-select" value={selectedCategoryId} onChange={handleCategoryChange} disabled={isLoadingCategories} required>
                  <option value="">{isLoadingCategories ? 'Loading categories…' : 'Select category'}</option>
                  {clientCategories.map((cat) => <option key={cat.category_id} value={cat.category_id}>{cat.category_name}</option>)}
                  <option value="__OTHER__">Other / Not Listed</option>
                </select></label>
              <label className="ui-field"><span>Sub-category <em className="cr-opt">Recommended</em></span>
                <select id="select-ticket-subcategory" className="ui-select" value={selectedSubCategoryId} onChange={(e) => setSelectedSubCategoryId(e.target.value)} disabled={!selectedCategoryId || isOther || availableSubCategories.length === 0}>
                  <option value="">{!selectedCategoryId ? 'First select a category above' : isOther ? 'Not needed for Other' : availableSubCategories.length ? 'Select sub-category' : 'No sub-categories'}</option>
                  {availableSubCategories.map((sub) => <option key={sub.category_id} value={sub.category_id}>{sub.category_name}</option>)}
                </select></label>
            </div>
            {fieldError('category_id')}
            {selectedCategoryId && (isOther
              ? <div className="cr-derived tone-warn"><Tag size={15} /><span>Classification</span><StatusChip tone="warn" label="Under review" /><small>Our support team will review your request, classify the issue, and assign priority.</small></div>
              : <div className="cr-derived"><Tag size={15} /><span>Derived priority</span>{PRIORITY_BADGES[predictedPriority] && <StatusChip tone={priorityTone} label={PRIORITY_BADGES[predictedPriority].label} dot />}<small>Set automatically from system classification rules</small></div>)}
          </section>

          <section id="cr-description" className="ui-card cr-section">
            <header><span className="cr-num">3</span><div><h2>Describe what happened</h2><p>Include error messages and the steps to reproduce the issue.</p></div></header>
            <label className="ui-field"><span>Description <i className="cr-req">*</i></span>
              <textarea id="textarea-ticket-description" className="ui-input cr-textarea" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Please detail the problem, error messages, and any relevant steps to reproduce the issue…" rows={7} required /></label>
            <div className="cr-meter"><span><i style={{ width: `${Math.min(100, (descLength / 10) * 100)}%` }} className={descLength >= 10 ? 'is-ok' : ''} /></span><small>{descLength >= 10 ? `${description.length} characters` : `Minimum 10 characters · ${description.length} so far`}</small></div>
            {fieldError('description')}
          </section>

          <section id="cr-attachments" className="ui-card cr-section">
            <header><span className="cr-num">4</span><div><h2>Attach evidence <em className="cr-opt">Optional</em></h2><p>Logs, screenshots or documents, up to 5 MB each.</p></div></header>
            <input ref={fileInputRef} type="file" multiple hidden accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.log,.csv,.json" onChange={(e) => { handleAddFiles(e.target.files); e.target.value = ''; }} />
            <button type="button" id="dropzone-ticket-attachments" className={`cr-drop ${isDragOver ? 'is-over' : ''}`} onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }} onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => { e.preventDefault(); setIsDragOver(false); handleAddFiles(e.dataTransfer.files); }}>
              <span className="cr-drop-icon"><UploadCloud size={22} /></span>
              <b>Click to upload or drag and drop</b>
              <small>PNG, JPG, WEBP, PDF, TXT, LOG, CSV, JSON · up to 5 MB</small>
            </button>
            {attachments.length > 0 && <ul className="cr-files">{attachments.map((file, index) => <li key={`${file.file_name}-${index}`}>
              <span className="cr-file-icon"><FileText size={15} /></span><span><b>{file.file_name}</b><small>{sizeLabel(file.file_size)}</small></span>
              <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => handleRemoveAttachment(index)} aria-label={`Remove ${file.file_name}`}><X size={14} /></button>
            </li>)}</ul>}
          </section>
        </div>

        <aside className="cr-aside">
          <section className="ui-card cr-preview">
            <h2>Ticket preview</h2>
            <dl>
              <div><dt>Subject</dt><dd>{subject.trim() || <i>Not set</i>}</dd></div>
              <div><dt>Category</dt><dd>{isOther ? 'Other / Not listed' : activeCategory ? `${activeCategory.category_name}${activeSubCategory ? ` › ${activeSubCategory.category_name}` : ''}` : <i>Not set</i>}</dd></div>
              <div><dt>Priority</dt><dd>{selectedCategoryId ? (isOther ? 'Under review' : PRIORITY_BADGES[predictedPriority]?.label || '—') : <i>From category</i>}</dd></div>
              <div><dt>Attachments</dt><dd>{attachments.length || 'None'}</dd></div>
            </dl>
            <button id="btn-submit-ticket" type="submit" className="ui-btn ui-btn--primary cr-submit" disabled={isSubmitting || !ready}>
              {isSubmitting ? <Loader2 size={15} className="sp-spin" /> : <Send size={15} />} {isSubmitting ? 'Submitting…' : 'Submit ticket'}
            </button>
            <button type="button" className="ui-btn ui-btn--ghost cr-submit" onClick={() => navigate('/support/tickets')} disabled={isSubmitting}>Cancel</button>
          </section>
          <section className="cr-routing">
            <span><Sparkles size={16} /></span>
            <div><b>Automated smart routing</b><p>You don't need to choose a department or owner. Your category and sub-category route the ticket to the right team with the right priority.</p></div>
          </section>
          <section className="cr-routing cr-help">
            <span><HelpCircle size={16} /></span>
            <div><b>Faster answers</b><p>Mention the page, the record and the time it happened. Screenshots of errors help the most.</p></div>
          </section>
        </aside>
      </form>
    </div>
  );
}
