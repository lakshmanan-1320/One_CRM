/**
 * Ticket Management → Support Hours (calendars).
 * Support-hours calendars decide when each department's SLA clock runs
 * (24×7 or business hours). Shifts (other tabs) decide who is on duty.
 */
import React, { useEffect, useState } from 'react';
import { CalendarClock, Plus, Pencil, Trash2, Star, X, Loader2 } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';
import useAuthStore from '../../../store/useAuthStore';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import Modal from '../../../components/ui/Modal';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const label = (d) => d.charAt(0).toUpperCase() + d.slice(1);
const errorText = (e, fallback) => {
  const err = e?.response?.data?.error;
  if (err?.details?.length) return err.details.map((d) => d.message).join(' ');
  return err?.message || fallback;
};

const emptyForm = () => ({
  name: '',
  timezone: 'Asia/Kolkata',
  is_24x7: false,
  schedule: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'].map((day) => ({ day, start: '09:00', end: '18:00' })),
  holidays: [],
  is_active: true,
});

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Open-hour bands per day as [startMin, endMin] pairs; ranges past midnight spill into the next day. */
function bandsByDay(schedule = [], is24x7 = false) {
  const bands = Object.fromEntries(DAYS.map((d) => [d, []]));
  if (is24x7) {
    DAYS.forEach((d) => bands[d].push([0, 1440]));
    return bands;
  }
  schedule.forEach(({ day, start, end }) => {
    const index = DAYS.indexOf(day);
    if (index < 0) return;
    const s = toMinutes(start);
    const e = toMinutes(end);
    if (e > s) {
      bands[day].push([s, e]);
    } else {
      bands[day].push([s, 1440]);
      if (e > 0) bands[DAYS[(index + 1) % 7]].push([0, e]);
    }
  });
  return bands;
}

const weeklyHours = (bands) => Math.round(
  Object.values(bands).flat().reduce((sum, [s, e]) => sum + (e - s), 0) / 60,
);

/** 7 × 24h band chart (Figma attendance-style time pills). */
export function WeekBands({ schedule, is24x7, compact = false }) {
  const bands = bandsByDay(schedule, is24x7);
  return (
    <div className={`sh-week ${compact ? 'sh-week--compact' : ''}`}>
      <div className="sh-week-scale" aria-hidden="true">
        <span />
        <div>
          {[0, 6, 12, 18, 24].map((h) => <i key={h} style={{ left: `${(h / 24) * 100}%` }}>{String(h).padStart(2, '0')}</i>)}
        </div>
      </div>
      {DAYS.map((day) => (
        <div key={day} className="sh-week-row">
          <span className="sh-week-day">{label(day).slice(0, 3)}</span>
          <div className="sh-week-track">
            {bands[day].length === 0 && <em>Closed</em>}
            {bands[day].map(([s, e], i) => (
              <span
                key={`${s}-${i}`}
                className="sh-week-band"
                style={{ left: `${(s / 1440) * 100}%`, width: `${((e - s) / 1440) * 100}%` }}
                title={`${label(day)} ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}–${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function CalendarEditor({ open, initial, saving, onCancel, onSave }) {
  const [form, setForm] = useState(emptyForm());
  const [newHoliday, setNewHoliday] = useState('');

  useEffect(() => {
    if (open) {
      setForm(initial ? {
        name: initial.name, timezone: initial.timezone, is_24x7: initial.is_24x7,
        schedule: initial.schedule || [], holidays: initial.holidays || [], is_active: initial.is_active,
      } : emptyForm());
      setNewHoliday('');
    }
  }, [open, initial]);

  if (!open) return null;
  const rangesFor = (day) => form.schedule.map((r, i) => ({ ...r, i })).filter((r) => r.day === day);
  const setRange = (i, patch) => setForm((f) => ({ ...f, schedule: f.schedule.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) }));
  const removeRange = (i) => setForm((f) => ({ ...f, schedule: f.schedule.filter((_, idx) => idx !== i) }));
  const addRange = (day) => setForm((f) => ({ ...f, schedule: [...f.schedule, { day, start: '09:00', end: '18:00' }] }));

  return (
    <Modal
      open={open}
      size="lg"
      onClose={saving ? undefined : onCancel}
      closeOnBackdrop={!saving}
      title={initial ? `Edit ${initial.name}` : 'New hours plan'}
      subtitle="Changes apply to new tickets. Tickets already open keep the hours they started with."
    >
      <form
        id="sh-plan-form"
        className="sh-editor"
        onSubmit={(e) => { e.preventDefault(); onSave(form); }}
      >
        <div className="sh-editor-grid">
          <label className="ui-field">
            <span>Name</span>
            <input className="ui-input" required minLength={2} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Technical 24×7" />
          </label>
          <label className="ui-field">
            <span>Timezone</span>
            <input className="ui-input" required value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} placeholder="Asia/Kolkata" />
          </label>
        </div>

        <label className={`sh-toggle ${form.is_24x7 ? 'is-on' : ''}`}>
          <input type="checkbox" checked={form.is_24x7} onChange={(e) => setForm({ ...form, is_24x7: e.target.checked })} />
          <span>
            <b>Open all day, every day (24×7)</b>
            <small>The ticket timer never stops. You need staff on shift around the clock.</small>
          </span>
        </label>

        <div className="sh-preview">
          <WeekBands schedule={form.schedule} is24x7={form.is_24x7} compact />
        </div>

        {!form.is_24x7 && (
          <>
            <div className="sh-editor-section">
              <h4>Open hours each day</h4>
              <p>The ticket timer runs only during these hours. An end time before the start runs past midnight (e.g. 22:00–06:00).</p>
            </div>
            <div className="sh-days">
              {DAYS.map((day) => {
                const ranges = rangesFor(day);
                return (
                  <div key={day} className="sh-day">
                    <span className="sh-day-name">{label(day)}</span>
                    <div className="sh-day-ranges">
                      {ranges.length === 0 && <span className="sh-closed">Closed</span>}
                      {ranges.map((r) => (
                        <div key={r.i} className="sh-range">
                          <input type="time" className="ui-input" required value={r.start} onChange={(e) => setRange(r.i, { start: e.target.value })} aria-label={`${label(day)} start`} />
                          <span>to</span>
                          <input type="time" className="ui-input" required value={r.end} onChange={(e) => setRange(r.i, { end: e.target.value })} aria-label={`${label(day)} end`} />
                          <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" onClick={() => removeRange(r.i)} aria-label="Remove range"><X size={14} /></button>
                        </div>
                      ))}
                    </div>
                    <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => addRange(day)}><Plus size={13} /> Add hours</button>
                  </div>
                );
              })}
            </div>

            <div className="sh-editor-section">
              <h4>Holidays</h4>
              <p>The timer stops all day on these dates.</p>
            </div>
            <div className="sh-holiday-add">
              <input type="date" className="ui-input" value={newHoliday} onChange={(e) => setNewHoliday(e.target.value)} aria-label="Holiday date" />
              <button
                type="button"
                className="ui-btn ui-btn--secondary"
                disabled={!newHoliday}
                onClick={() => { if (!form.holidays.includes(newHoliday)) setForm({ ...form, holidays: [...form.holidays, newHoliday].sort() }); setNewHoliday(''); }}
              >
                <Plus size={14} /> Add holiday
              </button>
            </div>
            <div className="sh-holidays">
              {form.holidays.map((h) => (
                <span key={h} className="ui-chip">
                  {h}
                  <button type="button" aria-label={`Remove ${h}`} onClick={() => setForm({ ...form, holidays: form.holidays.filter((x) => x !== h) })}><X size={12} /></button>
                </span>
              ))}
              {form.holidays.length === 0 && <span className="sh-closed">No holidays</span>}
            </div>
          </>
        )}

        <div className="sh-editor-foot">
          <label className="sh-active">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> Active
          </label>
          <div>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={onCancel} disabled={saving}>Cancel</button>
            <button type="submit" className="ui-btn ui-btn--primary" disabled={saving}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              {initial ? 'Save changes' : 'Create'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export default function BusinessHoursPanel({ onChanged }) {
  const panel = useAuthStore((s) => s.panel);
  const user = useAuthStore((s) => s.user);
  const canManage = panel === 'super_admin' || user?.role === 'super_admin';
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState({ open: false, row: null });
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null); // { kind: 'delete'|'default', row }

  const load = async () => {
    setLoading(true);
    try {
      const res = await axiosClient.get(ENDPOINTS.PLATFORM.BUSINESS_HOURS);
      setRows(res.data?.data || []);
    } catch (e) {
      toast.error(errorText(e, 'Unable to load hours plans.'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const save = async (form) => {
    setSaving(true);
    try {
      if (editor.row) await axiosClient.put(ENDPOINTS.PLATFORM.BUSINESS_HOURS_DETAIL(editor.row.business_hours_id), form);
      else await axiosClient.post(ENDPOINTS.PLATFORM.BUSINESS_HOURS, form);
      toast.success(editor.row ? 'Hours plan updated.' : 'Hours plan created.');
      setEditor({ open: false, row: null });
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(errorText(e, 'Unable to save the hours plan.'));
    } finally {
      setSaving(false);
    }
  };

  const runConfirm = async () => {
    const { kind, row } = confirm;
    setSaving(true);
    try {
      if (kind === 'delete') await axiosClient.delete(ENDPOINTS.PLATFORM.BUSINESS_HOURS_DETAIL(row.business_hours_id));
      else await axiosClient.patch(ENDPOINTS.PLATFORM.BUSINESS_HOURS_DEFAULT(row.business_hours_id));
      toast.success(kind === 'delete' ? `${row.name} deleted.` : `${row.name} is now the default.`);
      setConfirm(null);
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(errorText(e, 'Action failed.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="sh-section">
      <header className="sh-section-head">
        <span className="sh-step">1</span>
        <div>
          <h2>Hours plans</h2>
          <p>
            A plan is a set of open hours, like <em>“every day, all day”</em> or <em>“Mon–Sat, 9 AM–7 PM”</em>. The ticket
            timer only counts time inside a department&apos;s plan. Departments you don&apos;t set use the plan marked <strong>Default</strong>.
          </p>
        </div>
        {canManage && (
          <button type="button" className="ui-btn ui-btn--primary" onClick={() => setEditor({ open: true, row: null })}>
            <Plus size={16} /> New hours plan
          </button>
        )}
      </header>

      {loading ? (
        <div className="ui-card ui-empty"><Loader2 size={20} className="animate-spin" color="var(--orange-soft)" /><span>Loading…</span></div>
      ) : rows.length === 0 ? (
        <div className="ui-card ui-empty">
          <span className="ui-empty-icon"><CalendarClock size={22} /></span>
          <b>No hours plans yet</b>
          <span>Create a plan to decide when the ticket timer runs.</span>
        </div>
      ) : (
        <div className="sh-plans">
          {rows.map((row) => {
            const hours = weeklyHours(bandsByDay(row.schedule, row.is_24x7));
            return (
              <article key={row.business_hours_id} className={`ui-card sh-plan ${row.is_default ? 'is-default' : ''} ${row.is_active ? '' : 'is-off'}`}>
                <div className="sh-plan-head">
                  <span className="ui-tile ui-tile--sm ui-tile--accent"><CalendarClock size={16} /></span>
                  <div className="sh-plan-title">
                    <b>{row.name}</b>
                    <small>{row.timezone || '—'}</small>
                  </div>
                  <div className="sh-plan-chips">
                    {row.is_default && <span className="ui-chip ui-chip--accent"><Star size={12} />Default</span>}
                    {row.is_24x7 && <span className="ui-chip ui-chip--ok">Round the clock</span>}
                    {!row.is_active && <span className="ui-chip ui-chip--muted">Inactive</span>}
                  </div>
                </div>

                <WeekBands schedule={row.schedule} is24x7={row.is_24x7} />

                <div className="sh-plan-meta">
                  <span><b>{hours}h</b> open / week</span>
                  <span><b>{row.department_count ?? 0}</b> department{row.department_count === 1 ? '' : 's'}</span>
                  <span><b>{row.holidays?.length || 0}</b> holiday{row.holidays?.length === 1 ? '' : 's'}</span>
                </div>
                {!row.is_24x7 && row.description && <p className="sh-plan-desc">{row.description}</p>}

                {canManage && (
                  <div className="sh-plan-actions">
                    <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => setEditor({ open: true, row })}><Pencil size={13} /> Edit</button>
                    {!row.is_default && row.is_active && (
                      <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" onClick={() => setConfirm({ kind: 'default', row })}><Star size={13} /> Make default</button>
                    )}
                    {!row.is_default && (
                      <button
                        type="button"
                        className="ui-btn ui-btn--ghost ui-btn--sm sh-danger"
                        disabled={row.department_count > 0}
                        title={row.department_count > 0 ? 'Move departments to another calendar first' : 'Delete'}
                        onClick={() => setConfirm({ kind: 'delete', row })}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <CalendarEditor open={editor.open} initial={editor.row} saving={saving} onCancel={() => setEditor({ open: false, row: null })} onSave={save} />

      <ConfirmDialog
        open={Boolean(confirm)}
        title="Are you sure?"
        tone={confirm?.kind === 'delete' ? 'danger' : 'warning'}
        confirmLabel={confirm?.kind === 'delete' ? 'Delete' : 'Make default'}
        loading={saving}
        onCancel={() => !saving && setConfirm(null)}
        onConfirm={runConfirm}
      >
        {confirm?.kind === 'delete' && <p style={{ margin: 0 }}>Delete <strong>{confirm.row.name}</strong>?</p>}
        {confirm?.kind === 'default' && (
          <p style={{ margin: 0 }}>
            Make <strong>{confirm.row.name}</strong> the default? Departments you haven&apos;t set, and staff without a shift,
            will follow it for new tickets.
          </p>
        )}
      </ConfirmDialog>
    </section>
  );
}
