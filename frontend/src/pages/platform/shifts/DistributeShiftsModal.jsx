/**
 * frontend/src/pages/platform/shifts/DistributeShiftsModal.jsx
 *
 * "Distribute department" — staff a 24/7 department in one step:
 *   managers go to their own shift (e.g. General), everyone else is split evenly
 *   across the chosen shifts. Preview (editable) first, then apply.
 *   Optional weekly rotation moves everyone to the next shift every 7 days.
 */

import React, { useState, useEffect, useMemo } from 'react';
import { X, Loader2, Shuffle, RotateCw, Eye, Check } from 'lucide-react';
import { toast } from 'react-toastify';
import { formatTime12h } from './CreateEditShiftModal';
import {
  previewDistribution,
  applyDistribution,
  getRotation,
  stopRotation,
} from '../../../features/shifts/services/shiftDistributionService';

const errorMessage = (err, fallback) =>
  err.response?.data?.error?.message || err.response?.data?.message || err.message || fallback;

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatDate = (s) =>
  s ? new Date(`${String(s).slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';

const ACTION_LABEL = {
  assign: { text: 'Assign', bg: 'var(--pa-accent-tint, #eff6ff)', color: 'var(--pa-accent-fg, #1d4ed8)' },
  replace: { text: 'Change', bg: 'var(--pa-accent-tint, #fff7ed)', color: 'var(--pa-accent-fg, #c2410c)' },
  unchanged: { text: 'No change', bg: 'var(--pa-fill-2, #f1f5f9)', color: 'var(--pa-text-2, #475569)' },
  skip: { text: 'Keeps current shift', bg: 'var(--pa-fill-2, #f1f5f9)', color: 'var(--pa-text-2, #475569)' },
  leave: { text: 'Not changed', bg: 'var(--pa-fill-2, #f1f5f9)', color: 'var(--pa-text-2, #475569)' },
};

const label = { display: 'block', fontSize: '12px', fontWeight: '700', color: 'var(--pa-text-2, #334155)', marginBottom: '6px' };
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

export default function DistributeShiftsModal({ isOpen, onClose, onApplied, shifts = [], departments = [], initialDepartmentId = '' }) {
  const activeShifts = useMemo(
    () => [...shifts].filter((s) => s.is_active).sort((a, b) => String(a.start_time).localeCompare(String(b.start_time))),
    [shifts]
  );
  const generalShift = activeShifts.find((s) => /general/i.test(s.shift_name));

  const [departmentId, setDepartmentId] = useState('');
  const [cycleIds, setCycleIds] = useState([]);
  const [managerShiftId, setManagerShiftId] = useState('');
  const [startDate, setStartDate] = useState(localToday());
  const [replace, setReplace] = useState(true);
  const [rotate, setRotate] = useState(false);
  const [overrides, setOverrides] = useState({});
  const [plan, setPlan] = useState(null);
  const [rotation, setRotation] = useState(null);
  const [busy, setBusy] = useState(null); // 'preview' | 'apply' | 'stop'

  // Reset each time the modal opens.
  useEffect(() => {
    if (!isOpen) return;
    setDepartmentId(initialDepartmentId || '');
    // Default cycle: Morning / Evening / Night if present, otherwise every non-General shift.
    const named = activeShifts.filter((s) => /morning|evening|night/i.test(s.shift_name));
    setCycleIds((named.length ? named : activeShifts.filter((s) => s !== generalShift)).map((s) => s.shift_id));
    setManagerShiftId(generalShift?.shift_id || '');
    setStartDate(localToday());
    setReplace(true);
    setRotate(false);
    setOverrides({});
    setPlan(null);
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Show the department's current rotation (if any).
  useEffect(() => {
    if (!isOpen || !departmentId) {
      setRotation(null);
      return;
    }
    let cancelled = false;
    getRotation(departmentId)
      .then((r) => !cancelled && setRotation(Array.isArray(r?.shift_cycle) ? r : null))
      .catch(() => !cancelled && setRotation(null));
    return () => {
      cancelled = true;
    };
  }, [isOpen, departmentId]);

  // Any change to the inputs makes the preview stale.
  useEffect(() => {
    setPlan(null);
  }, [departmentId, cycleIds, managerShiftId, startDate, replace, rotate]);

  if (!isOpen) return null;

  // Cycle order follows the day: earliest start first (Morning → Evening → Night).
  const orderedCycle = activeShifts.filter((s) => cycleIds.includes(s.shift_id)).map((s) => s.shift_id);

  const payload = (extraOverrides = overrides) => ({
    department_id: departmentId,
    shift_cycle: orderedCycle,
    manager_shift_id: managerShiftId || null,
    start_date: startDate,
    replace,
    rotate,
    overrides: Object.entries(extraOverrides).map(([platform_user_id, shift_id]) => ({ platform_user_id, shift_id })),
  });

  const runPreview = async (nextOverrides = overrides) => {
    if (!departmentId) return toast.info('Choose a department.');
    if (!orderedCycle.length) return toast.info('Choose at least one shift to split staff across.');
    setBusy('preview');
    try {
      setPlan(await previewDistribution(payload(nextOverrides)));
    } catch (err) {
      toast.error(errorMessage(err, 'Could not build the preview.'));
    } finally {
      setBusy(null);
    }
  };

  const handleRowShiftChange = (userId, shiftId) => {
    const next = { ...overrides, [userId]: shiftId || null };
    setOverrides(next);
    runPreview(next);
  };

  const handleApply = async () => {
    setBusy('apply');
    try {
      const result = await applyDistribution(payload());
      const moved = result.summary?.to_assign || 0;
      toast.success(
        `${result.department_name}: ${moved} ${moved === 1 ? 'person' : 'people'} assigned from ${formatDate(result.start_date)}${result.rotate ? ', rotating weekly' : ''}.`
      );
      onApplied?.();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not apply the distribution.'));
    } finally {
      setBusy(null);
    }
  };

  const handleStopRotation = async () => {
    if (!window.confirm('Stop the weekly rotation? Everyone stays on the shift they are on now.')) return;
    setBusy('stop');
    try {
      await stopRotation(departmentId);
      setRotation(null);
      toast.success('Weekly rotation stopped.');
      onApplied?.();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not stop the rotation.'));
    } finally {
      setBusy(null);
    }
  };

  const toggleCycle = (shiftId) =>
    setCycleIds((ids) => (ids.includes(shiftId) ? ids.filter((id) => id !== shiftId) : [...ids, shiftId]));

  const willChange = plan ? plan.summary.to_assign : 0;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1060,
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '920px',
          maxHeight: '92vh',
          background: 'var(--pa-surface-1, #ffffff)',
          borderRadius: '14px',
          boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--pa-line-2, #e2e8f0)',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            background: 'var(--pa-surface-1, linear-gradient(180deg, #ffffff 0%, #f8fafc 100%))',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '20px', fontWeight: '800', color: 'var(--pa-text-1, #0f172a)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Shuffle size={20} style={{ color: 'var(--pa-accent-fg, #2563eb)' }} /> Distribute department across shifts
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>
              Managers go to their shift. Everyone else is split evenly so every shift is covered.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--pa-text-3, #64748b)', padding: '4px' }}>
            <X size={20} />
          </button>
        </div>

        <div style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
          {/* Inputs */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '16px' }}>
            <div>
              <label style={label} htmlFor="dist-dept">Department</label>
              <select id="dist-dept" value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setOverrides({}); }} style={input}>
                <option value="">Choose a department…</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>{d.department_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label style={label} htmlFor="dist-mgr">Managers go to</label>
              <select id="dist-mgr" value={managerShiftId} onChange={(e) => setManagerShiftId(e.target.value)} style={input}>
                <option value="">Don't change managers</option>
                {activeShifts.map((s) => (
                  <option key={s.shift_id} value={s.shift_id}>
                    {s.shift_name} ({formatTime12h(s.start_time)} – {formatTime12h(s.end_time)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label style={label} htmlFor="dist-start">Starting from</label>
              <input id="dist-start" type="date" min={localToday()} value={startDate} onChange={(e) => setStartDate(e.target.value)} style={input} />
            </div>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <span style={label}>Split everyone else across</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {activeShifts.map((s) => {
                const on = cycleIds.includes(s.shift_id);
                return (
                  <button
                    key={s.shift_id}
                    type="button"
                    onClick={() => toggleCycle(s.shift_id)}
                    aria-pressed={on}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '7px 12px',
                      borderRadius: '8px',
                      border: `1px solid ${on ? 'var(--pa-accent-line, #93c5fd)' : 'var(--pa-line-3, #cbd5e1)'}`,
                      background: on ? 'var(--pa-accent-tint, #eff6ff)' : 'var(--pa-surface-1, #ffffff)',
                      color: on ? 'var(--pa-accent-fg, #1d4ed8)' : 'var(--pa-text-2, #475569)',
                      fontSize: '13px',
                      fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    {on && <Check size={14} />}
                    {s.shift_name}
                    <span style={{ fontWeight: '500', color: 'var(--pa-text-3, #64748b)' }}>
                      {formatTime12h(s.start_time)} – {formatTime12h(s.end_time)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '16px' }}>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', fontSize: '13px', color: 'var(--pa-text-1, #1e293b)', cursor: 'pointer' }}>
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} style={{ marginTop: '2px' }} />
              <span>
                <strong>Replace current shifts</strong>
                <span style={{ display: 'block', color: 'var(--pa-text-3, #64748b)' }}>
                  Off: people who already have a shift keep it. On: everyone is re-assigned (old shifts end the day before).
                </span>
              </span>
            </label>
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', fontSize: '13px', color: 'var(--pa-text-1, #1e293b)', cursor: 'pointer' }}>
              <input type="checkbox" checked={rotate} onChange={(e) => setRotate(e.target.checked)} style={{ marginTop: '2px' }} />
              <span>
                <strong>Rotate every week</strong>
                <span style={{ display: 'block', color: 'var(--pa-text-3, #64748b)' }}>
                  Every 7 days each person moves to the next shift ({orderedCycle.map((id) => activeShifts.find((s) => s.shift_id === id)?.shift_name).join(' → ') || '—'} → …), automatically. Managers don't rotate.
                </span>
              </span>
            </label>
          </div>

          {rotation && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'var(--pa-violet-bg, #f5f3ff)',
                border: '1px solid var(--pa-violet-line, #ddd6fe)',
                marginBottom: '16px',
                fontSize: '13px',
                color: 'var(--pa-violet, #4c1d95)',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <RotateCw size={16} />
                <span>
                  This department rotates weekly ({rotation.shift_cycle.map((s) => s.shift_name).join(' → ')}), {rotation.members} people.
                  {' '}{rotation.started ? 'Next change' : 'Starts'}: <strong>{formatDate(rotation.next_change_on)}</strong>.
                  Applying again replaces this rotation.
                </span>
              </span>
              <button
                type="button"
                onClick={handleStopRotation}
                disabled={busy === 'stop'}
                style={{ padding: '6px 12px', borderRadius: '8px', border: '1px solid var(--pa-violet-line, #c4b5fd)', background: 'var(--pa-surface-1, #ffffff)', color: 'var(--pa-violet, #5b21b6)', fontSize: '12px', fontWeight: '700', cursor: 'pointer' }}
              >
                {busy === 'stop' ? 'Stopping…' : 'Stop rotation'}
              </button>
            </div>
          )}

          {/* Preview */}
          {plan && (
            <div style={{ border: '1px solid var(--pa-line-2, #e2e8f0)', borderRadius: '10px', overflow: 'hidden' }}>
              <div style={{ padding: '12px 14px', background: 'var(--pa-fill-1, #f8fafc)', borderBottom: '1px solid var(--pa-line-2, #e2e8f0)', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                <strong style={{ fontSize: '13px', color: 'var(--pa-text-1, #0f172a)', marginRight: '4px' }}>
                  From {formatDate(plan.start_date)}:
                </strong>
                {Object.entries(plan.counts).map(([name, n]) => (
                  <span key={name} style={{ fontSize: '12px', fontWeight: '700', padding: '3px 10px', borderRadius: '999px', background: 'var(--pa-surface-1, #ffffff)', border: '1px solid var(--pa-line-3, #cbd5e1)', color: 'var(--pa-text-2, #334155)' }}>
                    {name}: {n}
                  </span>
                ))}
                {plan.rows.length === 0 && <span style={{ fontSize: '13px', color: 'var(--pa-text-3, #64748b)' }}>This department has no active members.</span>}
              </div>
              {plan.uncovered?.length > 0 && plan.rows.length > 0 && (
                <div style={{ padding: '10px 14px', background: 'var(--pa-bad-bg, #fef2f2)', borderBottom: '1px solid var(--pa-bad-line, #fecaca)', fontSize: '13px', color: 'var(--pa-bad, #991b1b)' }}>
                  Nobody will be on <strong>{plan.uncovered.join(', ')}</strong>, so tickets wait during those hours.
                  Add more people to this department, or choose fewer shifts.
                </div>
              )}
              {plan.rows.length > 0 && (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', color: 'var(--pa-text-2, #475569)', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        <th style={{ padding: '10px 14px' }}>Person</th>
                        <th style={{ padding: '10px 14px' }}>Now</th>
                        <th style={{ padding: '10px 14px' }}>New shift</th>
                        <th style={{ padding: '10px 14px' }}>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plan.rows.map((r) => {
                        const a = ACTION_LABEL[r.action] || ACTION_LABEL.leave;
                        return (
                          <tr key={r.platform_user_id} style={{ borderTop: '1px solid var(--pa-line-1, #f1f5f9)' }}>
                            <td style={{ padding: '9px 14px' }}>
                              <div style={{ fontWeight: '700', color: 'var(--pa-text-1, #0f172a)' }}>
                                {r.platform_user_name}
                                {r.is_manager && (
                                  <span style={{ marginLeft: '6px', fontSize: '10px', fontWeight: '700', padding: '1px 6px', borderRadius: '4px', background: 'var(--pa-warn-bg, #fef3c7)', color: 'var(--pa-warn, #92400e)' }}>
                                    Manager
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--pa-text-3, #64748b)' }}>{r.platform_user_email}</div>
                            </td>
                            <td style={{ padding: '9px 14px', color: 'var(--pa-text-2, #475569)' }}>{r.current_shift_name || '—'}</td>
                            <td style={{ padding: '9px 14px' }}>
                              <select
                                aria-label={`New shift for ${r.platform_user_name}`}
                                value={r.shift_id || ''}
                                onChange={(e) => handleRowShiftChange(r.platform_user_id, e.target.value)}
                                disabled={busy === 'preview'}
                                style={{ ...input, padding: '6px 8px', width: 'auto', minWidth: '150px' }}
                              >
                                <option value="">Don't change</option>
                                {activeShifts.map((s) => (
                                  <option key={s.shift_id} value={s.shift_id}>{s.shift_name}</option>
                                ))}
                              </select>
                            </td>
                            <td style={{ padding: '9px 14px' }}>
                              <span style={{ fontSize: '11px', fontWeight: '700', padding: '3px 8px', borderRadius: '6px', background: a.bg, color: a.color }}>{a.text}</span>
                              {rotate && r.in_cycle && r.action !== 'skip' && (
                                <span title="Moves to the next shift every week" style={{ marginLeft: '6px', fontSize: '11px', color: 'var(--pa-violet, #6d28d9)', fontWeight: '700' }}>↻ weekly</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '14px 24px', borderTop: '1px solid var(--pa-line-2, #e2e8f0)', display: 'flex', justifyContent: 'flex-end', gap: '10px', background: 'var(--pa-fill-1, #f8fafc)', flexWrap: 'wrap' }}>
          <button type="button" onClick={onClose} style={{ padding: '9px 16px', borderRadius: '8px', border: '1px solid var(--pa-line-3, #cbd5e1)', background: 'var(--pa-surface-1, #ffffff)', color: 'var(--pa-text-2, #334155)', fontSize: '13px', fontWeight: '600', cursor: 'pointer' }}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => runPreview()}
            disabled={!!busy}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '9px 16px', borderRadius: '8px', border: '1px solid var(--pa-accent-line, #93c5fd)', background: 'var(--pa-accent-tint, #eff6ff)', color: 'var(--pa-accent-fg, #1d4ed8)', fontSize: '13px', fontWeight: '700', cursor: 'pointer' }}
          >
            {busy === 'preview' ? <Loader2 size={14} className="animate-spin" /> : <Eye size={14} />}
            {plan ? 'Refresh preview' : 'Preview'}
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!plan || !!busy || (willChange === 0 && !rotate)}
            title={!plan ? 'Preview first' : undefined}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '9px 18px',
              borderRadius: '8px',
              border: 'none',
              background: !plan || (willChange === 0 && !rotate) ? 'var(--pa-fill-3, #94a3b8)' : 'var(--pa-accent, #2563eb)',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: '700',
              cursor: !plan ? 'not-allowed' : 'pointer',
            }}
          >
            {busy === 'apply' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            {plan ? `Apply${willChange ? ` (${willChange})` : ''}` : 'Apply'}
          </button>
        </div>
      </div>
    </div>
  );
}
