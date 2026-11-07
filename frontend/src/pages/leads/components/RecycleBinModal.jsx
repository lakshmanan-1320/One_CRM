import React, { useState, useEffect, useCallback } from 'react';
import { Trash2, RotateCcw, AlertTriangle, X, Search, RefreshCw } from 'lucide-react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';
import ConfirmDialog from './ConfirmDialog';

export default function RecycleBinModal({ isOpen, onClose, onRestored }) {
  const [deletedLeads, setDeletedLeads] = useState([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');

  // Confirmation for permanent delete
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    leadId: null,
    leadName: '',
    loading: false
  });

  const loadRecycleBin = useCallback(async () => {
    setLoading(true);
    try {
      const res = await leadService.getRecycleBin({ page, limit: 25 });
      const data = res.data?.data || res.data || {};
      setDeletedLeads(data.leads || []);
      setTotal(data.total || 0);
    } catch (err) {
      if (err.response?.data?.code === 'TENANT_SCHEMA_UPGRADE_REQUIRED') {
        toast.warn('Recycle Bin requires tenant database upgrade (Migration 053).');
      } else {
        toast.error('Failed to load recycle bin.');
      }
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    if (isOpen) {
      loadRecycleBin();
    }
  }, [isOpen, loadRecycleBin]);

  if (!isOpen) return null;

  const handleRestore = async (id) => {
    try {
      await leadService.restoreLead(id);
      toast.success('Lead restored successfully');
      loadRecycleBin();
      if (onRestored) onRestored();
    } catch (err) {
      toast.error('Failed to restore lead');
    }
  };

  const handlePermanentDelete = (lead) => {
    setConfirmDialog({
      isOpen: true,
      leadId: lead.id || lead.lead_id,
      leadName: lead.name,
      loading: false
    });
  };

  const confirmPermanentDelete = async () => {
    setConfirmDialog((prev) => ({ ...prev, loading: true }));
    try {
      await leadService.permanentlyDeleteLead(confirmDialog.leadId);
      toast.success(`Lead "${confirmDialog.leadName}" permanently deleted`);
      setConfirmDialog({ isOpen: false, leadId: null, leadName: '', loading: false });
      loadRecycleBin();
    } catch (err) {
      toast.error('Failed to permanently delete lead');
      setConfirmDialog((prev) => ({ ...prev, loading: false }));
    }
  };

  const filtered = deletedLeads.filter((l) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (l.name && l.name.toLowerCase().includes(q)) ||
      (l.email && l.email.toLowerCase().includes(q)) ||
      (l.phone && l.phone.toLowerCase().includes(q))
    );
  });

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recycle-bin-title"
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden border border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-850">
            <div className="flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-red-600 dark:text-red-400" />
              <h2 id="recycle-bin-title" className="text-lg font-semibold text-gray-900 dark:text-white">
                Recycle Bin
              </h2>
              <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300">
                {total} deleted
              </span>
            </div>
            <button
              onClick={onClose}
              className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search deleted leads..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              />
            </div>
            <button
              onClick={loadRecycleBin}
              className="p-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {loading ? (
              <div className="py-12 text-center text-gray-500">Loading deleted leads...</div>
            ) : filtered.length === 0 ? (
              <div className="py-12 text-center text-gray-400 dark:text-gray-500">
                Recycle bin is empty. No deleted leads found.
              </div>
            ) : (
              <div className="divide-y divide-gray-100 dark:divide-gray-700">
                {filtered.map((lead) => (
                  <div
                    key={lead.id || lead.lead_id}
                    className="py-3 flex items-center justify-between gap-4 hover:bg-gray-50 dark:hover:bg-gray-750 px-3 rounded-lg transition-colors"
                  >
                    <div>
                      <div className="font-medium text-sm text-gray-900 dark:text-white">
                        {lead.name}
                      </div>
                      <div className="text-xs text-gray-500 flex items-center gap-3 mt-0.5">
                        {lead.email && <span>{lead.email}</span>}
                        {lead.phone && <span>{lead.phone}</span>}
                        {lead.company_name && <span>Company: {lead.company_name}</span>}
                      </div>
                      <div className="text-[11px] text-gray-400 mt-1">
                        Deleted by: {lead.deleted_by_name || 'Administrator'} on{' '}
                        {new Date(lead.deleted_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleRestore(lead.id || lead.lead_id)}
                        className="px-3 py-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg border border-indigo-200 dark:border-indigo-800 flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </button>
                      <button
                        onClick={() => handlePermanentDelete(lead)}
                        className="px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg border border-red-200 dark:border-red-800 flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Permanently Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="px-6 py-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-850 flex items-center justify-between text-xs text-gray-500">
            <span>Restoring a lead puts it back in the active list with all its original timeline history.</span>
            <button
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {confirmDialog.isOpen && (
        <ConfirmDialog
          isOpen={confirmDialog.isOpen}
          title="Permanently Delete Lead"
          message={`Are you sure you want to permanently delete lead "${confirmDialog.leadName}"? This action CANNOT be undone and will permanently remove all associated notes, tasks, and follow-ups.`}
          confirmText="Permanently Delete"
          confirmVariant="danger"
          loading={confirmDialog.loading}
          onConfirm={confirmPermanentDelete}
          onCancel={() => setConfirmDialog({ isOpen: false, leadId: null, leadName: '', loading: false })}
        />
      )}
    </>
  );
}
