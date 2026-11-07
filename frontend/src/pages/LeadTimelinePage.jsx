import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  CalendarDays,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  Clock3,
  Edit3,
  ExternalLink,
  FileText,
  History,
  LoaderCircle,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Video,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import MailInboxPage from './MailInboxPage';
import LeadSmsPanel from '../features/sms/components/LeadSmsPanel';
import CallLeadButton from '../features/calling/components/CallLeadButton';
import { useSmsStore } from '../features/sms/store/useSmsStore';
import QuickNoteModal from './leads/components/QuickNoteModal';
import LogCallModal from './leads/components/LogCallModal';
import FollowUpModal from './leads/components/FollowUpModal';
import '../styles/LeadTimelinePage.css';

const EVENT_ICONS = {
  activity: Activity,
  task: ClipboardList,
  follow_up: CalendarClock,
  note: FileText,
  call: Phone,
  meeting: Video,
  email: Mail,
  message: MessageSquare,
  document: FileText,
};
const EVENT_LABELS = {
  activity: 'Activity', task: 'Task', follow_up: 'Follow-up', note: 'Note',
  call: 'Call', meeting: 'Meeting', email: 'Email', message: 'Message', document: 'Document',
};
const TABS = ['Overview', 'Activities', 'Notes', 'Documents', 'History'];
const formatDate = (value, options = { dateStyle: 'medium', timeStyle: 'short' }) => {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString(undefined, options);
};
const pretty = (value) => String(value || '').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const initials = (name) => String(name || 'Lead').trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || 'L';

function eventMatchesTab(event, tab) {
  if (tab === 'Notes') return event.event_type === 'note';
  if (tab === 'Documents') return event.event_type === 'document';
  if (tab === 'Activities') return event.event_type !== 'note' && event.event_type !== 'document';
  return true;
}

function meetingLinkInfo(value) {
  const candidate = String(value || '').match(/https?:\/\/[^\s<>]+/i)?.[0]?.replace(/[),.;]+$/, '');
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (!['https:', 'http:'].includes(url.protocol)) return null;
    const host = url.hostname.toLowerCase();
    const provider = host.includes('zoom.us') ? 'Zoom'
      : host === 'meet.google.com' || host.endsWith('.meet.google.com') ? 'Google Meet'
        : host.includes('teams.microsoft.com') ? 'Microsoft Teams'
          : host;
    return { href: url.href, provider };
  } catch {
    return null;
  }
}

function TimelineEvent({ event }) {
  const Icon = EVENT_ICONS[event.event_type] || History;
  const eventType = event.event_type || 'activity';
  const detail = eventType === 'call'
    ? [event.status ? `${pretty(event.status)} call` : 'Call', event.title && event.title !== 'Call' ? pretty(event.title) : null].filter(Boolean).join(' · ')
    : eventType === 'follow_up'
      ? [event.title || 'Follow-up', event.status ? pretty(event.status) : null].filter(Boolean).join(' · ')
      : event.title || EVENT_LABELS[eventType] || 'Activity';
  const meeting = eventType === 'meeting' ? meetingLinkInfo(event.description) : null;

  return (
    <li className={`lead-detail-timeline-item type-${eventType}`}>
      <span className="lead-detail-timeline-marker"><Icon size={15} /></span>
      <article className="lead-detail-timeline-card">
        <div className="lead-detail-timeline-card-head"><strong>{detail}</strong><time>{formatDate(event.occurred_at)}</time></div>
        <div className="lead-detail-timeline-meta">
          <span className={`lead-detail-type-pill type-pill-${eventType}`}>{EVENT_LABELS[eventType] || pretty(eventType)}</span>
          {event.actor_name && <span>by {event.actor_name}</span>}
        </div>
        {meeting ? <div className="lead-meeting-action">
          <span className="lead-meeting-provider"><Video size={14} />{meeting.provider}</span>
          <a href={meeting.href} target="_blank" rel="noopener noreferrer" aria-label={`Join ${meeting.provider} meeting`}>
            Join meeting <ExternalLink size={13} />
          </a>
        </div> : event.description && <p>{event.description}</p>}
      </article>
    </li>
  );
}

export default function LeadTimelinePage() {
  const { id } = useParams();
  const location = useLocation();
  const leadsPath = location.pathname.startsWith('/module/') ? '/module/leads' : '/crm/leads';
  const [lead, setLead] = useState(null);
  const [events, setEvents] = useState([]);
  const [connectedMailProviders, setConnectedMailProviders] = useState([]);
  const smsStatus = useSmsStore((state) => state.status);
  const fetchSmsStatus = useSmsStore((state) => state.fetchStatus);
  const [activeTab, setActiveTab] = useState('Overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', email: '', phone: '', source: '', status: '' });

  const loadLead = async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await axiosClient.get(`/crm/leads/${id}/timeline`);
      const result = data?.data ?? data;
      setLead(result?.lead || null);
      setEvents(Array.isArray(result?.events) ? result.events : []);
      if (result?.lead) setEditForm({
        name: result.lead.name || '', email: result.lead.email || '', phone: result.lead.phone || '',
        source: result.lead.source || '', status: result.lead.status || '',
      });
      if (!result?.lead) setError('This lead could not be found or is outside your visibility.');
    } catch (requestError) {
      const message = requestError.response?.data?.error?.message || 'Could not load this lead and its activity records.';
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadLead(); }, [id]);
  useEffect(() => {
    axiosClient.get('/tenant/integrations').then(({ data }) => {
      const mailKeys = new Set(['gmail', 'zoho_mail', 'outlook_mail']);
      setConnectedMailProviders((data?.data || []).filter((provider) => mailKeys.has(provider.key) && provider.connected === true));
    }).catch(() => setConnectedMailProviders([]));
    fetchSmsStatus({ force: true });
  }, [fetchSmsStatus]);

  const visibleEvents = useMemo(() => events.filter((event) => eventMatchesTab(event, activeTab)), [events, activeTab]);
  const tabs = [...TABS, ...(connectedMailProviders.length ? ['Emails'] : []), ...(smsStatus?.enabled && smsStatus?.access?.view ? ['SMS'] : [])];
  const activityGroups = useMemo(() => {
    const grouped = new Map();
    events.forEach((event) => {
      const key = event.event_type || 'activity';
      if (!grouped.has(key)) grouped.set(key, { type: key, count: 0, latest: event.occurred_at });
      grouped.get(key).count += 1;
    });
    return [...grouped.values()].sort((a, b) => new Date(b.latest || 0) - new Date(a.latest || 0)).slice(0, 4);
  }, [events]);
  const customFields = lead?.custom_fields && typeof lead.custom_fields === 'object' ? lead.custom_fields : {};
  const leadInformation = [
    ['Full name', lead?.name], ['Email address', lead?.email], ['Phone number', lead?.phone],
    ['Lead status', pretty(lead?.status) || '—'], ['Lead source', lead?.source || '—'],
    ['Lead type', lead?.lead_type_name || '—'], ['Interest', lead?.interest || customFields.interest || customFields.product_interest || customFields.service_interest || '—'],
    ['Assigned to', lead?.assigned_to_name || 'Unassigned'], ['Location', lead?.location || customFields.location || customFields.city || '—'],
    ['Created on', formatDate(lead?.created_at, { dateStyle: 'medium' })],
  ];
  const otherFields = Object.entries(customFields).filter(([key]) => !['location', 'city', 'interest', 'product_interest', 'service_interest', 'address'].includes(key.toLowerCase()));

  const saveLeadEdits = async (event) => {
    event.preventDefault();
    setSavingEdit(true);
    try {
      await axiosClient.patch(`/crm/leads/${id}`, {
        name: editForm.name.trim(),
        email: editForm.email.trim() || null,
        phone: editForm.phone.trim() || null,
        source: editForm.source.trim() || null,
        status: editForm.status.trim(),
      });
      setEditOpen(false);
      toast.success('Lead details updated.');
      await loadLead();
    } catch (saveError) {
      toast.error(saveError.response?.data?.error?.message || 'Could not update this lead.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <main className="lead-detail-page">
      <div className="lead-detail-breadcrumb"><Link to={leadsPath}><ArrowLeft size={15} /> Back to Leads</Link><ChevronRight size={14} /><span>Lead details</span></div>
      {loading ? (
        <section className="lead-detail-state"><LoaderCircle className="lead-detail-spinner" size={23} /><span>Loading lead details and activities…</span></section>
      ) : error || !lead ? (
        <section className="lead-detail-state lead-detail-error"><div><strong>Unable to display this lead</strong><span>{error || 'Lead not found.'}</span></div><button type="button" onClick={loadLead}>Try again</button></section>
      ) : <>
        <div className="lead-detail-columns">
          <section className="lead-detail-main-column">
            <article className="lead-detail-profile-card">
              <div className="lead-detail-profile-top">
                <div className="lead-detail-avatar">{initials(lead.name)}</div>
                <div className="lead-detail-profile-name"><span className="lead-detail-eyebrow">LEAD PROFILE</span><h1>{lead.name}</h1><a href={lead.email ? `mailto:${lead.email}` : undefined}>{lead.email || 'No email address'}</a></div>
                <span className={`lead-detail-status status-${String(lead.status || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}><i />{pretty(lead.status) || 'Unknown status'}</span>
                <CallLeadButton lead={{ ...lead, lead_id: lead.lead_id || id }} className="lead-detail-edit-button" label="Call" />
                <button type="button" className="lead-detail-edit-button" onClick={() => setNoteOpen(true)}><FileText size={14} /> Add note</button>
                <button type="button" className="lead-detail-edit-button" onClick={() => setCallOpen(true)}><Phone size={14} /> Log call</button>
                <button type="button" className="lead-detail-edit-button" onClick={() => setFollowUpOpen(true)}><CalendarClock size={14} /> Follow-up</button>
                <button type="button" className="lead-detail-edit-button" onClick={() => setEditOpen(true)}><Edit3 size={14} /> Edit lead</button>
              </div>
              <div className="lead-detail-profile-facts">
                <div><CalendarDays size={15} /><span>Created {formatDate(lead.created_at, { dateStyle: 'medium' })}</span></div>
                <div><Mail size={15} /><span>{lead.email || 'Email not provided'}</span></div>
                <div><Phone size={15} /><span>{lead.phone || 'Phone not provided'}</span></div>
                <div><MapPin size={15} /><span>{lead.location || customFields.location || customFields.city || 'Location not provided'}</span></div>
              </div>
            </article>

            <section className="lead-detail-summary-grid" aria-label="Lead summary">
              <article className="lead-detail-summary-card"><span className="summary-icon summary-blue"><Activity size={16} /></span><div><small>Source</small><strong>{lead.source || '—'}</strong></div></article>
              <article className="lead-detail-summary-card"><span className="summary-icon summary-violet"><UsersRound size={16} /></span><div><small>Lead type</small><strong>{lead.lead_type_name || '—'}</strong></div></article>
              <article className="lead-detail-summary-card"><span className="summary-icon summary-amber"><MessageSquare size={16} /></span><div><small>Interest</small><strong>{lead.interest || customFields.interest || customFields.product_interest || customFields.service_interest || '—'}</strong></div></article>
              <article className="lead-detail-summary-card"><span className="summary-icon summary-green"><UserRound size={16} /></span><div><small>Assigned to</small><strong>{lead.assigned_to_name || 'Unassigned'}</strong></div></article>
            </section>

            <nav className="lead-detail-tabs" aria-label="Lead detail sections" role="tablist">
              {tabs.map((tab) => <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={activeTab === tab ? 'active' : ''} onClick={() => setActiveTab(tab)}>{tab}{tab !== 'Overview' && tab !== 'Emails' && tab !== 'SMS' && <span>{tab === 'Documents' ? events.filter((event) => event.event_type === 'document').length : events.filter((event) => eventMatchesTab(event, tab)).length}</span>}</button>)}
            </nav>

            {activeTab === 'Overview' ? <>
              <section className="lead-detail-panel">
                <div className="lead-detail-panel-heading"><div><span className="lead-detail-eyebrow">RECORD</span><h2>Lead information</h2></div><span className="lead-detail-panel-hint">Core details and assignment</span></div>
                <div className="lead-detail-info-grid">{leadInformation.map(([label, value]) => <div className="lead-detail-info-item" key={label}><span>{label}</span><strong>{value || '—'}</strong></div>)}</div>
                {otherFields.length > 0 && <div className="lead-detail-custom-fields"><h3>Additional information</h3><div className="lead-detail-info-grid">{otherFields.map(([key, value]) => <div className="lead-detail-info-item" key={key}><span>{pretty(key)}</span><strong>{typeof value === 'object' ? JSON.stringify(value) : String(value ?? '—')}</strong></div>)}</div></div>}
              </section>
              <section className="lead-detail-panel lead-detail-recent-panel">
                <div className="lead-detail-panel-heading"><div><span className="lead-detail-eyebrow">ENGAGEMENT</span><h2>Recent activities</h2></div><span className="lead-detail-panel-hint">{events.length} total records</span></div>
                {activityGroups.length ? <div className="lead-detail-recent-groups">{activityGroups.map((group) => { const Icon = EVENT_ICONS[group.type] || History; return <div className="lead-detail-recent-group" key={group.type}><span className={`recent-icon type-${group.type}`}><Icon size={16} /></span><div><strong>{EVENT_LABELS[group.type] || pretty(group.type)}</strong><small>Latest {formatDate(group.latest)}</small></div><b>{group.count}</b></div>; })}</div> : <div className="lead-detail-inline-empty"><Activity size={17} /><span>No activities recorded for this lead yet.</span></div>}
              </section>
            </> : activeTab === 'Emails' ? <MailInboxPage leadId={id} leadEmail={lead.email || ''} leadName={lead.name || ''} embedded /> : activeTab === 'SMS' ? <LeadSmsPanel leadId={id} lead={lead} /> : <section className="lead-detail-panel lead-detail-tab-panel" role="tabpanel">
              <div className="lead-detail-panel-heading"><div><span className="lead-detail-eyebrow">LEAD RECORD</span><h2>{activeTab}</h2></div><span className="lead-detail-panel-hint">{visibleEvents.length} {visibleEvents.length === 1 ? 'record' : 'records'}</span></div>
              {visibleEvents.length ? <ol className="lead-detail-tab-list">{visibleEvents.map((event) => <TimelineEvent key={`${event.event_type}-${event.id}`} event={event} />)}</ol> : <div className="lead-detail-inline-empty"><Activity size={18} /><span>No {activeTab.toLowerCase()} have been recorded for this lead.</span></div>}
            </section>}
          </section>

          <aside className="lead-detail-side-column">
            <section className="lead-detail-timeline-panel">
              <header className="lead-detail-timeline-header"><div><span className="lead-detail-eyebrow">LEAD JOURNEY</span><h2>Activity timeline</h2></div><span className="lead-detail-activity-count">{events.length}</span></header>
              <p className="lead-detail-timeline-subtitle">Latest interactions and updates</p>
              {events.length ? <ol className="lead-detail-timeline-list">{events.map((event) => <TimelineEvent key={`${event.event_type}-${event.id}`} event={event} />)}</ol> : <div className="lead-detail-inline-empty"><Clock3 size={18} /><span>No activity recorded yet.</span></div>}
              {events.length === 1000 && <p className="lead-detail-limit-note">Showing the latest 1,000 records.</p>}
            </section>
          </aside>
        </div>
        {editOpen && <div className="lead-detail-edit-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !savingEdit) setEditOpen(false); }}>
          <form className="lead-detail-edit-modal" role="dialog" aria-modal="true" aria-labelledby="lead-detail-edit-title" onSubmit={saveLeadEdits}>
            <header><div><span className="lead-detail-eyebrow">LEAD RECORD</span><h2 id="lead-detail-edit-title">Edit lead</h2><p>Update the lead’s contact and qualification details.</p></div><button type="button" aria-label="Close edit form" onClick={() => setEditOpen(false)} disabled={savingEdit}>×</button></header>
            <div className="lead-detail-edit-fields">
              <label>Full name<input required minLength={1} value={editForm.name} onChange={(event) => setEditForm((current) => ({ ...current, name: event.target.value }))} /></label>
              <label>Email<input type="email" value={editForm.email} onChange={(event) => setEditForm((current) => ({ ...current, email: event.target.value }))} /></label>
              <label>Phone<input type="tel" value={editForm.phone} onChange={(event) => setEditForm((current) => ({ ...current, phone: event.target.value }))} /></label>
              <label>Source<input value={editForm.source} onChange={(event) => setEditForm((current) => ({ ...current, source: event.target.value }))} /></label>
              <label>Status<input value={editForm.status} onChange={(event) => setEditForm((current) => ({ ...current, status: event.target.value }))} /></label>
            </div>
            <footer><button type="button" onClick={() => setEditOpen(false)} disabled={savingEdit}>Cancel</button><button type="submit" disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save changes'}</button></footer>
          </form>
        </div>}
      </>}
      <QuickNoteModal isOpen={noteOpen} onClose={() => setNoteOpen(false)} leadId={id} onNoteAdded={loadLead} />
        <LogCallModal isOpen={callOpen} onClose={() => setCallOpen(false)} leadId={id} onCallLogged={loadLead} />
        <FollowUpModal isOpen={followUpOpen} onClose={() => setFollowUpOpen(false)} leadId={id} onFollowUpCreated={loadLead} />
      </main>
  );
}
