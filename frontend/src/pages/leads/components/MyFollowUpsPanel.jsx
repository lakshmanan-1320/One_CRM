import React, { useState, useEffect, useCallback } from 'react';
import { CalendarClock, CheckCircle, Clock, AlertTriangle, ChevronRight, X } from 'lucide-react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';

export default function MyFollowUpsPanel({ onSelectLead }) {
  const [followUps, setFollowUps] = useState([]);
  const [filter, setFilter] = useState('today'); // 'all', 'today', 'overdue', 'upcoming'
  const [loading, setLoading] = useState(false);

  // Snooze modal state
  const [snoozeTarget, setSnoozeTarget] = useState(null);
  const [snoozeDate, setSnoozeDate] = useState('');
  const [snoozeReason, setSnoozeReason] = useState('');
  const [snoozeReasons, setSnoozeReasons] = useState([]);
  const [snoozePresets, setSnoozePresets] = useState([]);
  const [snoozing, setSnoozing] = useState(false);

  const loadFollowUps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await leadService.getMyFollowUps({ filter });
      setFollowUps(res.data?.data || res.data || []);
    } catch (err) {
      console.warn('Failed to load my follow-ups:', err.message);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadFollowUps();
  }, [loadFollowUps]);

  useEffect(() => {
    leadService.getMetadata?.()
      .then((res) => {
        const meta = res.data?.data || res.data || {};
        if (Array.isArray(meta.snoozeReasons)) {
          setSnoozeReasons(meta.snoozeReasons);
          setSnoozeReason((current) => current || meta.snoozeReasons[0]?.value || '');
        }
        if (Array.isArray(meta.snoozePresets)) setSnoozePresets(meta.snoozePresets);
      })
      .catch(() => {});
  }, []);

  const handleMarkDone = async (id, e) => {
    e.stopPropagation();
    try {
      await leadService.updateFollowUpStatus(id, 'completed');
      toast.success('Follow-up marked completed');
      loadFollowUps();
    } catch (err) {
      toast.error('Failed to update follow-up');
    }
  };

  const handleSnoozeSubmit = async (e) => {
    e.preventDefault();
    if (!snoozeDate) {
      toast.error('Please choose a new follow-up date and time');
      return;
    }
    setSnoozing(true);
    try {
      await leadService.snoozeFollowUp(snoozeTarget.follow_up_id, {
        scheduledAt: new Date(snoozeDate).toISOString(),
        reason: snoozeReason
      });
      toast.success('Follow-up snoozed');
      setSnoozeTarget(null);
      setSnoozeDate('');
      loadFollowUps();
    } catch (err) {
      toast.error('Failed to snooze follow-up');
    } finally {
      setSnoozing(false);
    }
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm p-4 mb-6">
      <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-700">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <h3 className="text-base font-semibold text-gray-900 dark:text-white">
            My Follow-ups
          </h3>
          <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300">
            {followUps.length}
          </span>
        </div>

        <div className="flex items-center gap-1 text-xs">
          {[
            { id: 'today', label: 'Due Today' },
            { id: 'overdue', label: 'Overdue' },
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'all', label: 'All Open' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                filter === tab.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3">
        {loading ? (
          <div className="py-6 text-center text-sm text-gray-500">Loading follow-ups...</div>
        ) : followUps.length === 0 ? (
          <div className="py-6 text-center text-sm text-gray-400 dark:text-gray-500">
            No follow-ups found for this filter.
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {followUps.map((fu) => {
              const isOverdue = new Date(fu.scheduled_at) < new Date() && fu.status !== 'completed';
              return (
                <div
                  key={fu.follow_up_id}
                  onClick={() => onSelectLead && onSelectLead(fu.entity_id)}
                  className="flex items-center justify-between p-2.5 rounded-lg border border-gray-100 dark:border-gray-700/60 bg-gray-50/50 dark:bg-gray-750 hover:border-indigo-200 dark:hover:border-indigo-600 transition-colors cursor-pointer group"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`mt-0.5 p-1 rounded ${
                        isOverdue
                          ? 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400'
                          : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400'
                      }`}
                    >
                      {isOverdue ? <AlertTriangle className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-gray-900 dark:text-white truncate">
                          {fu.lead_name || 'Unnamed Lead'}
                        </span>
                        {fu.lead_company_name && (
                          <span className="text-xs text-gray-500 truncate">
                            ({fu.lead_company_name})
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                        {fu.notes || 'No agenda'}
                      </p>
                      <span className="text-[11px] text-gray-400">
                        {new Date(fu.scheduled_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 opacity-90 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={(e) => handleMarkDone(fu.follow_up_id, e)}
                      title="Mark as completed"
                      className="p-1.5 text-xs font-medium text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded flex items-center gap-1"
                    >
                      <CheckCircle className="w-4 h-4" />
                      <span className="hidden sm:inline">Done</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSnoozeTarget(fu);
                      }}
                      title="Snooze"
                      className="p-1.5 text-xs font-medium text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded flex items-center gap-1"
                    >
                      <Clock className="w-4 h-4" />
                      <span className="hidden sm:inline">Snooze</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Snooze Modal */}
      {snoozeTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-sm w-full p-5 border border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 dark:border-gray-700">
              <h4 className="font-semibold text-gray-900 dark:text-white">
                Snooze Follow-up
              </h4>
              <button
                onClick={() => setSnoozeTarget(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSnoozeSubmit} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  New Follow-up Date & Time
                </label>
                <select
                  aria-label="Snooze preset"
                  defaultValue=""
                  onChange={(e) => {
                    const preset = snoozePresets.find((item) => item.value === e.target.value);
                    if (!preset) return;
                    const localDate = new Date(Date.now() + preset.minutes * 60000);
                    const localOffset = localDate.getTimezoneOffset() * 60000;
                    setSnoozeDate(new Date(localDate.getTime() - localOffset).toISOString().slice(0, 16));
                  }}
                  className="w-full mb-2 px-3 py-2 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                >
                  <option value="">Choose a preset</option>
                  {snoozePresets.map((preset) => <option key={preset.value} value={preset.value}>{preset.label}</option>)}
                </select>
                <input
                  type="datetime-local"
                  value={snoozeDate}
                  onChange={(e) => setSnoozeDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Reason for Snooze
                </label>
                <select
                  value={snoozeReason}
                  onChange={(e) => setSnoozeReason(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white mb-2"
                >
                  {snoozeReasons.map((reason) => <option key={reason.value} value={reason.value}>{reason.label}</option>)}
                </select>
                {snoozeReason === 'Other' && (
                  <input
                    type="text"
                    placeholder="Enter custom reason..."
                    onChange={(e) => setSnoozeReason(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 dark:border-gray-600 rounded bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
                  />
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSnoozeTarget(null)}
                  disabled={snoozing}
                  className="px-3 py-1.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={snoozing}
                  className="px-3 py-1.5 text-xs text-white bg-indigo-600 hover:bg-indigo-700 rounded font-medium disabled:opacity-50"
                >
                  {snoozing ? 'Saving...' : 'Confirm Snooze'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
