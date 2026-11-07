import React, { useState } from 'react';
import { X, Upload, AlertCircle } from 'lucide-react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';

export default function CsvImportWizardModal({
  isOpen,
  onClose,
  sources = [],
  onSuccess = () => {}
}) {
  const [importFile, setImportFile] = useState(null);
  const [importHeaders, setImportHeaders] = useState([]);
  const [importRawRows, setImportRawRows] = useState([]);
  const [importPreviewData, setImportPreviewData] = useState(null);
  const [importMapping, setImportMapping] = useState({});
  const [importSourceId, setImportSourceId] = useState('');
  const [importAssignmentMode, setImportAssignmentMode] = useState('manual');
  const [importErrors, setImportErrors] = useState([]);
  const [importing, setImporting] = useState(false);

  if (!isOpen) return null;

  const handleClose = () => {
    setImportFile(null);
    setImportHeaders([]);
    setImportRawRows([]);
    setImportPreviewData(null);
    setImportMapping({});
    setImportSourceId('');
    setImportAssignmentMode('manual');
    setImportErrors([]);
    setImporting(false);
    onClose();
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFile(file);
    setImportErrors([]);

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const text = evt.target?.result;
      if (typeof text !== 'string') return;
      const lines = text.split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) {
        toast.error('CSV file must have a header row and at least one data row.');
        return;
      }

      const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
      const parsedRows = [];

      for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
        if (values.length < 1 || !values[0]) continue;
        const row = {};
        headers.forEach((h, idx) => {
          row[h] = values[idx] || '';
        });
        parsedRows.push(row);
      }

      setImportRawRows(parsedRows);
      setImportHeaders(headers);

      try {
        const previewRes = await leadService.previewImportLeads({
          headers,
          sampleRows: parsedRows.slice(0, 50)
        });
        const pData = previewRes.data?.data || previewRes.data;
        setImportPreviewData(pData);
        setImportMapping(pData?.suggestedMapping || {});
      } catch (err) {
        console.warn('CSV preview fetch warning:', err);
      }
    };
    reader.readAsText(file);
  };

  const handleExecuteImport = async () => {
    if (importRawRows.length === 0) {
      toast.error('No rows to import.');
      return;
    }
    setImporting(true);
    try {
      const res = await leadService.importLeadsWithMapping(importRawRows, importMapping, {
        leadSourceId: importSourceId || null,
        assignmentMode: importAssignmentMode
      });
      const result = res.data?.data || res.data;
      toast.success(`Import completed: ${result.imported} leads added, ${result.skipped} skipped.`);
      if (result.errors?.length > 0) {
        setImportErrors(result.errors);
      } else {
        handleClose();
      }
      onSuccess();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || 'Failed to import CSV.');
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadErrorReport = () => {
    if (!importErrors.length) return;
    const csvContent = 'data:text/csv;charset=utf-8,Row,Error\n' +
      importErrors.map(e => `"${e.row}","${(e.error || '').replace(/"/g, '""')}"`).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `lead_import_errors_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl max-w-3xl w-full shadow-2xl p-6 space-y-5 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Import Leads from CSV</h2>
            <p className="text-xs text-gray-500 mt-0.5">Upload a CSV file with automatic column mapping, duplicate detection, and routing options.</p>
          </div>
          <button
            onClick={handleClose}
            className="text-gray-400 hover:text-gray-600"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-4">
          {/* Step 1: File selection */}
          <div>
            <label className="text-xs font-semibold text-gray-700 block mb-1">Select CSV File</label>
            <input
              type="file"
              accept=".csv"
              onChange={handleFileChange}
              className="block w-full text-xs text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
            />
          </div>

          {importRawRows.length > 0 && (
            <>
              {/* Lead Source & Assignment Options */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 bg-gray-50 border border-gray-200 rounded-xl">
                <div>
                  <label className="text-xs font-semibold text-gray-700 block">Lead Source Choice</label>
                  <select
                    value={importSourceId}
                    onChange={(e) => setImportSourceId(e.target.value)}
                    className="w-full mt-1 border border-gray-300 rounded-lg p-2 text-xs bg-white text-gray-800"
                  >
                    <option value="">Default Source (File / Manual)</option>
                    {sources.map((s) => (
                      <option key={s.lead_source_id || s.id} value={s.lead_source_id || s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-gray-700 block">Assignment Mode</label>
                  <select
                    value={importAssignmentMode}
                    onChange={(e) => setImportAssignmentMode(e.target.value)}
                    className="w-full mt-1 border border-gray-300 rounded-lg p-2 text-xs bg-white text-gray-800"
                  >
                    <option value="manual">Manual (Current User / Assigned in file)</option>
                    <option value="round_robin">Round Robin Auto-Assignment</option>
                  </select>
                </div>
              </div>

              {/* Duplicate & Validation Stats Report Before Commit */}
              {importPreviewData?.stats && (
                <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2 text-xs">
                  <div className="font-semibold text-blue-900 flex items-center justify-between">
                    <span>Pre-Import Analysis & Duplicate Report:</span>
                    <span className="text-[11px] text-blue-700 font-normal">
                      {importRawRows.length} total rows detected
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-white p-2 rounded-lg border border-blue-100 text-center">
                      <span className="text-[11px] text-gray-500 block">Valid Rows</span>
                      <span className="text-sm font-bold text-emerald-600">{importPreviewData.stats.validCount}</span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-blue-100 text-center">
                      <span className="text-[11px] text-gray-500 block">Duplicates</span>
                      <span className="text-sm font-bold text-amber-600">{importPreviewData.stats.duplicateCount}</span>
                    </div>
                    <div className="bg-white p-2 rounded-lg border border-blue-100 text-center">
                      <span className="text-[11px] text-gray-500 block">Row Errors</span>
                      <span className="text-sm font-bold text-rose-600">{importPreviewData.stats.errorCount}</span>
                    </div>
                  </div>
                  {importPreviewData.stats.duplicateCount > 0 && (
                    <div className="text-[11px] text-amber-800 flex items-center gap-1.5 pt-1">
                      <AlertCircle size={14} className="shrink-0 text-amber-600" />
                      <span>Existing leads with matching email/phone will be flagged with duplicate notices.</span>
                    </div>
                  )}
                </div>
              )}

              {/* Column Mapping Section */}
              {importHeaders.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-gray-700">Column Mapping (CSV Header → Lead Field)</div>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2 border border-gray-200 p-3 rounded-xl bg-gray-50/50 max-h-36 overflow-y-auto">
                    {importHeaders.map((header) => (
                      <div key={header} className="text-xs">
                        <span className="font-mono text-[11px] text-gray-600 truncate block" title={header}>{header}</span>
                        <select
                          value={importMapping[header] || ''}
                          onChange={(e) => setImportMapping(prev => ({ ...prev, [header]: e.target.value }))}
                          className="w-full mt-0.5 border border-gray-300 rounded p-1 text-[11px] bg-white text-gray-800"
                        >
                          <option value="">— Ignore —</option>
                          <option value="name">Lead Name *</option>
                          <option value="email">Email</option>
                          <option value="phone">Phone</option>
                          <option value="companyName">Company Name</option>
                          <option value="businessType">Business Type (B2B/B2C)</option>
                          <option value="jobTitle">Job Title</option>
                          <option value="notes">Notes</option>
                          {importPreviewData?.fields?.map((f) => (
                            <option key={f.field_key} value={f.field_key}>
                              {f.label} ({f.field_key})
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sample Preview Table */}
              <div className="space-y-1">
                <div className="text-xs font-semibold text-gray-700">
                  Data Preview (first {Math.min(5, importRawRows.length)} rows):
                </div>
                <div className="border border-gray-200 rounded-xl overflow-x-auto text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-gray-50 border-b">
                      <tr>
                        <th className="p-2">Row #</th>
                        <th className="p-2">Name</th>
                        <th className="p-2">Email</th>
                        <th className="p-2">Phone</th>
                        <th className="p-2">Duplicates / Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {importRawRows.slice(0, 5).map((row, idx) => {
                        const pRow = importPreviewData?.previewRows?.[idx];
                        return (
                          <tr key={idx}>
                            <td className="p-2 font-mono text-gray-500">{idx + 1}</td>
                            <td className="p-2 font-medium">{row[importMapping['name'] || 'name'] || row['Name'] || Object.values(row)[0]}</td>
                            <td className="p-2">{row[importMapping['email'] || 'email'] || row['Email'] || '—'}</td>
                            <td className="p-2">{row[importMapping['phone'] || 'phone'] || row['Phone'] || '—'}</td>
                            <td className="p-2">
                              {pRow?.isDuplicate ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                                  Duplicate
                                </span>
                              ) : pRow?.errors?.length > 0 ? (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-800" title={pRow.errors.join(', ')}>
                                  Invalid: {pRow.errors[0]}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                                  Ready
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Errors / Downloadable error file if any */}
              {importErrors.length > 0 && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between">
                  <div className="text-xs text-rose-800">
                    <div className="font-semibold">{importErrors.length} row(s) failed validation.</div>
                    <div>Download the error report CSV to review missing fields and fix rows.</div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadErrorReport}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold transition"
                  >
                    Download Error File (.csv)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex justify-end gap-3 pt-3 border-t">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-sm text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || importRawRows.length === 0}
            onClick={handleExecuteImport}
            className="px-4 py-2 text-sm text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition disabled:opacity-50"
          >
            {importing ? 'Importing...' : `Commit Import (${importRawRows.length} Leads)`}
          </button>
        </div>
      </div>
    </div>
  );
}
