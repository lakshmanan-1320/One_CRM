import React, { useState, useEffect } from 'react';
import { UserCheck, X } from 'lucide-react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';
import { useAuth } from '../../../hooks/useAuth';
import { currentUserOnly, getCurrentUserId } from '../../../utils/currentUser';

export default function BulkAssignModal({ isOpen, onClose, selectedLeadIds = [], onAssigned }) {
  const { user } = useAuth();
  const currentUserId = getCurrentUserId(user);
  const [assignees, setAssignees] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [reason, setReason] = useState('Bulk re-assignment');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const selfAssignees = currentUserOnly(assignees, user);

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      leadService
        .getEligibleAssignees()
        .then((res) => {
          const list = res.data?.data || res.data || [];
          setAssignees(list);
          setSelectedUserId(currentUserId);
        })
        .catch((err) => {
          toast.error('Failed to load eligible assignees');
        })
        .finally(() => setLoading(false));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUserId) {
      toast.error('Please select an assignee');
      return;
    }

    setSubmitting(true);
    try {
      const res = await leadService.bulkAssign({
        leadIds: selectedLeadIds,
        userId: selectedUserId,
        reason: reason.trim()
      });
      toast.success(`Successfully assigned ${res.data?.count || selectedLeadIds.length} leads.`);
      onClose();
      if (onAssigned) onAssigned();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.message || 'Bulk assignment failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-assign-title"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-md w-full overflow-hidden border border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-850">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 id="bulk-assign-title" className="text-lg font-semibold text-gray-900 dark:text-white">
              Bulk Assign Leads
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-950/40 rounded-lg text-sm text-indigo-700 dark:text-indigo-300">
            Assigning <strong>{selectedLeadIds.length}</strong> selected {selectedLeadIds.length === 1 ? 'lead' : 'leads'}.
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Select Assignee *
            </label>
            {loading ? (
              <div className="text-xs text-gray-500">Loading assignees...</div>
            ) : selfAssignees.length === 0 ? (
              <div className="text-xs text-red-500">No eligible assignees found.</div>
            ) : (
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                required
              >
                {selfAssignees.map((user) => (
                  <option key={user.user_id || user.id} value={user.user_id || user.id}>
                    {user.user_name || user.name || user.email} ({user.role_name || user.role || 'Member'})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Reason / Notes
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Territory re-allocation"
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-200 dark:border-gray-700">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || assignees.length === 0}
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow disabled:opacity-50"
            >
              {submitting ? 'Assigning...' : `Assign ${selectedLeadIds.length} Leads`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
