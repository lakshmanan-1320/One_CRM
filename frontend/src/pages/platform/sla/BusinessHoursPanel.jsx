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

const input = { padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, background: '#fff' };
const btn = (primary) => ({
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer',
  border: primary ? 'none' : '1px solid #cbd5e1', background: primary ? 'var(--accent, #f26b38)' : '#fff', color: primary ? '#fff' : '#334155',
});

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
    <div role="presentation" onMouseDown={(e) => e.target === e.currentTarget && !saving && onCancel()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <form onSubmit={(e) => { e.preventDefault(); onSave(form); }}
        style={{ background: '#fff', borderRadius: 14, width: 'min(100%, 720px)', maxHeight: '90vh', overflowY: 'auto', padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{initial ? `Edit ${initial.name}` : 'New hours plan'}</h3>
          <button type="button" aria-label="Close" onClick={onCancel} disabled={saving} style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#94a3b8' }}><X size={18} /></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
            Name
            <input required minLength={2} maxLength={120} style={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Technical 24×7" />
          </label>
          <label style={{ display: 'grid', gap: 6, fontSize: 13, fontWeight: 600 }}>
            Timezone
            <input required style={input} value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} placeholder="Asia/Kolkata" />
          </label>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, padding: 12, border: '1px solid #e2e8f0', borderRadius: 10, cursor: 'pointer' }}>
          <input type="checkbox" checked={form.is_24x7} onChange={(e) => setForm({ ...form, is_24x7: e.target.checked })} style={{ width: 16, height: 16 }} />
          <div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>Open all day, every day (24×7)</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>The ticket timer never stops. You need staff on shift around the clock.</div>
          </div>
        </label>

        {!form.is_24x7 && (
          <>
            <h4 style={{ margin: '18px 0 8px', fontSize: 14 }}>Open hours each day</h4>
            <p style={{ margin: '0 0 10px', fontSize: 12, color: '#64748b' }}>The ticket timer runs only during these hours. An end time before the start runs past midnight (e.g. 22:00–06:00).</p>
            <div style={{ display: 'grid', gap: 8 }}>
              {DAYS.map((day) => {
                const ranges = rangesFor(day);
                return (
                  <div key={day} style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 10, alignItems: 'start', padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                    <span style={{ fontSize: 13, fontWeight: 600, paddingTop: 8 }}>{label(day)}</span>
                    <div style={{ display: 'grid', gap: 6 }}>
                      {ranges.length === 0 && <span style={{ fontSize: 12, color: '#94a3b8', paddingTop: 8 }}>Closed</span>}
                      {ranges.map((r) => (
                        <div key={r.i} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <input type="time" required style={input} value={r.start} onChange={(e) => setRange(r.i, { start: e.target.value })} aria-label={`${label(day)} start`} />
                          <span style={{ color: '#64748b' }}>to</span>
                          <input type="time" required style={input} value={r.end} onChange={(e) => setRange(r.i, { end: e.target.value })} aria-label={`${label(day)} end`} />
                          <button type="button" onClick={() => removeRange(r.i)} style={{ ...btn(false), padding: '6px 8px' }} aria-label="Remove range"><X size={14} /></button>
                        </div>
                      ))}
                      <button type="button" onClick={() => addRange(day)} style={{ ...btn(false), padding: '4px 10px', justifySelf: 'start', fontSize: 12 }}><Plus size={12} /> Add hours</button>
                    </div>
                  </div>
                );
              })}
            </div>

            <h4 style={{ margin: '18px 0 8px', fontSize: 14 }}>Holidays (timer stops all day)</h4>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input type="date" style={input} value={newHoliday} onChange={(e) => setNewHoliday(e.target.value)} aria-label="Holiday date" />
              <button type="button" style={btn(false)} disabled={!newHoliday}
                onClick={() => { if (!form.holidays.includes(newHoliday)) setForm({ ...form, holidays: [...form.holidays, newHoliday].sort() }); setNewHoliday(''); }}>
                <Plus size={14} /> Add holiday
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              {form.holidays.map((h) => (
                <span key={h} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 999, background: '#f1f5f9', fontSize: 12 }}>
                  {h}
                  <button type="button" aria-label={`Remove ${h}`} onClick={() => setForm({ ...form, holidays: form.holidays.filter((x) => x !== h) })} style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: '#64748b' }}><X size={12} /></button>
                </span>
              ))}
              {form.holidays.length === 0 && <span style={{ fontSize: 12, color: '#94a3b8' }}>No holidays</span>}
            </div>
          </>
        )}

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 16, fontSize: 13 }}>
          <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> Active
        </label>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button type="button" style={btn(false)} onClick={onCancel} disabled={saving}>Cancel</button>
          <button type="submit" style={btn(true)} disabled={saving}>{saving && <Loader2 size={14} />}{initial ? 'Save changes' : 'Create'}</button>
        </div>
        <p style={{ margin: '12px 0 0', fontSize: 12, color: '#64748b' }}>Changes apply to new tickets. Tickets already open keep the hours they started with.</p>
      </form>
    </div>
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
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', marginBottom: 16 }}>
        <div style={{ maxWidth: 760 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>1. Hours plans</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#64748b' }}>
            A plan is a set of open hours, like <em>“every day, all day”</em> or <em>“Mon–Sat, 9 AM–7 PM”</em>. The ticket
            timer only counts time inside a department&apos;s plan. Departments you don&apos;t set use the plan marked <strong>Default</strong>.
          </p>
        </div>
        {canManage && (
          <button type="button" style={btn(true)} onClick={() => setEditor({ open: true, row: null })}><Plus size={16} /> New hours plan</button>
        )}
      </div>

      {loading ? (
        <div style={{ padding: 32, textAlign: 'center', color: '#64748b' }}><Loader2 size={20} /> Loading…</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
          {rows.map((row) => (
            <div key={row.business_hours_id} style={{ background: '#fff', border: `1px solid ${row.is_default ? '#fdba74' : '#e2e8f0'}`, borderRadius: 12, padding: 16, opacity: row.is_active ? 1 : 0.6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <CalendarClock size={16} color="#f26b38" /> {row.name}
                </div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {row.is_default && <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: '#fff7ed', color: '#c2410c' }}>Default</span>}
                  {row.is_24x7 && <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: '#ecfdf5', color: '#047857' }}>Round the clock</span>}
                  {!row.is_active && <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: '#f1f5f9', color: '#64748b' }}>Inactive</span>}
                </div>
              </div>
              <p style={{ margin: '10px 0 6px', fontSize: 13, color: '#334155' }}>{row.is_24x7 ? 'Every day, all day — the timer never stops' : row.description}</p>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Used by {row.department_count} department{row.department_count === 1 ? '' : 's'}
                {row.holidays?.length ? ` · ${row.holidays.length} holiday${row.holidays.length === 1 ? '' : 's'}` : ''}
              </p>
              {canManage && (
                <div style={{ display: 'flex', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                  <button type="button" style={{ ...btn(false), padding: '6px 10px' }} onClick={() => setEditor({ open: true, row })}><Pencil size={13} /> Edit</button>
                  {!row.is_default && row.is_active && (
                    <button type="button" style={{ ...btn(false), padding: '6px 10px' }} onClick={() => setConfirm({ kind: 'default', row })}><Star size={13} /> Make default</button>
                  )}
                  {!row.is_default && (
                    <button type="button" style={{ ...btn(false), padding: '6px 10px', color: '#b91c1c' }} disabled={row.department_count > 0}
                      title={row.department_count > 0 ? 'Move departments to another calendar first' : 'Delete'} onClick={() => setConfirm({ kind: 'delete', row })}>
                      <Trash2 size={13} /> Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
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
    </div>
  );
}
