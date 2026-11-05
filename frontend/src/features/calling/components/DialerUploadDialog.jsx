/**
 * frontend/src/features/calling/components/DialerUploadDialog.jsx
 *
 * Auto dialer -> "Add numbers": a 3-step wizard.
 *   1. Choose an Excel (.xlsx) or CSV file.
 *   2. Match the file's columns to the columns the phone service needs, with a preview.
 *   3. Summary: how many numbers will be called and which rows were skipped.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react';
import { useDialerStore } from '../store/useDialerStore';
import '../calling.css';

const STEPS = ['Choose file', 'Match columns', 'Done'];

export default function DialerUploadDialog({ open, campaign, setup, onClose }) {
  const readFile = useDialerStore((s) => s.readFile);
  const confirmUpload = useDialerStore((s) => s.confirmUpload);
  const isSaving = useDialerStore((s) => s.isSaving);

  const [step, setStep] = useState(0);
  const [file, setFile] = useState(null);
  const [reading, setReading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [columnMap, setColumnMap] = useState({});
  const [createLeads, setCreateLeads] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setStep(0); setFile(null); setPreview(null); setColumnMap({}); setCreateLeads(true); setResult(null); setError('');
  }, [open]);

  const columns = preview?.columns || setup?.columns || [];
  const phoneColumn = preview?.phoneColumn || setup?.phoneColumn || columns[0];

  /** The first rows as they will be sent, after matching. */
  const mappedSample = useMemo(() => (preview?.sampleRows || []).map((row) =>
    columns.map((column) => (columnMap[column] === null || columnMap[column] === undefined ? '' : row[columnMap[column]] || ''))),
  [preview, columns, columnMap]);

  if (!open || !campaign) return null;
  const busy = reading || isSaving;

  const chooseFile = (event) => {
    const picked = event.target.files?.[0] || null;
    setError('');
    if (picked && !/\.(xlsx|csv)$/i.test(picked.name)) {
      setFile(null);
      setError('Please choose an Excel (.xlsx) or CSV (.csv) file.');
      return;
    }
    if (picked && picked.size > 5 * 1024 * 1024) {
      setFile(null);
      setError('The file is larger than 5 MB. Split it into smaller files.');
      return;
    }
    setFile(picked);
  };

  const readChosenFile = async () => {
    if (!file) return;
    setReading(true);
    setError('');
    const res = await readFile(campaign.campaignId, file);
    setReading(false);
    if (!res.success) { setError(res.error); return; }
    setPreview(res.preview);
    setColumnMap(res.preview.suggestedMap || {});
    setStep(1);
  };

  const confirm = async () => {
    if (columnMap[phoneColumn] === null || columnMap[phoneColumn] === undefined) {
      setError(`Choose which column has the ${phoneColumn}.`);
      return;
    }
    setError('');
    const map = Object.fromEntries(columns.map((column) => [column, columnMap[column] ?? null]));
    const res = await confirmUpload(campaign.campaignId, preview.uploadId, { columnMap: map, createLeads });
    if (!res.success) { setError(res.error); return; }
    setResult(res.result);
    setStep(2);
  };

  return (
    <div className="call-modal-overlay" role="presentation" onClick={() => !busy && onClose()}>
      <div className="call-modal dialer-upload-modal" role="dialog" aria-modal="true" aria-labelledby="dialer-upload-title"
        onClick={(e) => e.stopPropagation()}>
        <div className="call-modal-head">
          <h3 id="dialer-upload-title"><Upload size={18} style={{ color: 'var(--accent, #ea580c)' }} /> Add numbers to “{campaign.name}”</h3>
          <button type="button" className="call-modal-close" onClick={onClose} disabled={busy} aria-label="Close"><X size={18} /></button>
        </div>

        <div className="call-modal-body" style={{ display: 'grid', gap: 14 }}>
          <ol className="dialer-steps">
            {STEPS.map((label, i) => (
              <li key={label} className={i === step ? 'active' : i < step ? 'done' : ''}>
                <span>{i < step ? <CheckCircle2 size={14} /> : i + 1}</span>{label}
              </li>
            ))}
          </ol>

          {error && <div className="call-notice tone-red">{error}</div>}

          {step === 0 && (
            <>
              <label className="dialer-dropzone">
                <FileSpreadsheet size={28} />
                <b>{file ? file.name : 'Choose an Excel or CSV file'}</b>
                <span>.xlsx or .csv · up to 5 MB · up to {(setup?.maxRows || 10000).toLocaleString()} numbers · first row = column names</span>
                <input type="file" accept=".xlsx,.csv" onChange={chooseFile} disabled={busy} />
              </label>
              {columns.length > 0 && (
                <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
                  The phone service needs these columns: <b>{columns.join(', ')}</b>. Only <b>{phoneColumn}</b> is required;
                  you'll match them to your file in the next step.
                </p>
              )}
            </>
          )}

          {step === 1 && preview && (
            <>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                <b>{preview.fileName}</b> · {preview.totalRows.toLocaleString()} row{preview.totalRows === 1 ? '' : 's'}.
                Choose which column of your file fills each column.
              </p>
              <div className="dialer-map">
                {columns.map((column) => (
                  <label key={column} className="call-field">
                    <span className="call-field-label">{column}{column === phoneColumn ? ' *' : ''}</span>
                    <select
                      className="call-input"
                      value={columnMap[column] ?? ''}
                      onChange={(e) => setColumnMap({ ...columnMap, [column]: e.target.value === '' ? null : Number(e.target.value) })}
                    >
                      <option value="">{column === phoneColumn ? 'Choose a column' : 'Leave empty'}</option>
                      {preview.headers.map((header, i) => <option key={`${header}-${i}`} value={i}>{header}</option>)}
                    </select>
                  </label>
                ))}
              </div>

              <div className="dialer-preview">
                <div className="call-timeline-title">Preview (first {mappedSample.length} rows)</div>
                <div style={{ overflowX: 'auto' }}>
                  <table className="call-table">
                    <thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                    <tbody>
                      {mappedSample.map((row, i) => (
                        <tr key={i}>{row.map((value, j) => <td key={j}>{value || <span className="muted">—</span>}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13 }}>
                <input type="checkbox" checked={createLeads} onChange={(e) => setCreateLeads(e.target.checked)} style={{ marginTop: 2 }} />
                <span>
                  <b>Add new numbers as leads.</b> Numbers that aren't a lead yet are added to Leads (source “Auto Dialer”),
                  so every call shows on a lead's timeline. Numbers already saved on a lead are linked to it.
                </span>
              </label>
            </>
          )}

          {step === 2 && result && (
            <div style={{ display: 'grid', gap: 12 }}>
              <div className={`call-notice ${result.queued ? 'tone-green' : 'tone-amber'}`}>
                <CheckCircle2 size={16} />
                <span>
                  {result.queued
                    ? <><b>{result.queued.toLocaleString()}</b> number{result.queued === 1 ? '' : 's'} added. They're being sent to the phone service now, and calling starts once it receives them. Progress shows on the campaign page.</>
                    : 'No new numbers were added.'}
                </span>
              </div>
              {(result.invalid > 0 || result.duplicates > 0) && (
                <p style={{ margin: 0, fontSize: 13 }}>
                  Skipped: {result.invalid > 0 && <><b>{result.invalid}</b> without a valid 10-digit number</>}
                  {result.invalid > 0 && result.duplicates > 0 && ' · '}
                  {result.duplicates > 0 && <><b>{result.duplicates}</b> repeated or already in this campaign</>}.
                </p>
              )}
              {result.errors?.length > 0 && (
                <div className="dialer-errors">
                  <table className="call-table">
                    <thead><tr><th>Row</th><th>Value</th><th>Why it was skipped</th></tr></thead>
                    <tbody>
                      {result.errors.map((e) => (
                        <tr key={e.row}><td>{e.row}</td><td>{e.value || '—'}</td><td>{e.reason}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  {result.invalid > result.errors.length && (
                    <p className="muted" style={{ fontSize: 12, margin: '6px 0 0' }}>Showing the first {result.errors.length}.</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="call-modal-foot">
          {step === 0 && (
            <>
              <button type="button" className="call-btn call-btn-light" onClick={onClose} disabled={busy}>Cancel</button>
              <button type="button" className="call-btn call-btn-orange" onClick={readChosenFile} disabled={!file || busy}>
                {reading ? <Loader2 size={15} className="call-spin" /> : null} Next
              </button>
            </>
          )}
          {step === 1 && (
            <>
              <button type="button" className="call-btn call-btn-light" onClick={() => { setStep(0); setError(''); }} disabled={busy}>Back</button>
              <button type="button" className="call-btn call-btn-orange" onClick={confirm} disabled={busy}>
                {isSaving ? <Loader2 size={15} className="call-spin" /> : null} Add {preview?.totalRows?.toLocaleString()} rows
              </button>
            </>
          )}
          {step === 2 && <button type="button" className="call-btn call-btn-orange" onClick={onClose}>Done</button>}
        </div>
      </div>
    </div>
  );
}
