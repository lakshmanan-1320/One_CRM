import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CircleCheck, Clock3, ExternalLink, Filter, Pencil, Plus, RefreshCw, RotateCcw, Search, ToggleLeft, ToggleRight, Video, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import { currentUserOnly, getCurrentUserId } from '../utils/currentUser';
import './TenantMeetingsPage.css';

const unwrap = (response) => response.data?.data ?? response.data;
const formatDate = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : 'Not scheduled';
const localDateTime = (value) => {
  const date = value ? new Date(value) : new Date(Date.now() + 30 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};
const dateTimeValue = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};
const emptyForm = () => ({ leadId: '', leadEmail: '', assignedTo: '', topic: '', startTime: localDateTime(), duration: '30', agenda: '' });
const MEETINGS_PER_PAGE = 10;
const todayKey = new Date().toLocaleDateString('en-CA');
const emptyFilters = { search: '', assignedTo: '', date: '', status: '' };
const MEETING_PROVIDER_KEYS = new Set(['zoom', 'google_meet', 'zoho_meeting', 'microsoft_teams']);
const MAIL_PROVIDER_KEYS = new Set(['gmail', 'zoho_mail', 'outlook_mail']);

export default function TenantMeetingsPage() {
  const { user } = useAuth();
  const currentUserId = getCurrentUserId(user);
  const [providers, setProviders] = useState([]);
  const [mailProviders, setMailProviders] = useState([]);
  const [reminderMailProvider, setReminderMailProvider] = useState('');
  const [activeProviderKey, setActiveProviderKey] = useState('');
  const [meetings, setMeetings] = useState([]);
  const [leads, setLeads] = useState([]);
  const [users, setUsers] = useState([]);
  const [leadSearch, setLeadSearch] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [filters, setFilters] = useState(emptyFilters);
  const [filterDraft, setFilterDraft] = useState(emptyFilters);
  const [currentPage, setCurrentPage] = useState(1);
  const assigneeOptions = currentUserOnly(users, user);
  const activeProvider = providers.find((provider) => provider.key === activeProviderKey) || providers[0];
  const selectedLead = leads.find((lead) => (lead.id || lead.lead_id) === form.leadId);
  const visibleLeads = useMemo(() => {
    const term = leadSearch.trim().toLowerCase();
    return leads.filter((lead) => !term || [lead.name, lead.email, lead.phone].some((value) => String(value || '').toLowerCase().includes(term)));
  }, [leads, leadSearch]);
  const filteredMeetings = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return meetings.filter((meeting) => {
      const matchesSearch = !query || [meeting.lead_name, meeting.lead_email, meeting.assigned_to_name, meeting.topic, meeting.agenda]
        .some((value) => String(value || '').toLowerCase().includes(query));
      const meetingDate = meeting.start_time ? new Date(meeting.start_time).toLocaleDateString('en-CA') : '';
      return matchesSearch
        && (!filters.assignedTo || meeting.assigned_to === filters.assignedTo)
        && (!filters.date || meetingDate === filters.date)
        && (!filters.status || (filters.status === 'active') === (meeting.is_active !== false));
    });
  }, [meetings, filters]);
  const meetingMetrics = useMemo(() => ({
    total: filteredMeetings.length,
    today: filteredMeetings.filter((meeting) => meeting.start_time && new Date(meeting.start_time).toLocaleDateString('en-CA') === todayKey).length,
    upcoming: filteredMeetings.filter((meeting) => meeting.start_time && new Date(meeting.start_time).getTime() > Date.now() && meeting.is_active !== false).length,
    inactive: filteredMeetings.filter((meeting) => meeting.is_active === false).length,
  }), [filteredMeetings]);
  const pageCount = Math.max(1, Math.ceil(filteredMeetings.length / MEETINGS_PER_PAGE));
  const activePage = Math.min(currentPage, pageCount);
  const pageMeetings = filteredMeetings.slice((activePage - 1) * MEETINGS_PER_PAGE, activePage * MEETINGS_PER_PAGE);
  useEffect(() => { setCurrentPage(1); }, [filters]);
  useEffect(() => { setCurrentPage((page) => Math.min(page, pageCount)); }, [pageCount]);

  const updateFilter = (event) => setFilterDraft((current) => ({ ...current, [event.target.name]: event.target.value }));
  const applyFilters = () => setFilters({ ...filterDraft });
  const resetFilters = () => { setFilterDraft(emptyFilters); setFilters(emptyFilters); };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await axiosClient.get('/tenant/integrations/meetings/providers');
      const integrations = data?.data || [];
      const connectedMeetingProviders = integrations.filter((provider) =>
        MEETING_PROVIDER_KEYS.has(provider.key) && provider.connected === true);
      const connectedMailProviders = integrations.filter((provider) =>
        MAIL_PROVIDER_KEYS.has(provider.key) && provider.connected === true);
      setProviders(connectedMeetingProviders);
      setMailProviders(connectedMailProviders);
      setReminderMailProvider((current) => connectedMailProviders.some((provider) => provider.key === current)
        ? current : connectedMailProviders[0]?.key || '');
      setActiveProviderKey((current) => connectedMeetingProviders.some((provider) => provider.key === current)
        ? current : connectedMeetingProviders[0]?.key || '');
      const [leadResult, userResult] = await Promise.allSettled([
        axiosClient.get('/crm/leads'),
        axiosClient.get('/tenant/integrations/meetings/assignees'),
      ]);
      setLeads(leadResult.status === 'fulfilled' ? unwrap(leadResult.value) || [] : []);
      setUsers(userResult.status === 'fulfilled' ? unwrap(userResult.value) || [] : []);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not load meetings.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!activeProvider?.connected) { setMeetings([]); return; }
    axiosClient.get('/tenant/integrations/meetings/records', { params: { provider: activeProvider.key } })
      .then((response) => setMeetings(unwrap(response) || []))
      .catch((error) => toast.error(error.response?.data?.error?.message || `Could not load ${activeProvider.name} meetings.`));
  }, [activeProvider?.key, activeProvider?.connected, activeProvider?.name]);
  useEffect(() => {
    if (!dropdownOpen) return undefined;
    const closeOutside = (event) => { if (!dropdownRef.current?.contains(event.target)) setDropdownOpen(false); };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [dropdownOpen]);

  const openCreate = () => { setEditingId(null); setForm({ ...emptyForm(), assignedTo: currentUserId }); setReminderMailProvider(mailProviders[0]?.key || ''); setLeadSearch(''); setShowForm(true); };
  const openEdit = (meeting) => {
    setEditingId(meeting.id);
    setForm({
      leadId: meeting.lead_id || '', leadEmail: meeting.lead_email || '', assignedTo: currentUserId,
      topic: meeting.topic || '', startTime: dateTimeValue(meeting.start_time), duration: String(meeting.duration || 30), agenda: meeting.agenda || '',
    });
    setLeadSearch('');
    setDropdownOpen(false);
    setShowForm(true);
  };
  const createMeeting = async (event) => {
    event.preventDefault();
    if (!form.leadId) { toast.error('Search and select a lead first.'); return; }
    if (!form.assignedTo) { toast.error('Select a team member to assign the meeting to.'); return; }
    setSaving(true);
    try {
      const payload = {
        ...form, duration: Number(form.duration), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        reminderMailProvider: reminderMailProvider || undefined,
      };
      const basePath = activeProvider?.key === 'zoom' ? '/tenant/integrations/zoom/meetings' : `/tenant/integrations/${activeProvider?.key}/meetings`;
      if (editingId) await axiosClient.patch(`${basePath}/${editingId}`, { ...payload, attendeeEmail: form.leadEmail || undefined });
      else {
        const response = await axiosClient.post(basePath, { ...payload, attendeeEmail: form.leadEmail || undefined });
        const result = unwrap(response);
        if (result?.reminderEmail?.sent) toast.success(`Meeting created and reminder sent to ${result.reminderEmail.to}.`);
        else if (result?.reminderEmail) toast.warning(`Meeting created, but reminder email was not sent: ${result.reminderEmail.message}`);
        else toast.success(`Meeting created with ${activeProvider?.name || 'provider'}.`);
      }
      if (editingId) toast.success('Meeting updated.');
      setShowForm(false);
      setEditingId(null);
      await load();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not create meeting.'); }
    finally { setSaving(false); }
  };

  const toggleActive = async (meeting) => {
    const isActive = !meeting.is_active;
    try {
      await axiosClient.patch(`/tenant/integrations/zoom/meetings/${meeting.id}/status`, { isActive });
      setMeetings((current) => current.map((item) => item.id === meeting.id ? { ...item, is_active: isActive } : item));
      toast.success(`Meeting marked ${isActive ? 'active' : 'inactive'}.`);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to update meeting status.'); }
  };

  if (loading) return <div className="card" style={{ padding: 24 }}>Loading meetings…</div>;
  if (!providers.length) return <div className="card" style={{ padding: 24 }}><h2>No meeting providers connected</h2><p className="muted">Connect a meeting provider in Workspace Settings → Integrations to see it here.</p><Link to="/module/settings/integrations">Open Integrations</Link></div>;

  return <section className="card" style={{ padding: 22, display: 'grid', gap: 18 }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
      <div><span className="eyebrow">COMMUNICATION</span><h1 style={{ margin: '5px 0' }}>Meetings</h1><p className="muted" style={{ margin: 0 }}>Schedule a meeting with a lead and share its calendar or join link.</p></div>
      <div style={{ display: 'flex', gap: 8 }}><button className="ghost" type="button" onClick={load}><RefreshCw size={15} /> Refresh</button>{activeProvider?.connected && <button className="primary" type="button" onClick={openCreate}><Plus size={15} /> Create {activeProvider.name} meeting</button>}</div>
    </header>
    {providers.map((provider) => <div key={provider.code} onClick={() => { setActiveProviderKey(provider.key); setShowForm(false); setEditingId(null); }} style={{ padding: 12, borderRadius: 9, background: activeProviderKey === provider.key ? '#eef5ff' : '#f7f9fc', border: activeProviderKey === provider.key ? '1px solid #8bb5e8' : '1px solid transparent', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', cursor: 'pointer' }}>
      <span><Video size={16} style={{ verticalAlign: '-3px', marginRight: 7 }} /><strong>{provider.name}</strong><span className="muted"> · {provider.connected ? `Connected${(provider.accountEmail || provider.zoomEmail) ? ` as ${provider.accountEmail || provider.zoomEmail}` : ''}${provider.connectionIssue ? ' · Needs attention' : ''}` : 'Not connected'}</span></span>
      {provider.connectionIssue ? <Link to="/module/settings/integrations">Reconnect in Integrations</Link> : provider.connected ? <span style={{ color: '#087443' }}>Ready</span> : <Link to="/module/settings/integrations">Connect in Integrations</Link>}
    </div>)}
    {activeProvider?.connected && activeProvider.key === 'zoom' && <>
      <section className="meeting-metrics" aria-label="Meeting summary">
        <article><span className="meeting-metric-icon blue"><Video size={19} /></span><div><strong>{meetingMetrics.total}</strong><span>All Meetings</span></div></article>
        <article><span className="meeting-metric-icon violet"><CalendarDays size={19} /></span><div><strong>{meetingMetrics.today}</strong><span>Today</span></div></article>
        <article><span className="meeting-metric-icon amber"><Clock3 size={19} /></span><div><strong>{meetingMetrics.upcoming}</strong><span>Upcoming</span></div></article>
        <article><span className="meeting-metric-icon green"><CircleCheck size={19} /></span><div><strong>{meetingMetrics.inactive}</strong><span>Inactive</span></div></article>
      </section>
      <section className="meeting-filters" aria-label="Filter meetings">
        <label className="meeting-search"><Search size={17} /><input name="search" value={filterDraft.search} onChange={updateFilter} placeholder="Search meetings, leads, or assignees" aria-label="Search meetings" /></label>
        <select name="assignedTo" value={filterDraft.assignedTo} onChange={updateFilter} aria-label="Filter by assignee"><option value="">All Assignees</option>{users.map((person) => <option key={person.id || person.user_id} value={person.id || person.user_id}>{person.name || person.user_name}</option>)}</select>
        <select name="status" value={filterDraft.status} onChange={updateFilter} aria-label="Filter by active status"><option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        <label className="meeting-date-filter"><span>Date</span><input type="date" name="date" value={filterDraft.date} onChange={updateFilter} aria-label="Filter by meeting date" /></label>
        <button type="button" className="meeting-filter-apply" onClick={applyFilters}><Filter size={15} /> Filter</button>
        <button type="button" className="meeting-filter-reset" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
      </section>
    </>}
    {activeProvider?.connected && showForm && <div className="meeting-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}>
      <section className="meeting-modal" role="dialog" aria-modal="true" aria-labelledby="meeting-form-title">
        <header className="meeting-modal-header"><div className="meeting-modal-title-icon"><Video size={20} /></div><div className="meeting-modal-heading"><span className="eyebrow">LEAD ACTIVITY</span><h2 id="meeting-form-title">{editingId ? 'Edit Meeting' : 'Create Meeting'}</h2><p>{editingId ? 'Update the meeting details and linked lead.' : 'Set up a meeting and link it to a lead.'}</p></div><button className="meeting-modal-close" type="button" aria-label="Close" onClick={() => setShowForm(false)}><X size={19} /></button></header>
        <form className="meeting-form" onSubmit={createMeeting}>
          <div className="meeting-form-section-title">Lead details</div>
          <>
          <label className="meeting-field meeting-field-full">Contact / Lead
            <div ref={dropdownRef} className="meeting-lead-picker">
              <div className="meeting-lead-input"><Search size={17} /><input required value={selectedLead ? `${selectedLead.name} · ${selectedLead.email || 'No email'}` : leadSearch} onFocus={() => setDropdownOpen(true)} onChange={(event) => { setLeadSearch(event.target.value); setForm((current) => ({ ...current, leadId: '', leadEmail: '' })); setDropdownOpen(true); }} placeholder="Search by name, email, or phone" autoComplete="off" /></div>
              {dropdownOpen && <div className="meeting-lead-options">
                {visibleLeads.length ? visibleLeads.slice(0, 50).map((lead) => <button className="meeting-lead-option" key={lead.id || lead.lead_id} type="button" onClick={() => { setForm((current) => ({ ...current, leadId: lead.id || lead.lead_id, leadEmail: lead.email || '', topic: current.topic || `Meeting with ${lead.name}` })); setLeadSearch(''); setDropdownOpen(false); }}><strong>{lead.name}</strong><span>{lead.email || 'No email'}{lead.phone ? ` · ${lead.phone}` : ''}</span></button>) : <div className="meeting-lead-empty">No matching leads.</div>}
              </div>}
            </div>
          </label>
          <label className="meeting-field">Lead email<input readOnly value={form.leadEmail} placeholder="Auto-filled from lead" /></label>
          <label className="meeting-field">Assign to<select required value={form.assignedTo || currentUserId} onChange={(event) => setForm((current) => ({ ...current, assignedTo: event.target.value }))}>{assigneeOptions.map((person) => <option key={person.id || person.user_id} value={person.id || person.user_id}>{person.name || person.user_name}</option>)}</select></label>
          {!editingId && (mailProviders.length > 0
            ? <label className="meeting-field meeting-field-full">Send reminder from<select value={reminderMailProvider} onChange={(event) => setReminderMailProvider(event.target.value)}>{mailProviders.map((provider) => <option key={provider.key} value={provider.key}>{provider.name}{provider.accountEmail ? ` · ${provider.accountEmail}` : ''}</option>)}</select></label>
            : <p className="meeting-field-full meeting-optional">Connect Gmail, Zoho Mail, or Outlook Mail in Integrations to send the lead a meeting reminder automatically.</p>)}
          </>
          <div className="meeting-form-section-title meeting-field-full">Schedule with {activeProvider.name}</div>
          <label className="meeting-field meeting-field-full">Meeting title<input required maxLength="200" value={form.topic} onChange={(event) => setForm((current) => ({ ...current, topic: event.target.value }))} placeholder="e.g. Product demo" /></label>
          <label className="meeting-field">Date and time<input required type="datetime-local" value={form.startTime} onChange={(event) => setForm((current) => ({ ...current, startTime: event.target.value }))} /></label>
          <label className="meeting-field">Duration<select required value={form.duration} onChange={(event) => setForm((current) => ({ ...current, duration: event.target.value }))}><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">1 hour</option><option value="90">1 hour 30 minutes</option><option value="120">2 hours</option></select></label>
          <label className="meeting-field meeting-field-full">Agenda <span className="meeting-optional">Optional</span><textarea maxLength="2000" value={form.agenda} onChange={(event) => setForm((current) => ({ ...current, agenda: event.target.value }))} placeholder="Add a short note about the meeting" rows="3" /></label>
          <footer className="meeting-form-footer"><span>{editingId ? `The ${activeProvider.name} meeting and CRM record will be updated.` : activeProvider.key === 'microsoft_teams' ? 'An Outlook calendar event and invite will be created. A Teams join link is included when available.' : `A ${activeProvider.name} meeting and join link will be created.`}</span><div><button className="meeting-cancel-button" type="button" onClick={() => setShowForm(false)}>Cancel</button><button className="meeting-submit-button" type="submit" disabled={saving}>{saving ? (editingId ? 'Saving…' : 'Creating…') : <>{editingId ? <Pencil size={15} /> : <Plus size={16} />}{editingId ? 'Save Changes' : 'Create Meeting'}</>}</button></div></footer>
        </form>
      </section>
    </div>}
    {activeProvider?.connected && <div className="meeting-table-card"><div className="meeting-table-scroll"><h2>{activeProvider.name} meetings</h2><table><thead><tr>{['Contact / Lead', 'Email', 'Assigned To', 'Date & Time', 'Duration', 'Link', 'Action'].map((label) => <th key={label}>{label}</th>)}</tr></thead><tbody>{pageMeetings.length ? pageMeetings.map((meeting) => <tr key={meeting.id}><td>{meeting.lead_name || meeting.topic || 'Lead unavailable'}</td><td>{meeting.lead_email || '—'}</td><td>{meeting.assigned_to_name || '—'}</td><td>{formatDate(meeting.start_time)}</td><td>{meeting.duration} min</td><td>{meeting.join_url ? <a href={meeting.join_url} target="_blank" rel="noreferrer">Join meeting <ExternalLink size={13} /></a> : meeting.event_url ? <a href={meeting.event_url} target="_blank" rel="noreferrer">Open calendar event <ExternalLink size={13} /></a> : '—'}</td><td><div className="meeting-row-actions">{meeting.meeting_record_id && <button className="ghost" type="button" title="Edit meeting" aria-label="Edit meeting" onClick={() => openEdit(meeting)}><Pencil size={16} /></button>}{activeProvider.key === 'zoom' && meeting.meeting_record_id && <button className={`ghost ${meeting.is_active === false ? 'meeting-status-inactive' : 'meeting-status-active'}`} type="button" title={meeting.is_active === false ? 'Mark active' : 'Mark inactive'} aria-label={meeting.is_active === false ? 'Mark active' : 'Mark inactive'} onClick={() => toggleActive(meeting)}>{meeting.is_active === false ? <ToggleLeft size={19} /> : <ToggleRight size={19} />}</button>}</div></td></tr>) : <tr><td colSpan="7" className="meeting-empty">{meetings.length ? 'No meetings match these filters.' : 'No scheduled meetings yet.'}</td></tr>}</tbody></table></div>
      <div className="meeting-pagination"><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage <= 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}>Previous</button>{Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={activePage === number ? 'page' : undefined} className={activePage === number ? 'active' : ''} onClick={() => setCurrentPage(number)}>{number}</button>)}<button type="button" disabled={activePage >= pageCount} onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}>Next</button></div>
    </div>}
  </section>;
}
