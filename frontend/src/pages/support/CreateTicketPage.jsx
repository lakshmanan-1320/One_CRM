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
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useTicketStore } from '../../features/tickets/store/useTicketStore';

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
  low: { label: 'Low', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
  medium: { label: 'Medium', color: '#d97706', bg: '#fef3c7', border: '#fde68a' },
  high: { label: 'High', color: '#ea580c', bg: '#fff7ed', border: '#fed7aa' },
  urgent: { label: 'Urgent', color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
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

  return (
    <div style={{ width: '100%', margin: '0', padding: '0 0 60px' }}>
      {/* Back Link */}
      <div style={{ marginBottom: '16px' }}>
        <Link
          to="/support/tickets"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            color: '#64748b',
            textDecoration: 'none',
            fontSize: '14px',
            fontWeight: '600',
            transition: 'color 0.15s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = '#0f172a')}
          onMouseLeave={(e) => (e.currentTarget.style.color = '#64748b')}
        >
          <ArrowLeft size={16} />
          <span>Back to Support Tickets</span>
        </Link>
      </div>

      {/* Header Banner */}
      <div style={{ marginBottom: '24px' }}>
        <h1
          style={{
            margin: '0 0 8px',
            fontSize: '26px',
            fontWeight: '800',
            color: '#0f172a',
            letterSpacing: '-0.02em',
          }}
        >
          Create Support Ticket
        </h1>
        <p style={{ margin: 0, color: '#64748b', fontSize: '15px', lineHeight: 1.5 }}>
          Submit an inquiry or report a technical issue. Our internal support and technical teams will review and resolve it promptly.
        </p>
      </div>

      {/* System Smart-Routing Notice Banner */}
      <div
        style={{
          background: 'linear-gradient(135deg, #eff6ff 0%, #f8fafc 100%)',
          border: '1px solid #bfdbfe',
          borderRadius: '12px',
          padding: '16px 20px',
          marginBottom: '24px',
          display: 'flex',
          gap: '14px',
          alignItems: 'flex-start',
        }}
      >
        <div
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '8px',
            background: '#dbeafe',
            color: '#1d4ed8',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Sparkles size={20} />
        </div>
        <div>
          <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: '700', color: '#1e3a8a' }}>
            Automated Smart Routing
          </h4>
          <p style={{ margin: 0, fontSize: '13px', color: '#3b82f6', lineHeight: 1.5 }}>
            You don't need to choose an internal department or owner. Based on your chosen category and sub-category, our platform automatically routes the ticket to the right department with the appropriate priority.
          </p>
        </div>
      </div>

      {/* General Error Banner */}
      {error && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '10px',
            padding: '14px 18px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            color: '#991b1b',
            fontSize: '14px',
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* Main Ticket Form Card */}
      <form
        onSubmit={handleSubmit}
        id="ticket-creation-form"
        style={{
          background: '#ffffff',
          borderRadius: '16px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 20px rgba(0, 0, 0, 0.03)',
          padding: '32px',
        }}
      >
        {/* Field 1: Ticket Subject */}
        <div style={{ marginBottom: '24px' }}>
          <label
            htmlFor="ticket-subject"
            style={{
              display: 'block',
              fontSize: '14px',
              fontWeight: '700',
              color: '#1e293b',
              marginBottom: '8px',
            }}
          >
            Subject <span style={{ color: '#ef4444' }}>*</span>
          </label>
          <input
            id="ticket-subject"
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g., Payment retry failed on annual subscription renewal"
            maxLength={255}
            disabled={isSubmitting}
            style={{
              width: '100%',
              padding: '12px 16px',
              borderRadius: '10px',
              border: `1px solid ${fieldErrors.subject ? '#ef4444' : '#cbd5e1'}`,
              fontSize: '14px',
              color: '#0f172a',
              outline: 'none',
              boxSizing: 'border-box',
              transition: 'border-color 0.15s ease',
            }}
            onFocus={(e) => (e.target.style.borderColor = 'var(--accent, #f26b38)')}
            onBlur={(e) =>
              (e.target.style.borderColor = fieldErrors.subject ? '#ef4444' : '#cbd5e1')
            }
          />
          {fieldErrors.subject && (
            <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#ef4444' }}>
              {fieldErrors.subject}
            </p>
          )}
        </div>

        {/* Classification Row: Category & Sub-Category */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '20px',
            marginBottom: '24px',
          }}
        >
          {/* Field 2: Issue Category */}
          <div>
            <label
              htmlFor="ticket-category"
              style={{
                display: 'block',
                fontSize: '14px',
                fontWeight: '700',
                color: '#1e293b',
                marginBottom: '8px',
              }}
            >
              Issue Category <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <select
                id="ticket-category"
                value={selectedCategoryId}
                onChange={handleCategoryChange}
                disabled={isSubmitting || isLoadingCategories}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  borderRadius: '10px',
                  border: `1px solid ${fieldErrors.category_id ? '#ef4444' : '#cbd5e1'}`,
                  fontSize: '14px',
                  color: selectedCategoryId ? '#0f172a' : '#94a3b8',
                  outline: 'none',
                  backgroundColor: '#ffffff',
                  boxSizing: 'border-box',
                  cursor: 'pointer',
                  appearance: 'auto',
                }}
              >
                <option value="">
                  {isLoadingCategories ? 'Loading categories...' : 'Select Category'}
                </option>
                {clientCategories.map((cat) => (
                  <option key={cat.category_id} value={cat.category_id} style={{ color: '#0f172a' }}>
                    {cat.category_name}
                  </option>
                ))}
                <option value="__OTHER__" style={{ color: '#0f172a', fontWeight: '700' }}>
                  Other / Not Listed
                </option>
              </select>
            </div>
            {fieldErrors.category_id && (
              <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#ef4444' }}>
                {fieldErrors.category_id}
              </p>
            )}
            {isOther ? (
              <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#d97706', fontWeight: '500' }}>
                Can't find a suitable category? Select Other / Not Listed and describe your issue.
              </p>
            ) : activeCategory?.description ? (
              <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#64748b' }}>
                {activeCategory.description}
              </p>
            ) : null}
          </div>

          {/* Field 3: Sub-Category (Cascading) */}
          <div>
            <label
              htmlFor="ticket-subcategory"
              style={{
                display: 'block',
                fontSize: '14px',
                fontWeight: '700',
                color: isOther ? '#94a3b8' : '#1e293b',
                marginBottom: '8px',
              }}
            >
              Sub-Category{' '}
              <span style={{ fontSize: '12px', fontWeight: '400', color: '#64748b' }}>
                {isOther ? '(Not Applicable)' : '(Recommended)'}
              </span>
            </label>
            <select
              id="ticket-subcategory"
              value={selectedSubCategoryId}
              onChange={(e) => setSelectedSubCategoryId(e.target.value)}
              disabled={isSubmitting || !selectedCategoryId || isOther || availableSubCategories.length === 0}
              style={{
                width: '100%',
                padding: '12px 16px',
                borderRadius: '10px',
                border: `1px solid ${fieldErrors.sub_category_id ? '#ef4444' : '#cbd5e1'}`,
                fontSize: '14px',
                color: selectedSubCategoryId ? '#0f172a' : '#94a3b8',
                outline: 'none',
                backgroundColor: !selectedCategoryId || isOther ? '#f8fafc' : '#ffffff',
                boxSizing: 'border-box',
                cursor: !selectedCategoryId || isOther ? 'not-allowed' : 'pointer',
                appearance: 'auto',
              }}
            >
              <option value="">
                {isOther
                  ? 'Not applicable for Other / Not Listed issues'
                  : !selectedCategoryId
                  ? 'First select a category above'
                  : availableSubCategories.length === 0
                  ? 'No specific sub-category (Default)'
                  : 'Select Specific Sub-Category'}
              </option>
              {!isOther &&
                availableSubCategories.map((sub) => (
                  <option key={sub.category_id} value={sub.category_id} style={{ color: '#0f172a' }}>
                    {sub.category_name}
                  </option>
                ))}
            </select>
            {fieldErrors.sub_category_id && (
              <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#ef4444' }}>
                {fieldErrors.sub_category_id}
              </p>
            )}
            {!isOther && activeSubCategory?.description && (
              <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#64748b' }}>
                {activeSubCategory.description}
              </p>
            )}
          </div>
        </div>

        {/* Priority & Classification Preview Badge */}
        {selectedCategoryId && (
          isOther ? (
            <div
              style={{
                background: '#fffbeb',
                border: '1px solid #fef3c7',
                borderRadius: '10px',
                padding: '12px 16px',
                marginBottom: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Tag size={16} color="#d97706" />
                <span style={{ fontSize: '13px', color: '#92400e', fontWeight: '600' }}>
                  Classification:
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '3px 10px',
                    borderRadius: '999px',
                    fontSize: '12px',
                    fontWeight: '700',
                    color: '#b45309',
                    background: '#fef3c7',
                    border: '1px solid #fde68a',
                    letterSpacing: '0.04em',
                  }}
                >
                  Under Review
                </span>
              </div>
              <span style={{ fontSize: '12px', color: '#b45309' }}>
                Our support team will review your request, classify the issue, and assign priority.
              </span>
            </div>
          ) : (
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                padding: '12px 16px',
                marginBottom: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Tag size={16} color="#64748b" />
                <span style={{ fontSize: '13px', color: '#475569', fontWeight: '500' }}>
                  Derived Priority:
                </span>
                {PRIORITY_BADGES[predictedPriority] && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '3px 10px',
                      borderRadius: '999px',
                      fontSize: '12px',
                      fontWeight: '700',
                      color: PRIORITY_BADGES[predictedPriority].color,
                      background: PRIORITY_BADGES[predictedPriority].bg,
                      border: `1px solid ${PRIORITY_BADGES[predictedPriority].border}`,
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    {PRIORITY_BADGES[predictedPriority].label}
                  </span>
                )}
              </div>
              <span style={{ fontSize: '12px', color: '#94a3b8' }}>
                Set automatically from system classification rules
              </span>
            </div>
          )
        )}

        {/* Field 4: Description */}
        <div style={{ marginBottom: '24px' }}>
          <label
            htmlFor="ticket-description"
            style={{
              display: 'block',
              fontSize: '14px',
              fontWeight: '700',
              color: '#1e293b',
              marginBottom: '8px',
            }}
          >
            Description <span style={{ color: '#ef4444' }}>*</span>
          </label>
          <textarea
            id="ticket-description"
            rows={6}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Please detail the problem, error messages, and any relevant steps to reproduce the issue..."
            disabled={isSubmitting}
            style={{
              width: '100%',
              padding: '14px 16px',
              borderRadius: '10px',
              border: `1px solid ${fieldErrors.description ? '#ef4444' : '#cbd5e1'}`,
              fontSize: '14px',
              lineHeight: 1.5,
              color: '#0f172a',
              outline: 'none',
              boxSizing: 'border-box',
              fontFamily: 'inherit',
              resize: 'vertical',
            }}
            onFocus={(e) => (e.target.style.borderColor = 'var(--accent, #f26b38)')}
            onBlur={(e) =>
              (e.target.style.borderColor = fieldErrors.description ? '#ef4444' : '#cbd5e1')
            }
          />
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: '6px',
            }}
          >
            {fieldErrors.description ? (
              <p style={{ margin: 0, fontSize: '12px', color: '#ef4444' }}>
                {fieldErrors.description}
              </p>
            ) : (
              <span style={{ fontSize: '12px', color: '#94a3b8' }}>
                Minimum 10 characters required
              </span>
            )}
            <span style={{ fontSize: '12px', color: '#94a3b8' }}>
              {description.length} characters
            </span>
          </div>
        </div>

        {/* Field 5: Attachments Dropzone */}
        <div style={{ marginBottom: '32px' }}>
          <label
            htmlFor="ticket-attachments"
            style={{
              display: 'block',
              fontSize: '14px',
              fontWeight: '700',
              color: '#1e293b',
              marginBottom: '8px',
            }}
          >
            Attachments{' '}
            <span style={{ fontSize: '12px', fontWeight: '400', color: '#64748b' }}>
              (Optional, max 5MB each)
            </span>
          </label>

          <input
            ref={fileInputRef}
            id="ticket-attachments"
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.log,.csv,.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files?.length) {
                handleAddFiles(e.target.files);
              }
            }}
          />

          {/* Drag & Drop Box */}
          <div
            id="dropzone-ticket-attachments"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              if (e.dataTransfer.files?.length) {
                handleAddFiles(e.dataTransfer.files);
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: `2px dashed ${isDragOver ? 'var(--accent, #f26b38)' : '#cbd5e1'}`,
              borderRadius: '12px',
              padding: '24px 20px',
              textAlign: 'center',
              background: isDragOver ? '#fff7ed' : '#f8fafc',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            <UploadCloud
              size={32}
              color={isDragOver ? 'var(--accent, #f26b38)' : '#94a3b8'}
              style={{ margin: '0 auto 8px' }}
            />
            <p style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: '600', color: '#334155' }}>
              Click to upload or drag and drop logs, screenshots, or documents
            </p>
            <p style={{ margin: 0, fontSize: '12px', color: '#94a3b8' }}>
              Supported formats: PNG, JPG, WEBP, PDF, TXT, LOG, CSV, JSON (Up to 5MB)
            </p>
          </div>

          {/* Selected Attachments List */}
          {attachments.length > 0 && (
            <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {attachments.map((att, index) => (
                <div
                  key={`${att.file_name}-${index}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <Paperclip size={16} color="#64748b" />
                    <div>
                      <span style={{ fontSize: '13px', fontWeight: '600', color: '#1e293b' }}>
                        {att.file_name}
                      </span>
                      <span style={{ fontSize: '12px', color: '#64748b', marginLeft: '8px' }}>
                        ({(att.file_size / 1024).toFixed(1)} KB)
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(index)}
                    title="Remove attachment"
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#94a3b8',
                      padding: '4px',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.color = '#ef4444')}
                    onMouseLeave={(e) => (e.currentTarget.style.color = '#94a3b8')}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Form Actions */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '12px',
            borderTop: '1px solid #e2e8f0',
            paddingTop: '20px',
          }}
        >
          <button
            type="button"
            id="btn-cancel-ticket"
            onClick={() => navigate('/support/tickets')}
            disabled={isSubmitting}
            style={{
              padding: '11px 20px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontSize: '14px',
              fontWeight: '600',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            Cancel
          </button>

          <button
            type="submit"
            id="btn-submit-ticket"
            disabled={isSubmitting}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '11px 24px',
              borderRadius: '10px',
              border: 'none',
              background: 'var(--accent, #f26b38)',
              color: '#ffffff',
              fontSize: '14px',
              fontWeight: '700',
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              opacity: isSubmitting ? 0.75 : 1,
              boxShadow: '0 4px 14px rgba(242, 107, 56, 0.25)',
              transition: 'all 0.15s ease',
            }}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={18} className="spin" style={{ animation: 'spin 1s linear infinite' }} />
                <span>Submitting Ticket...</span>
              </>
            ) : (
              <>
                <Send size={18} />
                <span>Submit Ticket</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
