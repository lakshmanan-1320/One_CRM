/**
 * frontend/src/pages/platform/tickets/components/TicketAttachments.jsx
 *
 * Rich ticket attachment list with inline visual previews, lightbox image/document viewer,
 * and direct one-click downloads for both platform staff and client users.
 */

import React, { useState, useEffect } from 'react';
import {
  Paperclip,
  Eye,
  Download,
  FileText,
  Image as ImageIcon,
  FileCode,
  File,
  X,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { ticketService } from '../../../../features/tickets/services/ticketService';

// Determine file type category from name or mime type
function getFileCategory(fileName = '', mimeType = '') {
  const ext = fileName.split('.').pop().toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  if (
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)
  ) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (['json', 'log', 'txt', 'csv', 'xml', 'md'].includes(ext)) {
    return 'text';
  }
  return 'other';
}

function formatFileSize(bytes = 0) {
  if (!bytes || isNaN(bytes)) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function TicketAttachments({ attachments = [], isTenant = false }) {
  const [downloadingId, setDownloadingId] = useState(null);
  const [previewAttachment, setPreviewAttachment] = useState(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewTextContent, setPreviewTextContent] = useState(null);

  // Clean up blob URL on close or unmount
  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        window.URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  if (!attachments || attachments.length === 0) {
    return null;
  }

  const handleDownload = async (att, e) => {
    if (e) e.stopPropagation();
    setDownloadingId(att.attachment_id);
    try {
      await ticketService.downloadAttachment(att.attachment_id, att.file_name, isTenant);
      toast.success(`Downloaded "${att.file_name}"`);
    } catch (err) {
      console.error('Attachment download failed:', err);
      toast.error(`Failed to download "${att.file_name}".`);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleOpenPreview = async (att) => {
    const category = getFileCategory(att.file_name, att.file_type);
    setPreviewAttachment(att);
    setIsLoadingPreview(true);
    setPreviewTextContent(null);

    // Clean up previous blob URL
    if (previewBlobUrl) {
      window.URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }

    try {
      const blobUrl = await ticketService.getAttachmentBlobUrl(att.attachment_id, isTenant);
      setPreviewBlobUrl(blobUrl);

      // If text/log/json, also fetch text content for inline viewer
      if (category === 'text') {
        const res = await fetch(blobUrl);
        const text = await res.text();
        setPreviewTextContent(text.slice(0, 50000)); // cap at 50KB for rendering
      }
    } catch (err) {
      console.error('Failed to load attachment preview:', err);
      toast.error(`Unable to preview "${att.file_name}". Downloading directly...`);
      // Fallback: trigger download
      handleDownload(att);
      setPreviewAttachment(null);
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleClosePreview = () => {
    if (previewBlobUrl) {
      window.URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewAttachment(null);
    setPreviewTextContent(null);
  };

  return (
    <div style={{ marginBottom: '24px' }}>
      <h4
        style={{
          margin: '0 0 10px',
          fontSize: '13px',
          fontWeight: '700',
          color: 'var(--pa-text-2, #475569)',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <Paperclip size={15} color="#64748b" />
        <span>Attached Files ({attachments.length})</span>
      </h4>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '10px' }}>
        {attachments.map((att) => {
          const category = getFileCategory(att.file_name, att.file_type);
          const isDownloading = downloadingId === att.attachment_id;

          return (
            <div
              key={att.attachment_id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'var(--pa-surface-1, #ffffff)',
                border: '1px solid var(--pa-line-2, #e2e8f0)',
                borderRadius: '10px',
                padding: '10px 14px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                transition: 'all 0.15s ease',
              }}
            >
              {/* File Icon & Info */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  minWidth: 0,
                  flex: 1,
                  marginRight: '10px',
                }}
              >
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    background:
                      category === 'image'
                        ? '#eff6ff'
                        : category === 'pdf'
                        ? '#fef2f2'
                        : category === 'text'
                        ? '#f0fdf4'
                        : '#f1f5f9',
                    color:
                      category === 'image'
                        ? '#2563eb'
                        : category === 'pdf'
                        ? '#dc2626'
                        : category === 'text'
                        ? '#16a34a'
                        : '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {category === 'image' ? (
                    <ImageIcon size={18} />
                  ) : category === 'pdf' ? (
                    <FileText size={18} />
                  ) : category === 'text' ? (
                    <FileCode size={18} />
                  ) : (
                    <File size={18} />
                  )}
                </div>

                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    title={att.file_name}
                    style={{
                      fontSize: '13px',
                      fontWeight: '600',
                      color: 'var(--pa-text-1, #0f172a)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {att.file_name}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)', marginTop: '2px' }}>
                    {formatFileSize(att.file_size)}
                  </div>
                </div>
              </div>

              {/* Action Buttons: Preview & Download */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => handleOpenPreview(att)}
                  title="View / Preview file"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: '1px solid var(--pa-line-3, #cbd5e1)',
                    background: 'var(--pa-fill-1, #f8fafc)',
                    color: 'var(--pa-text-2, #334155)',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'background 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = '#e2e8f0')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = '#f8fafc')}
                >
                  <Eye size={14} />
                  <span>View</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => handleDownload(att, e)}
                  disabled={isDownloading}
                  title="Download file to computer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '6px 10px',
                    borderRadius: '6px',
                    border: '1px solid var(--pa-accent, #3b82f6)',
                    background: 'var(--pa-accent, #3b82f6)',
                    color: '#ffffff',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: isDownloading ? 'not-allowed' : 'pointer',
                    opacity: isDownloading ? 0.7 : 1,
                    transition: 'background 0.15s ease',
                  }}
                  onMouseEnter={(e) => !isDownloading && (e.currentTarget.style.background = '#2563eb')}
                  onMouseLeave={(e) => !isDownloading && (e.currentTarget.style.background = '#3b82f6')}
                >
                  {isDownloading ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  <span>{isDownloading ? 'Saving...' : 'Download'}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Lightbox / Preview Modal */}
      {previewAttachment && (
        <div
          onClick={handleClosePreview}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.75)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '24px',
            backdropFilter: 'blur(3px)',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--pa-surface-1, #ffffff)',
              borderRadius: '14px',
              maxWidth: '900px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
              overflow: 'hidden',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 20px',
                borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
                background: 'var(--pa-fill-1, #f8fafc)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                <Paperclip size={18} color="#2563eb" />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '15px',
                      fontWeight: '700',
                      color: 'var(--pa-text-1, #0f172a)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {previewAttachment.file_name}
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
                    {formatFileSize(previewAttachment.file_size)} ·{' '}
                    {getFileCategory(previewAttachment.file_name, previewAttachment.file_type).toUpperCase()}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => handleDownload(previewAttachment)}
                  disabled={downloadingId === previewAttachment.attachment_id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: '1px solid var(--pa-accent, #3b82f6)',
                    background: 'var(--pa-accent, #3b82f6)',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  <Download size={15} />
                  <span>Download</span>
                </button>

                {previewBlobUrl && (
                  <a
                    href={previewBlobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--pa-line-3, #cbd5e1)',
                      background: 'var(--pa-surface-1, #ffffff)',
                      color: 'var(--pa-text-2, #475569)',
                      fontSize: '13px',
                      fontWeight: '600',
                      textDecoration: 'none',
                    }}
                  >
                    <ExternalLink size={14} />
                    <span>Open in New Tab</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={handleClosePreview}
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '8px',
                    border: '1px solid var(--pa-line-3, #cbd5e1)',
                    background: 'var(--pa-surface-1, #ffffff)',
                    color: 'var(--pa-text-3, #64748b)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                padding: '24px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--pa-ink-solid, #0b0f19)',
                minHeight: '360px',
              }}
            >
              {isLoadingPreview ? (
                <div style={{ textAlign: 'center', color: 'var(--pa-text-4, #94a3b8)' }}>
                  <Loader2 size={32} className="spin" style={{ margin: '0 auto 12px' }} />
                  <p style={{ margin: 0, fontSize: '14px' }}>Loading attachment preview...</p>
                </div>
              ) : previewBlobUrl && getFileCategory(previewAttachment.file_name, previewAttachment.file_type) === 'image' ? (
                <img
                  src={previewBlobUrl}
                  alt={previewAttachment.file_name}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '70vh',
                    borderRadius: '8px',
                    boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
                    objectFit: 'contain',
                  }}
                />
              ) : previewBlobUrl && getFileCategory(previewAttachment.file_name, previewAttachment.file_type) === 'pdf' ? (
                <iframe
                  src={previewBlobUrl}
                  title={previewAttachment.file_name}
                  style={{
                    width: '100%',
                    height: '70vh',
                    border: 'none',
                    borderRadius: '8px',
                    background: 'var(--pa-surface-1, #ffffff)',
                  }}
                />
              ) : previewTextContent !== null ? (
                <pre
                  style={{
                    width: '100%',
                    maxHeight: '65vh',
                    overflowY: 'auto',
                    background: 'var(--pa-ink-solid, #1e293b)',
                    color: 'var(--pa-text-4, #e2e8f0)',
                    padding: '16px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontFamily: 'monospace',
                    margin: 0,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {previewTextContent}
                </pre>
              ) : (
                <div style={{ textAlign: 'center', color: 'var(--pa-text-4, #cbd5e1)', padding: '40px 20px' }}>
                  <File size={48} style={{ margin: '0 auto 16px', opacity: 0.6 }} />
                  <p style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: '600' }}>
                    Preview not directly supported for this file format.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleDownload(previewAttachment)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '10px 18px',
                      borderRadius: '8px',
                      background: 'var(--pa-accent, #3b82f6)',
                      color: '#ffffff',
                      fontSize: '13px',
                      fontWeight: '700',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    <Download size={16} />
                    <span>Download {previewAttachment.file_name}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Named export compatibility alias
export { TicketAttachments };
