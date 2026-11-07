import React, { useState, useEffect } from 'react';
import { Phone, X } from 'lucide-react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';

export default function LogCallModal({ isOpen, onClose, leadId, onCallLogged, customOutcomes = null }) {
  const [direction, setDirection] = useState('outbound');
  const [outcome, setOutcome] = useState('');
  const [outcomesList, setOutcomesList] = useState(customOutcomes || []);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (customOutcomes && customOutcomes.length > 0) {
      setOutcomesList(customOutcomes);
      setOutcome((current) => current || customOutcomes[0].value || customOutcomes[0]);
    } else {
      leadService.getMetadata?.()
        .then((res) => {
          const meta = res.data?.data || res.data || {};
          if (Array.isArray(meta.callOutcomes) && meta.callOutcomes.length > 0) {
            setOutcomesList(meta.callOutcomes);
            setOutcome((current) => current || meta.callOutcomes[0].value || meta.callOutcomes[0]);
          }
        })
        .catch(() => {});
    }
  }, [customOutcomes]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await leadService.createLeadCall(leadId, {
        direction,
        outcome,
        notes: notes.trim(),
        startedAt: new Date().toISOString()
      });
      toast.success('Call logged successfully');
      setNotes('');
      onClose();
      if (onCallLogged) onCallLogged();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.message || 'Failed to log call');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="call-modal-title"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-lg w-full overflow-hidden border border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-850">
          <div className="flex items-center gap-2">
            <Phone className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h2 id="call-modal-title" className="text-lg font-semibold text-gray-900 dark:text-white">
              Log Call Record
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
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Direction
              </label>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              >
                <option value="outbound">Outbound</option>
                <option value="inbound">Inbound</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Call Outcome
              </label>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              >
                {outcomesList.map((opt) => (
                  <option key={opt.value || opt} value={opt.value || opt}>
                    {opt.label || opt.value || opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Call Summary / Notes
            </label>
            <textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What was discussed during the call? Next steps?"
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-gray-200 dark:border-gray-700">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Log Call'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
