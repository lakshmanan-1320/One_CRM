/**
 * frontend/src/features/catalog/components/CatalogImportModal.jsx
 *
 * Excel / CSV Bulk Import Modal for Products & Services.
 * Includes downloadable custom sample template and real-time error reporting.
 */

import React, { useState } from 'react';
import { X, UploadCloud, Download, CheckCircle, AlertTriangle, FileSpreadsheet } from 'lucide-react';
import useCatalogStore from '../store/useCatalogStore';

export default function CatalogImportModal({ isOpen, onClose }) {
  const { importItems, downloadTemplate, isImporting } = useCatalogStore();

  const [selectedFile, setSelectedFile] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [isDownloading, setIsDownloading] = useState(false);

  if (!isOpen) return null;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setImportResult(null);
      setErrorMessage('');
    }
  };

  const handleDownload = async () => {
    try {
      setIsDownloading(true);
      await downloadTemplate();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to download sample template');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMessage('Please select an Excel or CSV file to upload.');
      return;
    }

    try {
      setErrorMessage('');
      const res = await importItems(selectedFile);
      setImportResult(res);
      setSelectedFile(null);
    } catch (err) {
      setErrorMessage(err.message || 'Import failed');
    }
  };

  return (
    <div className="catalog-modal-overlay" onClick={onClose}>
      <div className="catalog-modal" style={{ maxWidth: '580px' }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="catalog-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <FileSpreadsheet size={20} color="#f26b38" />
            <h2>Import products from Excel</h2>
          </div>
          <button type="button" className="btn-icon-action" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleUpload}>
          <div className="catalog-modal-body" style={{ gap: '16px' }}>
            {/* Step 1: Download Template */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '12px 16px',
                background: 'var(--pa-fill-1, #f8fafc)',
                border: '1px solid var(--pa-line-2, #e2e8f0)',
                borderRadius: '8px',
              }}
            >
              <div>
                <strong style={{ fontSize: '13px', color: 'var(--pa-text-1, #0f172a)' }}>Need a template?</strong>
                <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
                  Download an Excel sheet pre-formatted with your industry fields.
                </p>
              </div>
              <button
                type="button"
                className="btn-catalog-secondary"
                style={{ fontSize: '12px', padding: '6px 12px' }}
                onClick={handleDownload}
                disabled={isDownloading}
              >
                <Download size={14} />
                {isDownloading ? 'Downloading...' : 'Sample Template'}
              </button>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  background: 'var(--pa-bad-bg, #fef2f2)',
                  border: '1px solid var(--pa-bad-line, #fecaca)',
                  borderRadius: '8px',
                  padding: '10px 14px',
                  color: 'var(--pa-bad, #991b1b)',
                  fontSize: '13px',
                }}
              >
                <AlertTriangle size={16} flexShrink={0} />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Import Results Box */}
            {importResult && (
              <div
                style={{
                  padding: '14px 16px',
                  background: 'var(--pa-ok-bg, #f0fdf4)',
                  border: '1px solid var(--pa-ok-line, #bbf7d0)',
                  borderRadius: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--pa-ok, #166534)', fontWeight: 600 }}>
                  <CheckCircle size={18} />
                  <span>Import Completed: {importResult.importedCount} items processed!</span>
                </div>
                {importResult.errors && importResult.errors.length > 0 && (
                  <div style={{ marginTop: '10px', fontSize: '12px', color: 'var(--pa-bad, #991b1b)' }}>
                    <p style={{ margin: '0 0 4px', fontWeight: 600 }}>Noted Warnings / Issues:</p>
                    <ul style={{ margin: 0, paddingLeft: '18px' }}>
                      {importResult.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Step 2: Upload Zone */}
            <div
              style={{
                border: '2px dashed var(--pa-line-3, #cbd5e1)',
                borderRadius: '10px',
                padding: '28px 16px',
                textAlign: 'center',
                backgroundColor: 'var(--pa-accent-tint, #fcfdfe)',
                cursor: 'pointer',
                position: 'relative',
              }}
            >
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileChange}
                style={{
                  position: 'absolute',
                  inset: 0,
                  opacity: 0,
                  cursor: 'pointer',
                  width: '100%',
                  height: '100%',
                }}
              />
              <UploadCloud size={36} color="#94a3b8" style={{ margin: '0 auto 8px' }} />
              <p style={{ margin: 0, fontWeight: 600, fontSize: '14px', color: 'var(--pa-text-1, #0f172a)' }}>
                {selectedFile ? selectedFile.name : 'Click to select or drag and drop Excel/CSV'}
              </p>
              <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
                Supports .xlsx or .csv (max 10MB)
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="catalog-modal-footer">
            <button type="button" className="btn-catalog-secondary" onClick={onClose} disabled={isImporting}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn-catalog-primary"
              disabled={!selectedFile || isImporting}
            >
              {isImporting ? 'Importing...' : 'Upload & Import'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

