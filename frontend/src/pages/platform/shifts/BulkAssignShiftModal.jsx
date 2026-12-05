/**
 * frontend/src/pages/platform/shifts/BulkAssignShiftModal.jsx
 *
 * Puts the people selected in the Staff Roster on one shift.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { X, Loader2, Check } from 'lucide-react';
import { toast } from 'react-toastify';
import { formatTime12h } from './CreateEditShiftModal';
import { bulkAssignShift } from '../../../features/shifts/services/shiftDistributionService';

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const input = {
  width: '100%',
  padding: '9px 12px',
  borderRadius: '8px',
  border: '1px solid var(--pa-line-3, #cbd5e1)',
  fontSize: '13px',
  background: 'var(--pa-surface-1, #ffffff)',
  color: 'var(--pa-text-1, #0f172a)',
  outline: 'none',
};
const label = { display: 'block', fontSize: '12px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' };

export default function BulkAssignShiftModal({ isOpen, onClose, onApplied, shifts = [], users = [] }) {
  const activeShifts = useMemo(
    () => [...shifts].filter((s) => s.is_active).sort((a, b) => String(a.start_time).localeCompare(String(b.start_time))),
    [shifts]
  );
  const [shiftId, setShiftId] = useState('');
  const [from, setFrom] = useState(localToday());
  const [to, setTo] = useState('');
  const [replace, setReplace] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setShiftId(activeShifts[0]?.shift_id || '');
    setFrom(localToday());
    setTo('');
    setReplace(true);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  const inRotation = users.filter((u) => u.in_rotation).length;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!shiftId) return toast.info('Choose a shift.');
    setSaving(true);
    try {
      const result = await bulkAssignShift(shiftId, {
        user_ids: users.map((u) => u.platform_user_id),
        effective_from: from,
        effective_to: to || null,
        replace,
      });
      if (result.assigned_count) toast.success(`${result.assigned_count} assigned to ${result.shift_name}.`);
      if (result.skipped_count) {
        toast.info(`${result.skipped_count} skipped: ${result.skipped.map((s) => `${s.user_name} (${s.reason})`).join(', ')}`);
      }
      onApplied?.();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.error?.message || err.response?.data?.message || err.message || 'Could not assign the shift.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1060, padding: '16px' }}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        style={{ width: '100%', maxWidth: '480px', background: 'var(--pa-surface-1, #ffffff)', borderRadius: '14px', boxShadow: '0 20px 50px rgba(0,0,0,0.25)', overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--pa-line-2, #e2e8f0)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '18px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)' }}>Assign shift to {users.length} {users.length === 1 ? 'person' : 'people'}</h2>
            <p style={{ margin: '4px 0 0', fontSize: '12px', color: 'var(--pa-text-3, #64748b)' }}>
              {users.slice(0, 4).map((u) => u.name || u.platform_user_name).join(', ')}
              {users.length > 4 ? ` and ${users.length - 4} more` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--pa-text-3, #64748b)' }}>
            <X size={20} />
          </button>
        </div>

        <div style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={label} htmlFor="bulk-shift">Shift</label>
            <select id="bulk-shift" value={shiftId} onChange={(e) => setShiftId(e.target.value)} style={input}>
              {activeShifts.map((s) => (
                <option key={s.shift_id} value={s.shift_id}>
                  {s.shift_name} ({formatTime12h(s.start_time)} – {formatTime12h(s.end_time)})
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={label} htmlFor="bulk-from">From</label>
              <input id="bulk-from" type="date" required value={from} onChange={(e) => setFrom(e.target.value)} style={input} />
            </div>
            <div>
              <label style={label} htmlFor="bulk-to">Until (optional)</label>
              <input id="bulk-to" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} style={input} />
            </div>
          </div>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', fontSize: '13px', color: 'var(--pa-text-1, #1e293b)', cursor: 'pointer' }}>
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} style={{ marginTop: '2px' }} />
            <span>
              <strong>Replace their current shift</strong>
              <span style={{ display: 'block', color: 'var(--pa-text-3, #64748b)' }}>Off: people who already have a shift in this period are skipped.</span>
            </span>
          </label>
          {inRotation > 0 && (
            <div style={{ fontSize: '12px', color: 'var(--pa-violet, #5b21b6)', background: 'var(--pa-violet-bg, #f5f3ff)', border: '1px solid var(--pa-violet-line, #ddd6fe)', borderRadius: '8px', padding: '8px 10px' }}>
              {inRotation} of them {inRotation === 1 ? 'is' : 'are'} on a weekly rotation and will leave it.
            </div>
          )}
        </div>

        <div style={{ padding: '14px 22px', borderTop: '1px solid var(--pa-line-2, #e2e8f0)', display: 'flex', justifyContent: 'flex-end', gap: '10px', background: 'var(--pa-fill-1, #f8fafc)' }}>
          <button type="button" onClick={onClose} style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', background: 'var(--pa-surface-1, #ffffff)', color: 'var(--pa-text-2, #334155)', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 18px', borderRadius: '8px', border: 'none', background: 'var(--pa-accent, #2563eb)', color: '#ffffff', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            Assign
          </button>
        </div>
      </form>
    </div>
  );
}
