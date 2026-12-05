/**
 * Ticket Management → Support Hours.
 * Single place for "which hours count" toward SLAs:
 *   1. support-hours calendars (24×7, business hours, holidays)
 *   2. per department: which calendar, shift handover rule, and shift coverage
 * Response/resolution targets live in SLA Policies; who works when lives in Shift Management.
 */
import React, { useEffect, useState } from 'react';
import { Loader2, Save, Clock4 } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import { ENDPOINTS } from '../../../api/endpoints';
import BusinessHoursPanel from './BusinessHoursPanel';
import PageHeader from '../../../components/ui/PageHeader';
import { Avatar } from '../../../components/ui/Avatar';
import './support-hours.css';

const errorText = (e, fallback) => e?.response?.data?.error?.message || fallback;

function DepartmentSupportTable({ refreshKey }) {
  const [departments, setDepartments] = useState([]);
  const [calendars, setCalendars] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);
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

  const changed = departments.filter(isDirty);

  // One Save for the whole table: saves every department that was changed.
  const saveAll = async () => {
    if (!changed.length) return;
    setSaving(true);
    const failed = [];
    for (const d of changed) {
      const v = drafts[d.department_id];
      try {
        await axiosClient.put(`${ENDPOINTS.PLATFORM.DEPARTMENTS}/${d.department_id}`, {
          business_hours_id: v.business_hours_id || null,
          handover_policy: v.handover_policy,
          handover_grace_minutes: Number(v.handover_grace_minutes) || 0,
        });
      } catch (e) {
        failed.push(`${d.department_name}: ${errorText(e, 'not saved')}`);
      }
    }
    const savedCount = changed.length - failed.length;
    if (savedCount) toast.success(`Saved ${savedCount} department${savedCount === 1 ? '' : 's'}. Changes apply straight away.`);
    if (failed.length) toast.error(failed.join(' · '));
    setSaving(false);
    await load();
  };

  return (
    <section className="sh-section">
      <header className="sh-section-head">
        <span className="sh-step">2</span>
        <div>
          <h2>Which plan each department uses</h2>
          <p>Choose a plan for each department, and what to do with an agent&apos;s tickets when their shift ends.</p>
        </div>
      </header>

      <div className="ui-card ui-card--flush">
        <div className="ui-table-wrap">
          <table className="ui-table sh-table">
            <thead>
              <tr>
                <th>Department</th>
                <th>Hours plan</th>
                <th>When an agent&apos;s shift ends</th>
                <th>Wait before moving</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={4}><span className="sh-inline"><Loader2 size={14} className="animate-spin" /> Loading…</span></td></tr>
              )}
              {!loading && departments.length === 0 && (
                <tr><td colSpan={4} className="ui-muted">No active departments.</td></tr>
              )}
              {!loading && departments.map((d) => {
                const v = drafts[d.department_id] || {};
                const dirty = isDirty(d);
                return (
                  <tr key={d.department_id} className={dirty ? 'is-selected' : ''}>
                    <td>
                      <div className="ui-cell-main">
                        <Avatar name={d.department_name} />
                        <span className="ui-cell-text">
                          <b>{d.department_name}</b>
                          <small>{d.active_member_count ?? 0} active member{d.active_member_count === 1 ? '' : 's'}</small>
                        </span>
                      </div>
                    </td>
                    <td>
                      {calendars.length <= 1 ? (
                        // One plan only: nothing to choose, every department uses it.
                        <span className="ui-strong">
                          {(calendars[0] || defaultCal)?.name || '—'}
                          {(calendars[0] || defaultCal)?.is_24x7 ? ' — all day, every day' : ''}
                        </span>
                      ) : (
                        // Departments without their own plan follow the default plan; show it as selected.
                        <select className="ui-select" value={v.business_hours_id || defaultCal?.business_hours_id || ''} onChange={(e) => setDraft(d.department_id, { business_hours_id: e.target.value })} aria-label={`${d.department_name} support hours`}>
                          {calendars.map((c) => (
                            <option key={c.business_hours_id} value={c.business_hours_id}>
                              {c.name}{c.is_24x7 ? ' — all day, every day' : ''}{c.is_default ? ' (default)' : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>
                      <select className="ui-select" value={v.handover_policy} onChange={(e) => setDraft(d.department_id, { handover_policy: e.target.value })} aria-label={`${d.department_name} handover`}>
                        <option value="NONE">Keep tickets with the same agent</option>
                        <option value="URGENT_HIGH">Move Urgent &amp; High to someone on shift</option>
                        <option value="ALL_OPEN">Move all open tickets to someone on shift</option>
                      </select>
                    </td>
                    <td>
                      <span className="sh-inline">
                        <input
                          type="number" min={0} max={240} className="ui-input sh-grace"
                          disabled={v.handover_policy === 'NONE'}
                          value={v.handover_grace_minutes}
                          onChange={(e) => setDraft(d.department_id, { handover_grace_minutes: e.target.value })}
                          aria-label={`${d.department_name} handover grace minutes`}
                        />
                        <span className="ui-muted">min</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="ui-table-foot">
          <span>
            {changed.length > 0
              ? `${changed.length} unsaved change${changed.length === 1 ? '' : 's'}`
              : 'Changes apply straight away once saved.'}
          </span>
          <button type="button" className="ui-btn ui-btn--primary" onClick={saveAll} disabled={!changed.length || saving}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save changes
          </button>
        </div>
      </div>
    </section>
  );
}

export default function SupportHoursPage() {
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <div className="ui-page sh-page">
      <PageHeader
        icon={Clock4}
        crumbs={['Support', 'Support hours']}
        title="Support hours"
        subtitle="Which hours count toward SLAs. Targets live in SLA policies; who works when lives in Shift management."
      />
      <BusinessHoursPanel onChanged={() => setRefreshKey((k) => k + 1)} />
      <DepartmentSupportTable refreshKey={refreshKey} />
    </div>
  );
}
