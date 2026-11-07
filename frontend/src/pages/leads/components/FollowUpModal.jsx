import React, { useState, useEffect } from 'react';
import { CalendarClock, X } from 'lucide-react';
import { toast } from 'react-toastify';
import leadService from '../../../services/leadService';

export default function FollowUpModal({ isOpen, onClose, leadId, onFollowUpCreated, customChannels = null, customPriorities = null }) {
  const [scheduledAt, setScheduledAt] = useState('');
  const [channel, setChannel] = useState('');
  const [priority, setPriority] = useState('');
  const [channelsList, setChannelsList] = useState(customChannels || []);
  const [prioritiesList, setPrioritiesList] = useState(customPriorities || []);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (customChannels && customChannels.length > 0) {
      setChannelsList(customChannels);
      setChannel((current) => current || customChannels[0].value || customChannels[0]);
    }
    if (customPriorities && customPriorities.length > 0) {
      setPrioritiesList(customPriorities);
      setPriority((current) => current || customPriorities[0].value || customPriorities[0]);
    }
    if (!customChannels || !customPriorities) {
      leadService.getMetadata?.()
        .then((res) => {
          const meta = res.data?.data || res.data || {};
          if (Array.isArray(meta.interactionTypes) && meta.interactionTypes.length > 0 && !customChannels) {
            setChannelsList(meta.interactionTypes);
            setChannel((current) => current || meta.interactionTypes[0].value || meta.interactionTypes[0]);
          }
          if (Array.isArray(meta.followupPriorities) && meta.followupPriorities.length > 0 && !customPriorities) {
            setPrioritiesList(meta.followupPriorities);
            setPriority((current) => current || meta.followupPriorities[0].value || meta.followupPriorities[0]);
          }
        })
        .catch(() => {});
    }
  }, [customChannels, customPriorities]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!scheduledAt) {
      toast.error('Scheduled date and time is required');
      return;
    }

    setSubmitting(true);
    try {
      await leadService.createFollowUp(leadId, {
        scheduledAt: new Date(scheduledAt).toISOString(),
        channel,
        priority,
        notes: notes.trim()
      });
      toast.success('Follow-up scheduled successfully');
      setNotes('');
      setScheduledAt('');
      onClose();
      if (onFollowUpCreated) onFollowUpCreated();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.message || 'Failed to schedule follow-up');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="followup-modal-title"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl max-w-lg w-full overflow-hidden border border-gray-200 dark:border-gray-700">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-850">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2 id="followup-modal-title" className="text-lg font-semibold text-gray-900 dark:text-white">
              Schedule Follow-up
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
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Date & Time *
            </label>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Channel
              </label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              >
                {channelsList.map((ch) => (
                  <option key={ch.value || ch} value={ch.value || ch}>
                    {ch.label || ch.value || ch}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
              >
                {prioritiesList.map((pr) => (
                  <option key={pr.value || pr} value={pr.value || pr}>
                    {pr.label || pr.value || pr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Follow-up Agenda / Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What to discuss, demo, or follow up on..."
              className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500"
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
              className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Schedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
