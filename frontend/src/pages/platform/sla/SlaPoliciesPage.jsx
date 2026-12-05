/**
 * frontend/src/pages/platform/sla/SlaPoliciesPage.jsx
 *
 * Super Admin SLA settings for client → super admin tickets.
 * One row per priority; edits are batched and saved together.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { RotateCcw, Loader2, Gauge, Clock3 } from 'lucide-react';
import { toast } from 'react-toastify';
import { useSlaStore } from '../../../features/sla/store/useSlaStore';
import PageHeader from '../../../components/ui/PageHeader';
import Modal from '../../../components/ui/Modal';
import './sla.css';

const PRIORITIES = [
  { key: 'urgent', label: 'Urgent', hint: 'System down or blocking', color: 'var(--pa-bad, #dc2626)' },
  { key: 'high', label: 'High', hint: 'Major feature impaired', color: 'var(--pa-accent-fg, #ea580c)' },
  { key: 'medium', label: 'Medium', hint: 'Standard requests and bugs', color: 'var(--pa-warn, #d97706)' },
  { key: 'low', label: 'Low', hint: 'Questions and feedback', color: 'var(--pa-text-3, #64748b)' },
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

function rowFromMinutes(fr, res, grace, useBusinessHours = true) {
  const a = breakdownMinutes(fr);
  const b = breakdownMinutes(res);
  const c = breakdownMinutes(grace);
  return {
    frVal: a.val, frUnit: a.unit,
    resVal: b.val, resUnit: b.unit,
    graceVal: c.val, graceUnit: c.unit,
    useBusinessHours: useBusinessHours !== false,
  };
}

function rowToPayload(row) {
  return {
    first_response_time_minutes: toMinutes(row.frVal, row.frUnit),
    resolution_time_minutes: toMinutes(row.resVal, row.resUnit),
    manager_grace_time_minutes: toMinutes(row.graceVal, row.graceUnit),
    use_business_hours: row.useBusinessHours !== false,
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
      p.manager_grace_time_minutes,
      p.use_business_hours
    );
  });
  return rows;
}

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
      <div className="ui-page">
        <div className="ui-card ui-empty">
          <Loader2 size={24} className="animate-spin" color="var(--orange-soft)" />
          <span>Loading SLA settings…</span>
        </div>
      </div>
    );
  }

  const isDirty = dirtyKeys.length > 0;

  // Shared square-root scale so short and long targets both stay readable.
  const scaleMax = Math.sqrt(Math.max(
    1,
    ...PRIORITIES.map((p) => {
      const payload = rowToPayload(formState[p.key] || savedRows[p.key]);
      return payload.resolution_time_minutes + payload.manager_grace_time_minutes;
    }),
  ));
  const widthOf = (minutes) => `${Math.max(2, (Math.sqrt(minutes) / scaleMax) * 100)}%`;

  return (
    <div className="ui-page sla-page">
      <PageHeader
        icon={Gauge}
        crumbs={['Support', 'SLA policies']}
        title="SLA policies"
        subtitle="Response and resolution targets for client tickets. Changes apply to new tickets only."
        actions={(
          <button
            type="button"
            className="ui-btn ui-btn--secondary"
            onClick={() => setShowResetConfirm(true)}
            disabled={isResetting || isSaving}
          >
            {isResetting ? <Loader2 size={15} className="animate-spin" /> : <RotateCcw size={15} />}
            Reset to defaults
          </button>
        )}
      />

      <div className="sla-legend" aria-hidden="true">
        <span><i className="sla-key sla-key--fr" />First response</span>
        <span><i className="sla-key sla-key--res" />Resolution</span>
        <span><i className="sla-key sla-key--grace" />Escalation grace</span>
        <span className="sla-legend-note"><Clock3 size={13} />Timers run 24×7 and pause only while waiting on the client.</span>
      </div>

      <div className="sla-matrix">
        {PRIORITIES.map((p, index) => {
          const row = formState[p.key] || savedRows[p.key];
          const rowDirty = dirtyKeys.includes(p.key);
          const payload = rowToPayload(row);

          return (
            <article key={p.key} className={`ui-card sla-card sla-card--${p.key} ${rowDirty ? 'is-dirty' : ''}`}>
              <header className="sla-card-head">
                <span className="sla-rank">{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <h2>
                    {p.label}
                    {rowDirty && <span className="ui-chip ui-chip--accent">Edited</span>}
                  </h2>
                  <p>{p.hint}</p>
                </div>
              </header>

              <div className="sla-track" role="img" aria-label={`${p.label}: respond within ${formatDuration(payload.first_response_time_minutes)}, resolve within ${formatDuration(payload.resolution_time_minutes)}, escalation grace ${formatDuration(payload.manager_grace_time_minutes)}`}>
                <div className="sla-bar">
                  <span className="sla-seg sla-seg--res" style={{ width: widthOf(payload.resolution_time_minutes) }}>
                    <span className="sla-seg sla-seg--fr" style={{ width: `${Math.min(100, (Math.sqrt(payload.first_response_time_minutes) / Math.sqrt(payload.resolution_time_minutes || 1)) * 100)}%` }} />
                  </span>
                  <span className="sla-seg sla-seg--grace" style={{ width: widthOf(payload.manager_grace_time_minutes) }} />
                </div>
                <div className="sla-track-labels">
                  <b>{formatDuration(payload.first_response_time_minutes)}</b>
                  <span>→</span>
                  <b>{formatDuration(payload.resolution_time_minutes)}</b>
                  <span>+ {formatDuration(payload.manager_grace_time_minutes)} grace</span>
                </div>
              </div>

              <div className="sla-fields">
                {COLUMNS.map((c) => (
                  <label key={c.field} className="sla-field">
                    <span><i className={`sla-key sla-key--${c.field}`} aria-hidden="true" />{c.label}</span>
                    <div className="sla-duration">
                      <input
                        type="number"
                        min="1"
                        aria-label={`${p.label} ${c.label}`}
                        value={row[`${c.field}Val`]}
                        onChange={(e) => handleFieldChange(p.key, `${c.field}Val`, e.target.value)}
                      />
                      <select
                        aria-label={`${p.label} ${c.label} unit`}
                        value={row[`${c.field}Unit`]}
                        onChange={(e) => handleFieldChange(p.key, `${c.field}Unit`, e.target.value)}
                      >
                        {c.units.map((u) => (
                          <option key={u} value={u}>{UNIT_LABEL[u]}</option>
                        ))}
                      </select>
                    </div>
                  </label>
                ))}
              </div>
            </article>
          );
        })}
      </div>

      <div className={`sla-savebar ${isDirty ? 'is-visible' : ''}`} aria-hidden={!isDirty}>
        <span>
          <b>{dirtyKeys.length}</b> {dirtyKeys.length === 1 ? 'priority has' : 'priorities have'} unsaved changes
        </span>
        <div className="sla-savebar-actions">
          <button
            type="button"
            className="ui-btn ui-btn--ghost"
            onClick={() => setFormState(savedRows)}
            disabled={isSaving || !isDirty}
            tabIndex={isDirty ? 0 : -1}
          >
            Discard
          </button>
          <button
            type="button"
            className="ui-btn ui-btn--primary"
            onClick={handleSave}
            disabled={!isDirty || isSaving}
            tabIndex={isDirty ? 0 : -1}
          >
            {isSaving && <Loader2 size={15} className="animate-spin" />}
            {isSaving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      <Modal
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        title="Reset to defaults?"
        subtitle="All priorities will be set back to these targets."
        footer={(
          <>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setShowResetConfirm(false)}>
              Cancel
            </button>
            <button type="button" className="ui-btn ui-btn--danger" onClick={handleConfirmReset}>
              Reset
            </button>
          </>
        )}
      >
        <table className="ui-table sla-defaults">
          <thead>
            <tr>
              <th>Priority</th>
              <th>Response</th>
              <th>Resolution</th>
              <th>Grace</th>
            </tr>
          </thead>
          <tbody>
            {PRIORITIES.map((p) => (
              <tr key={p.key}>
                <td><span className={`sla-dot sla-dot--${p.key}`} />{p.label}</td>
                <td>{formatDuration(DEFAULTS[p.key].fr)}</td>
                <td>{formatDuration(DEFAULTS[p.key].res)}</td>
                <td>{formatDuration(DEFAULTS[p.key].grace)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Modal>
    </div>
  );
}
