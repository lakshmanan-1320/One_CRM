/**
 * frontend/src/pages/platform/sla/SlaPoliciesPage.jsx
 *
 * Super Admin SLA settings for client → super admin tickets.
 * One row per priority; edits are batched and saved together.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { RotateCcw, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { useSlaStore } from '../../../features/sla/store/useSlaStore';

const PRIORITIES = [
  { key: 'urgent', label: 'Urgent', hint: 'System down or blocking', color: '#dc2626' },
  { key: 'high', label: 'High', hint: 'Major feature impaired', color: '#ea580c' },
  { key: 'medium', label: 'Medium', hint: 'Standard requests and bugs', color: '#d97706' },
  { key: 'low', label: 'Low', hint: 'Questions and feedback', color: '#64748b' },
];

const DEFAULTS = {
  urgent: { fr: 30, res: 120, grace: 60 },
  high: { fr: 60, res: 240, grace: 120 },
  medium: { fr: 240, res: 1440, grace: 360 },
  low: { fr: 480, res: 2880, grace: 720 },
};

const COLUMNS = [
  { field: 'fr', label: 'First response', units: ['minutes', 'hours'] },
  { field: 'res', label: 'Resolution', units: ['minutes', 'hours', 'days'] },
  { field: 'grace', label: 'Escalation grace', units: ['minutes', 'hours'] },
];

const UNIT_LABEL = { minutes: 'min', hours: 'hr', days: 'day' };

function breakdownMinutes(totalMinutes) {
  const m = Number(totalMinutes) || 0;
  if (m >= 1440 && m % 1440 === 0) return { val: m / 1440, unit: 'days' };
  if (m >= 60 && m % 60 === 0) return { val: m / 60, unit: 'hours' };
  return { val: m, unit: 'minutes' };
}

function toMinutes(val, unit) {
  const n = Math.max(1, Number(val) || 1);
  if (unit === 'days') return n * 1440;
  if (unit === 'hours') return n * 60;
  return n;
}

function formatDuration(minutes) {
  const m = Number(minutes) || 0;
  if (m < 60) return `${m}m`;
  if (m < 1440) return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return h ? `${d}d ${h}h` : `${d}d`;
}

function rowFromMinutes(fr, res, grace) {
  const a = breakdownMinutes(fr);
  const b = breakdownMinutes(res);
  const c = breakdownMinutes(grace);
  return {
    frVal: a.val, frUnit: a.unit,
    resVal: b.val, resUnit: b.unit,
    graceVal: c.val, graceUnit: c.unit,
    useBusinessHours: true,
  };
}

function rowToPayload(row) {
  return {
    first_response_time_minutes: toMinutes(row.frVal, row.frUnit),
    resolution_time_minutes: toMinutes(row.resVal, row.resUnit),
    manager_grace_time_minutes: toMinutes(row.graceVal, row.graceUnit),
    use_business_hours: true,
    is_active: true,
  };
}

// Saved values per priority, falling back to defaults when a policy is missing.
function buildSavedRows(policies) {
  const rows = {};
  PRIORITIES.forEach(({ key }) => {
    const d = DEFAULTS[key];
    rows[key] = rowFromMinutes(d.fr, d.res, d.grace);
  });
  (policies || []).forEach((p) => {
    rows[p.priority.toLowerCase()] = rowFromMinutes(
      p.first_response_time_minutes,
      p.resolution_time_minutes,
      p.manager_grace_time_minutes
    );
  });
  return rows;
}

// Full-width table; collapses into stacked cards on narrow screens.
const RESPONSIVE_CSS = `
  .sla-page { padding: 24px 32px; width: 100%; box-sizing: border-box; color: #0f172a; }
  .sla-table { width: 100%; border-collapse: collapse; }
  .sla-table td { padding: 14px 20px; vertical-align: middle; background: #ffffff; border-bottom: 1px solid #f1f5f9; }
  .sla-table tbody tr:last-child td { border-bottom: 1px solid #e2e8f0; }
  .sla-footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px 24px; padding: 14px 20px; }
  .sla-footer p { flex: 1 1 360px; }
  .sla-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-left: auto; }

  @media (max-width: 1024px) {
    .sla-page { padding: 20px; }
    .sla-table th, .sla-table td { padding-left: 14px !important; padding-right: 14px !important; }
  }

  @media (max-width: 768px) {
    .sla-page { padding: 16px; }
    .sla-table thead { display: none; }
    .sla-table, .sla-table tbody, .sla-table tr { display: block; width: 100%; }
    .sla-table tr { padding: 12px 16px; border-bottom: 1px solid #e2e8f0; box-sizing: border-box; }
    .sla-table td { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0 !important; border: none !important; }
    .sla-table td.sla-priority-cell { padding-bottom: 10px !important; }
    .sla-table td[data-label]::before { content: attr(data-label); font-size: 13px; color: #64748b; }
    .sla-footer { padding: 14px 16px; }
    .sla-actions { width: 100%; margin-left: 0; }
    .sla-actions button { flex: 1 1 auto; justify-content: center; }
  }
`;

const styles = {
  subtitle: { margin: '0 0 16px', fontSize: '13.5px', color: '#64748b' },
  card: { background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' },
  th: { padding: '12px 20px', fontSize: '12px', fontWeight: 600, color: '#64748b', textAlign: 'left', borderBottom: '1px solid #e2e8f0', background: '#ffffff', whiteSpace: 'nowrap' },
  durationBox: { display: 'inline-flex', alignItems: 'stretch', border: '1px solid #cbd5e1', borderRadius: '7px', overflow: 'hidden', background: '#ffffff' },
  durationInput: { width: '56px', padding: '7px 10px', border: 'none', outline: 'none', fontSize: '13.5px', fontWeight: 600, color: '#0f172a', background: 'transparent' },
  durationSelect: { padding: '0 8px', border: 'none', borderLeft: '1px solid #e2e8f0', outline: 'none', fontSize: '12.5px', color: '#475569', background: '#f8fafc', cursor: 'pointer' },
  footnote: { margin: 0, fontSize: '12.5px', color: '#64748b', lineHeight: 1.6 },
  btnPrimary: (disabled) => ({
    display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 16px', borderRadius: '7px',
    fontSize: '13px', fontWeight: 600, border: 'none', color: '#ffffff',
    background: disabled ? '#94a3b8' : '#0284c7', cursor: disabled ? 'not-allowed' : 'pointer',
  }),
  btnGhost: (disabled) => ({
    display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '8px 14px', borderRadius: '7px',
    fontSize: '13px', fontWeight: 500, border: '1px solid #e2e8f0', color: '#334155',
    background: '#ffffff', cursor: disabled ? 'not-allowed' : 'pointer',
  }),
};

export default function SlaPoliciesPage() {
  const { policies, isLoading, isResetting, fetchPolicies, updatePolicy, resetDefaults } = useSlaStore();

  const [formState, setFormState] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  useEffect(() => {
    fetchPolicies();
  }, [fetchPolicies]);

  const savedRows = useMemo(() => buildSavedRows(policies), [policies]);
  const isSavingRef = useRef(false);

  // Sync the form with the store, except mid-save where the loop manages it.
  useEffect(() => {
    if (!isSavingRef.current) setFormState(savedRows);
  }, [savedRows]);

  const dirtyKeys = useMemo(
    () =>
      PRIORITIES.map((p) => p.key).filter((key) => {
        if (!formState[key]) return false;
        const a = rowToPayload(formState[key]);
        const b = rowToPayload(savedRows[key]);
        return Object.keys(a).some((k) => a[k] !== b[k]);
      }),
    [formState, savedRows]
  );

  const handleFieldChange = (key, field, value) => {
    setFormState((prev) => ({ ...prev, [key]: { ...prev[key], [field]: value } }));
  };

  const handleSave = async () => {
    const label = (key) => PRIORITIES.find((p) => p.key === key)?.label || key;

    for (const key of dirtyKeys) {
      const payload = rowToPayload(formState[key]);
      if (payload.resolution_time_minutes < payload.first_response_time_minutes) {
        toast.error(`${label(key)}: resolution can't be shorter than first response.`);
        return;
      }
    }

    setIsSaving(true);
    isSavingRef.current = true;
    const failed = [];
    const failedRows = {};
    for (const key of dirtyKeys) {
      const res = await updatePolicy(key, rowToPayload(formState[key]));
      if (!res.success) {
        failed.push(`${label(key)} (${res.error})`);
        failedRows[key] = formState[key];
      }
    }
    isSavingRef.current = false;
    setIsSaving(false);
    // Keep unsaved edits for rows that failed; everything else mirrors the store.
    setFormState({ ...buildSavedRows(useSlaStore.getState().policies), ...failedRows });

    if (failed.length) toast.error(`Couldn't save: ${failed.join(', ')}`);
    else toast.success('SLA settings saved.');
  };

  const handleConfirmReset = async () => {
    setShowResetConfirm(false);
    const res = await resetDefaults();
    if (res.success) toast.success('SLA settings restored to defaults.');
    else toast.error(res.error || 'Failed to reset SLA settings.');
  };

  if (isLoading && policies.length === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '50vh', gap: '10px', color: '#64748b', fontSize: '14px' }}>
        <Loader2 size={18} className="animate-spin" />
        Loading SLA settings…
      </div>
    );
  }

  const isDirty = dirtyKeys.length > 0;

  return (
    <div className="sla-page">
      <style>{RESPONSIVE_CSS}</style>

      <p style={styles.subtitle}>
        Response and resolution targets for client tickets. Changes apply to new tickets only.
      </p>

      <div style={styles.card}>
        <div>
          <table className="sla-table">
            <thead>
              <tr>
                <th style={styles.th}>Priority</th>
                {COLUMNS.map((c) => (
                  <th key={c.field} style={styles.th}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PRIORITIES.map((p) => {
                const row = formState[p.key] || savedRows[p.key];
                const rowDirty = dirtyKeys.includes(p.key);

                return (
                  <tr key={p.key}>
                    <td className="sla-priority-cell">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: p.color, flexShrink: 0 }} />
                        <div>
                          <div style={{ fontSize: '14px', fontWeight: 600, color: '#0f172a' }}>
                            {p.label}
                            {rowDirty && (
                              <span style={{ marginLeft: '8px', fontSize: '11px', fontWeight: 500, color: '#0284c7' }}>Edited</span>
                            )}
                          </div>
                          <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '1px' }}>{p.hint}</div>
                        </div>
                      </div>
                    </td>

                    {COLUMNS.map((c) => (
                      <td key={c.field} data-label={c.label}>
                        <div style={styles.durationBox}>
                          <input
                            type="number"
                            min="1"
                            aria-label={`${p.label} ${c.label}`}
                            value={row[`${c.field}Val`]}
                            onChange={(e) => handleFieldChange(p.key, `${c.field}Val`, e.target.value)}
                            style={styles.durationInput}
                          />
                          <select
                            aria-label={`${p.label} ${c.label} unit`}
                            value={row[`${c.field}Unit`]}
                            onChange={(e) => handleFieldChange(p.key, `${c.field}Unit`, e.target.value)}
                            style={styles.durationSelect}
                          >
                            {c.units.map((u) => (
                              <option key={u} value={u}>{UNIT_LABEL[u]}</option>
                            ))}
                          </select>
                        </div>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="sla-footer">
          <p style={styles.footnote}>
            <strong style={{ color: '#0f172a', fontWeight: 700 }}>Shift & Working Hours Enforced:</strong> All SLA response and resolution countdowns automatically follow configured working shifts. Timers pause outside working hours, overnight, and across weekends, and resume as soon as the shift begins.
          </p>

          <div className="sla-actions">
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              disabled={isResetting || isSaving}
              style={styles.btnGhost(isResetting || isSaving)}
            >
              {isResetting ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
              Reset to defaults
            </button>
            {isDirty && (
              <button
                type="button"
                onClick={() => setFormState(savedRows)}
                disabled={isSaving}
                style={styles.btnGhost(isSaving)}
              >
                Discard
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={!isDirty || isSaving}
              style={styles.btnPrimary(!isDirty || isSaving)}
            >
              {isSaving && <Loader2 size={14} className="animate-spin" />}
              {isSaving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </div>
      </div>

      {showResetConfirm && (
        <div
          role="presentation"
          onClick={() => setShowResetConfirm(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'grid', placeItems: 'center', padding: '20px', background: 'rgba(15, 23, 42, 0.45)' }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            style={{ background: '#ffffff', borderRadius: '10px', padding: '22px', maxWidth: '420px', width: '100%', boxShadow: '0 12px 32px rgba(0,0,0,0.18)' }}
          >
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#0f172a' }}>Reset to defaults?</h3>
            <p style={{ margin: '6px 0 14px', fontSize: '13px', color: '#64748b' }}>
              All priorities will be set back to these targets:
            </p>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', marginBottom: '18px' }}>
              <thead>
                <tr style={{ color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ fontWeight: 500, padding: '4px 0' }}>Priority</th>
                  <th style={{ fontWeight: 500 }}>Response</th>
                  <th style={{ fontWeight: 500 }}>Resolution</th>
                  <th style={{ fontWeight: 500 }}>Grace</th>
                </tr>
              </thead>
              <tbody>
                {PRIORITIES.map((p) => (
                  <tr key={p.key} style={{ color: '#334155' }}>
                    <td style={{ padding: '4px 0', fontWeight: 500 }}>{p.label}</td>
                    <td>{formatDuration(DEFAULTS[p.key].fr)}</td>
                    <td>{formatDuration(DEFAULTS[p.key].res)}</td>
                    <td>{formatDuration(DEFAULTS[p.key].grace)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => setShowResetConfirm(false)} style={styles.btnGhost(false)}>
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                style={{ ...styles.btnPrimary(false), background: '#dc2626' }}
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
