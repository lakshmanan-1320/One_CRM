import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CircleCheck, Clock3, ExternalLink, Filter, Pencil, Plus, RefreshCw, RotateCcw, Search, ToggleLeft, ToggleRight, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import { currentUserOnly, getCurrentUserId } from '../utils/currentUser';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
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

  const providerOptions = providers.map((provider) => ({ value: provider.key, label: provider.name, icon: Video }));
  const meetingState = (meeting) => {
    if (meeting.is_active === false) return { tone: 'muted', label: 'Inactive' };
    if (!meeting.start_time) return { tone: 'muted', label: 'Not scheduled' };
    const start = new Date(meeting.start_time).getTime();
    const end = start + Number(meeting.duration || 30) * 60000;
    if (Date.now() > end) return { tone: 'muted', label: 'Completed' };
    if (Date.now() >= start) return { tone: 'ok', label: 'Live now' };
    if (new Date(meeting.start_time).toLocaleDateString('en-CA') === todayKey) return { tone: 'accent', label: 'Today' };
    return { tone: 'info', label: 'Upcoming' };
  };

  if (loading) return <div className="ui-page"><div className="ui-card tm-empty"><RefreshCw size={22} className="tm-spin" /><span>Loading meetings…</span></div></div>;
  if (!providers.length) return <div className="ui-page">
    <PageHeader crumbs={['Communication', 'Meetings']} title="Meetings" subtitle="Schedule a meeting with a lead and share its calendar or join link." icon={Video} />
    <div className="ui-card tm-empty"><Video size={28} /><strong>No meeting providers connected</strong><span>Connect a meeting provider in Workspace Settings → Integrations to see it here.</span><Link className="ui-btn ui-btn--secondary ui-btn--sm" to="/module/settings/integrations">Open Integrations</Link></div>
  </div>;

  return <div className="ui-page tm-page">
    <PageHeader
      variant="split"
      crumbs={['Communication', 'Meetings']}
      title="Meetings"
      subtitle="Schedule a meeting with a lead and share its calendar or join link."
      icon={Video}
      actions={<><button className="ui-btn ui-btn--secondary" type="button" onClick={load}><RefreshCw size={15} /> Refresh</button>{activeProvider?.connected && <button className="ui-btn ui-btn--primary" type="button" onClick={openCreate}><Plus size={15} /> Create {activeProvider.name} meeting</button>}</>}
      context={activeProvider?.connected && activeProvider.key === 'zoom' ? <dl className="tm-figures">
        <div><dt><Video size={13} /> All</dt><dd>{meetingMetrics.total}</dd></div>
        <div><dt><CalendarDays size={13} /> Today</dt><dd className="is-accent">{meetingMetrics.today}</dd></div>
        <div><dt><Clock3 size={13} /> Upcoming</dt><dd className="is-info">{meetingMetrics.upcoming}</dd></div>
        <div><dt><CircleCheck size={13} /> Inactive</dt><dd>{meetingMetrics.inactive}</dd></div>
      </dl> : null}
    />

    <section className="ui-card tm-providers" aria-label="Meeting providers">
      <SegmentedTabs label="Meeting provider" value={activeProvider?.key} onChange={(key) => { setActiveProviderKey(key); setShowForm(false); setEditingId(null); }} options={providerOptions} />
      <p className="tm-provider-state">
        {activeProvider?.connectionIssue
          ? <><StatusChip tone="warn" label="Needs attention" dot /> <Link to="/module/settings/integrations">Reconnect in Integrations</Link></>
          : activeProvider?.connected
            ? <><StatusChip tone="ok" label="Ready" dot /><span>{(activeProvider.accountEmail || activeProvider.zoomEmail) ? `Connected as ${activeProvider.accountEmail || activeProvider.zoomEmail}` : 'Connected'}</span></>
            : <><StatusChip tone="muted" label="Not connected" /> <Link to="/module/settings/integrations">Connect in Integrations</Link></>}
      </p>
    </section>

    {activeProvider?.connected && activeProvider.key === 'zoom' && <section className="ui-card tm-filters" aria-label="Filter meetings">
      <div className="ui-search tm-search"><Search size={15} /><input name="search" value={filterDraft.search} onChange={updateFilter} onKeyDown={(event) => { if (event.key === 'Enter') applyFilters(); }} placeholder="Search meetings, leads, or assignees" aria-label="Search meetings" /></div>
      <select className="ui-select" name="assignedTo" value={filterDraft.assignedTo} onChange={updateFilter} aria-label="Filter by assignee"><option value="">All Assignees</option>{users.map((person) => <option key={person.id || person.user_id} value={person.id || person.user_id}>{person.name || person.user_name}</option>)}</select>
      <select className="ui-select" name="status" value={filterDraft.status} onChange={updateFilter} aria-label="Filter by active status"><option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
      <input className="ui-input tm-date" type="date" name="date" value={filterDraft.date} onChange={updateFilter} aria-label="Filter by meeting date" />
      <button type="button" className="ui-btn ui-btn--primary" onClick={applyFilters}><Filter size={15} /> Filter</button>
      <button type="button" className="ui-btn ui-btn--ghost" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
    </section>}

    {activeProvider?.connected && <section className="ui-card ui-card--flush tm-schedule" aria-labelledby="tm-schedule-title">
      <header className="tm-schedule-head"><h2 id="tm-schedule-title">{activeProvider.name} meetings</h2><small>{filteredMeetings.length} meeting{filteredMeetings.length === 1 ? '' : 's'}</small></header>
      {pageMeetings.length ? <ul className="tm-list">{pageMeetings.map((meeting) => {
        const start = meeting.start_time ? new Date(meeting.start_time) : null;
        const state = meetingState(meeting);
        return <li key={meeting.id} className={`tm-row ${meeting.is_active === false ? 'is-off' : ''}`}>
          <span className={`tm-date ${state.label === 'Today' || state.label === 'Live now' ? 'is-today' : ''}`}>{start ? <><b>{start.getDate()}</b><small>{start.toLocaleDateString(undefined, { month: 'short' })}</small></> : <small>—</small>}</span>
          <span className="tm-time"><b>{start ? start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : 'Not scheduled'}</b><small>{meeting.duration} min</small></span>
          <span className="tm-lead"><Avatar name={meeting.lead_name || meeting.topic || '?'} /><span><b>{meeting.lead_name || meeting.topic || 'Lead unavailable'}</b><small>{meeting.lead_email || '—'}</small></span></span>
          <span className="tm-owner"><small>Assigned to</small><b>{meeting.assigned_to_name || '—'}</b></span>
          <StatusChip tone={state.tone} label={state.label} dot />
          <span className="tm-actions">
            {meeting.join_url ? <a className="ui-btn ui-btn--secondary ui-btn--sm" href={meeting.join_url} target="_blank" rel="noreferrer">Join <ExternalLink size={13} /></a> : meeting.event_url ? <a className="ui-btn ui-btn--secondary ui-btn--sm" href={meeting.event_url} target="_blank" rel="noreferrer">Event <ExternalLink size={13} /></a> : null}
            {meeting.meeting_record_id && <button className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" type="button" title="Edit meeting" aria-label="Edit meeting" onClick={() => openEdit(meeting)}><Pencil size={15} /></button>}
            {activeProvider.key === 'zoom' && meeting.meeting_record_id && <button className={`ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm tm-toggle ${meeting.is_active === false ? '' : 'is-on'}`} type="button" title={meeting.is_active === false ? 'Mark active' : 'Mark inactive'} aria-label={meeting.is_active === false ? 'Mark active' : 'Mark inactive'} onClick={() => toggleActive(meeting)}>{meeting.is_active === false ? <ToggleLeft size={19} /> : <ToggleRight size={19} />}</button>}
          </span>
        </li>;
      })}</ul> : <div className="tm-empty"><CalendarDays size={24} /><span>{meetings.length ? 'No meetings match these filters.' : 'No scheduled meetings yet.'}</span></div>}
      <footer className="tm-pages"><span>Page {activePage} of {pageCount}</span><div><button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={activePage <= 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}>Previous</button>{Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={activePage === number ? 'page' : undefined} className={`ui-btn ui-btn--sm ${activePage === number ? 'ui-btn--primary' : 'ui-btn--ghost'}`} onClick={() => setCurrentPage(number)}>{number}</button>)}<button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={activePage >= pageCount} onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}>Next</button></div></footer>
    </section>}

    <Modal
      open={Boolean(activeProvider?.connected && showForm)}
      onClose={() => setShowForm(false)}
      size="lg"
      title={editingId ? 'Edit Meeting' : 'Create Meeting'}
      subtitle={editingId ? 'Update the meeting details and linked lead.' : 'Set up a meeting and link it to a lead.'}
      footer={<><span className="tm-foot-note">{editingId ? `The ${activeProvider?.name} meeting and CRM record will be updated.` : activeProvider?.key === 'microsoft_teams' ? 'An Outlook calendar event and invite will be created. A Teams join link is included when available.' : `A ${activeProvider?.name} meeting and join link will be created.`}</span><button className="ui-btn ui-btn--ghost" type="button" onClick={() => setShowForm(false)}>Cancel</button><button className="ui-btn ui-btn--primary" type="submit" form="tm-form" disabled={saving}>{saving ? (editingId ? 'Saving…' : 'Creating…') : <>{editingId ? <Pencil size={15} /> : <Plus size={16} />}{editingId ? 'Save Changes' : 'Create Meeting'}</>}</button></>}
    >
      {activeProvider && <form id="tm-form" className="tm-form" onSubmit={createMeeting}>
        <div className="tm-form-section">Lead details</div>
        <div className="ui-field tm-wide"><span className="ui-label" id="tm-lead-label">Contact / Lead</span>
          <div ref={dropdownRef} className="tm-lead">
            <div className="ui-search"><Search size={15} /><input required aria-labelledby="tm-lead-label" value={selectedLead ? `${selectedLead.name} · ${selectedLead.email || 'No email'}` : leadSearch} onFocus={() => setDropdownOpen(true)} onChange={(event) => { setLeadSearch(event.target.value); setForm((current) => ({ ...current, leadId: '', leadEmail: '' })); setDropdownOpen(true); }} placeholder="Search by name, email, or phone" autoComplete="off" /></div>
            {dropdownOpen && <div className="tm-lead-menu" role="listbox">
              {visibleLeads.length ? visibleLeads.slice(0, 50).map((lead) => <button key={lead.id || lead.lead_id} type="button" role="option" aria-selected={form.leadId === (lead.id || lead.lead_id)} onClick={() => { setForm((current) => ({ ...current, leadId: lead.id || lead.lead_id, leadEmail: lead.email || '', topic: current.topic || `Meeting with ${lead.name}` })); setLeadSearch(''); setDropdownOpen(false); }}><Avatar name={lead.name} /><span><strong>{lead.name}</strong><small>{lead.email || 'No email'}{lead.phone ? ` · ${lead.phone}` : ''}</small></span></button>) : <p>No matching leads.</p>}
            </div>}
          </div>
        </div>
        <label className="ui-field"><span className="ui-label">Lead email</span><input className="ui-input" readOnly value={form.leadEmail} placeholder="Auto-filled from lead" /></label>
        <label className="ui-field"><span className="ui-label">Assign to</span><select className="ui-select" required value={form.assignedTo || currentUserId} onChange={(event) => setForm((current) => ({ ...current, assignedTo: event.target.value }))}>{assigneeOptions.map((person) => <option key={person.id || person.user_id} value={person.id || person.user_id}>{person.name || person.user_name}</option>)}</select></label>
        {!editingId && (mailProviders.length > 0
          ? <label className="ui-field tm-wide"><span className="ui-label">Send reminder from</span><select className="ui-select" value={reminderMailProvider} onChange={(event) => setReminderMailProvider(event.target.value)}>{mailProviders.map((provider) => <option key={provider.key} value={provider.key}>{provider.name}{provider.accountEmail ? ` · ${provider.accountEmail}` : ''}</option>)}</select></label>
          : <p className="tm-wide tm-hint">Connect Gmail, Zoho Mail, or Outlook Mail in Integrations to send the lead a meeting reminder automatically.</p>)}
        <div className="tm-form-section">Schedule with {activeProvider.name}</div>
        <label className="ui-field tm-wide"><span className="ui-label">Meeting title</span><input className="ui-input" required maxLength="200" value={form.topic} onChange={(event) => setForm((current) => ({ ...current, topic: event.target.value }))} placeholder="e.g. Product demo" /></label>
        <label className="ui-field"><span className="ui-label">Date and time</span><input className="ui-input" required type="datetime-local" value={form.startTime} onChange={(event) => setForm((current) => ({ ...current, startTime: event.target.value }))} /></label>
        <label className="ui-field"><span className="ui-label">Duration</span><select className="ui-select" required value={form.duration} onChange={(event) => setForm((current) => ({ ...current, duration: event.target.value }))}><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="45">45 minutes</option><option value="60">1 hour</option><option value="90">1 hour 30 minutes</option><option value="120">2 hours</option></select></label>
        <label className="ui-field tm-wide"><span className="ui-label">Agenda <em>Optional</em></span><textarea className="ui-input" maxLength="2000" value={form.agenda} onChange={(event) => setForm((current) => ({ ...current, agenda: event.target.value }))} placeholder="Add a short note about the meeting" rows="3" /></label>
      </form>}
    </Modal>
  </div>;
}
