/**
 * Ticket Management → Support Hours.
 * Single place for "which hours count" toward SLAs:
 *   1. support-hours calendars (24×7, business hours, holidays)
 *   2. per department: which calendar, shift handover rule, and shift coverage
 * Response/resolution targets live in SLA Policies; who works when lives in Shift Management.
 */
import React, { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';
import BusinessHoursPanel from './BusinessHoursPanel';

const cell = { padding: '12px 14px', borderBottom: '1px solid #f1f5f9', fontSize: 13, verticalAlign: 'middle' };
const head = { ...cell, fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', background: '#f8fafc', textAlign: 'left' };
const control = { padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13, background: '#fff' };
const errorText = (e, fallback) => e?.response?.data?.error?.message || fallback;

function DepartmentSupportTable({ refreshKey }) {
  const [departments, setDepartments] = useState([]);
  const [calendars, setCalendars] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const [deptRes, calRes] = await Promise.all([
        axiosClient.get(ENDPOINTS.PLATFORM.DEPARTMENTS, { params: { includeInactive: false } }),
        axiosClient.get(ENDPOINTS.PLATFORM.BUSINESS_HOURS),
      ]);
      const rows = deptRes.data?.data || [];
      setDepartments(rows);
      setCalendars((calRes.data?.data || []).filter((c) => c.is_active));
      setDrafts(Object.fromEntries(rows.map((d) => [d.department_id, {
        business_hours_id: d.business_hours_id || '',
        handover_policy: d.handover_policy || 'NONE',
        handover_grace_minutes: d.handover_grace_minutes ?? 15,
      }])));
    } catch (e) {
      toast.error(errorText(e, 'Unable to load departments.'));
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [refreshKey]);

  const defaultCal = calendars.find((c) => c.is_default);
  const isDirty = (d) => {
    const v = drafts[d.department_id];
    return v && ((v.business_hours_id || '') !== (d.business_hours_id || '')
      || v.handover_policy !== (d.handover_policy || 'NONE')
      || Number(v.handover_grace_minutes) !== Number(d.handover_grace_minutes ?? 15));
  };
  const setDraft = (id, patch) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));

  const save = async (d) => {
    const v = drafts[d.department_id];
    setSavingId(d.department_id);
    try {
      await axiosClient.put(`${ENDPOINTS.PLATFORM.DEPARTMENTS}/${d.department_id}`, {
        business_hours_id: v.business_hours_id || null,
        handover_policy: v.handover_policy,
        handover_grace_minutes: Number(v.handover_grace_minutes) || 0,
      });
      toast.success(`${d.department_name}: saved. New tickets use it straight away.`);
      await load();
    } catch (e) {
      toast.error(errorText(e, 'Unable to save department settings.'));
    } finally {
      setSavingId('');
    }
  };

  return (
    <section style={{ marginTop: 28 }}>
      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>2. Which plan each department uses</h2>
      <p style={{ margin: '4px 0 12px', fontSize: 13, color: '#64748b' }}>
        Choose a plan for each department, and what to do with an agent&apos;s tickets when their shift ends.
      </p>
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 860 }}>
          <thead>
            <tr>
              <th style={head}>Department</th>
              <th style={head}>Hours plan</th>
              <th style={head}>When an agent&apos;s shift ends</th>
              <th style={head}>Wait before moving</th>
              <th style={{ ...head, textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td style={cell} colSpan={5}><Loader2 size={14} /> Loading…</td></tr>
            )}
            {!loading && departments.length === 0 && (
              <tr><td style={{ ...cell, color: '#94a3b8' }} colSpan={5}>No active departments.</td></tr>
            )}
            {!loading && departments.map((d) => {
              const v = drafts[d.department_id] || {};
              return (
                <tr key={d.department_id}>
                  <td style={cell}>
                    <div style={{ fontWeight: 700 }}>{d.department_name}</div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>{d.active_member_count ?? 0} active member{d.active_member_count === 1 ? '' : 's'}</div>
                  </td>
                  <td style={cell}>
                    <select style={control} value={v.business_hours_id} onChange={(e) => setDraft(d.department_id, { business_hours_id: e.target.value })} aria-label={`${d.department_name} support hours`}>
                      <option value="">Default{defaultCal ? ` — ${defaultCal.name}` : ''}</option>
                      {calendars.map((c) => (
                        <option key={c.business_hours_id} value={c.business_hours_id}>{c.name}{c.is_24x7 ? ' — all day, every day' : ''}</option>
                      ))}
                    </select>
                  </td>
                  <td style={cell}>
                    <select style={control} value={v.handover_policy} onChange={(e) => setDraft(d.department_id, { handover_policy: e.target.value })} aria-label={`${d.department_name} handover`}>
                      <option value="NONE">Keep tickets with the same agent</option>
                      <option value="URGENT_HIGH">Move Urgent &amp; High to someone on shift</option>
                      <option value="ALL_OPEN">Move all open tickets to someone on shift</option>
                    </select>
                  </td>
                  <td style={cell}>
                    <input
                      type="number" min={0} max={240} style={{ ...control, width: 80 }}
                      disabled={v.handover_policy === 'NONE'}
                      value={v.handover_grace_minutes}
                      onChange={(e) => setDraft(d.department_id, { handover_grace_minutes: e.target.value })}
                      aria-label={`${d.department_name} handover grace minutes`}
                    /> <span style={{ fontSize: 12, color: '#64748b' }}>min</span>
                  </td>
                  <td style={{ ...cell, textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button type="button" onClick={() => save(d)} disabled={!isDirty(d) || savingId === d.department_id}
                      style={{ ...control, cursor: isDirty(d) ? 'pointer' : 'not-allowed', fontWeight: 700, border: 'none', color: '#fff', background: isDirty(d) ? 'var(--accent, #f26b38)' : '#cbd5e1', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {savingId === d.department_id ? <Loader2 size={13} /> : <Save size={13} />} Save
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function SupportHoursPage() {
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <div style={{ padding: '24px 32px', boxSizing: 'border-box', width: '100%' }}>
      <BusinessHoursPanel onChanged={() => setRefreshKey((k) => k + 1)} />
      <DepartmentSupportTable refreshKey={refreshKey} />
    </div>
  );
}
