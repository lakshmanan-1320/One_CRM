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
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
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


const EVENT_TONES = {
  activity: 'muted', task: 'violet', follow_up: 'warn', note: 'accent',
  call: 'ok', meeting: 'info', email: 'info', message: 'ok', document: 'violet',
};
const dayLabel = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Undated';
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const day = new Date(date); day.setHours(0, 0, 0, 0);
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
};
const groupByDay = (list) => {
  const groups = [];
  list.forEach((event) => {
    const label = dayLabel(event.occurred_at);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(event);
    else groups.push({ label, items: [event] });
  });
  return groups;
};

function TimelineEvent({ event, compact = false }) {
  const Icon = EVENT_ICONS[event.event_type] || History;
  const eventType = event.event_type || 'activity';
  const detail = eventType === 'call'
    ? [event.status ? `${pretty(event.status)} call` : 'Call', event.title && event.title !== 'Call' ? pretty(event.title) : null].filter(Boolean).join(' · ')
    : eventType === 'follow_up'
      ? [event.title || 'Follow-up', event.status ? pretty(event.status) : null].filter(Boolean).join(' · ')
      : event.title || EVENT_LABELS[eventType] || 'Activity';
  const meeting = eventType === 'meeting' ? meetingLinkInfo(event.description) : null;
  const time = formatDate(event.occurred_at, compact ? { timeStyle: 'short' } : { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <li className={`lt-event tone-${EVENT_TONES[eventType] || 'muted'}`}>
      <span className="lt-event-icon" aria-hidden="true"><Icon size={14} /></span>
      <article>
        <div className="lt-event-head"><strong>{detail}</strong><time dateTime={event.occurred_at}>{time}</time></div>
        <div className="lt-event-meta">
          <span className="lt-event-type">{EVENT_LABELS[eventType] || pretty(eventType)}</span>
          {event.actor_name && <span>by {event.actor_name}</span>}
        </div>
        {meeting ? (
          <div className="lt-meeting">
            <span><Video size={13} /> {meeting.provider}</span>
            <a className="ui-btn ui-btn--secondary ui-btn--sm" href={meeting.href} target="_blank" rel="noopener noreferrer" aria-label={`Join ${meeting.provider} meeting`}>Join meeting <ExternalLink size={13} /></a>
          </div>
        ) : event.description && <p>{event.description}</p>}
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


  const statusTone = (status) => ({ new: 'info', contacted: 'accent', qualified: 'ok', proposal: 'warn', converted: 'ok', lost: 'bad' }[String(status || '').toLowerCase()] || 'muted');
  const tabCount = (tab) => (tab === 'Overview' || tab === 'Emails' || tab === 'SMS' ? undefined : tab === 'Documents' ? events.filter((event) => event.event_type === 'document').length : events.filter((event) => eventMatchesTab(event, tab)).length);
  const mix = useMemo(() => {
    const counts = new Map();
    events.forEach((event) => { const key = event.event_type || 'activity'; counts.set(key, (counts.get(key) || 0) + 1); });
    return [...counts.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count);
  }, [events]);
  const maxMix = Math.max(1, ...mix.map((item) => item.count));
  const lastTouch = events[0]?.occurred_at;
  const streamGroups = useMemo(() => groupByDay(events), [events]);
  const leadLocation = lead?.location || customFields.location || customFields.city;
  const interest = lead?.interest || customFields.interest || customFields.product_interest || customFields.service_interest;

  return (
    <div className="ui-page lt-page">
      <nav className="lt-crumb" aria-label="Breadcrumb"><Link to={leadsPath}><ArrowLeft size={15} /> Back to Leads</Link><ChevronRight size={13} /><span>Lead details</span></nav>
      {loading ? (
        <section className="ui-card lt-state"><LoaderCircle className="lt-spin" size={22} /><span>Loading lead details and activities…</span></section>
      ) : error || !lead ? (
        <section className="ui-card lt-state is-error"><div><strong>Unable to display this lead</strong><span>{error || 'Lead not found.'}</span></div><button type="button" className="ui-btn ui-btn--secondary" onClick={loadLead}>Try again</button></section>
      ) : <>
        <section className="ui-card lt-hero">
          <div className="lt-identity">
            <Avatar name={lead.name} size="lg" accent />
            <div className="lt-id-text">
              <div className="lt-name-row"><h1>{lead.name}</h1><StatusChip tone={statusTone(lead.status)} label={pretty(lead.status) || 'Unknown status'} dot /></div>
              <ul className="lt-contact">
                <li><Mail size={14} />{lead.email ? <a href={`mailto:${lead.email}`}>{lead.email}</a> : 'No email address'}</li>
                <li><Phone size={14} />{lead.phone || 'Phone not provided'}</li>
                <li><MapPin size={14} />{leadLocation || 'Location not provided'}</li>
                <li><CalendarDays size={14} />Created {formatDate(lead.created_at, { dateStyle: 'medium' })}</li>
              </ul>
            </div>
          </div>
          <div className="lt-actions">
            <CallLeadButton lead={{ ...lead, lead_id: lead.lead_id || id }} className="ui-btn ui-btn--secondary lt-call" label="Call" />
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setNoteOpen(true)}><FileText size={14} /> Add note</button>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setCallOpen(true)}><Phone size={14} /> Log call</button>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setFollowUpOpen(true)}><CalendarClock size={14} /> Follow-up</button>
            <button type="button" className="ui-btn ui-btn--ghost" onClick={() => setEditOpen(true)}><Edit3 size={14} /> Edit lead</button>
          </div>
          <dl className="lt-specs" aria-label="Lead summary">
            <div><dt><Activity size={13} /> Source</dt><dd>{lead.source || '—'}</dd></div>
            <div><dt><UsersRound size={13} /> Lead type</dt><dd>{lead.lead_type_name || '—'}</dd></div>
            <div><dt><MessageSquare size={13} /> Interest</dt><dd>{interest || '—'}</dd></div>
            <div><dt><UserRound size={13} /> Assigned to</dt><dd>{lead.assigned_to_name || 'Unassigned'}</dd></div>
            <div><dt><Clock3 size={13} /> Last touch</dt><dd>{lastTouch ? formatDate(lastTouch) : '—'}</dd></div>
          </dl>
        </section>

        <div className="lt-columns">
          <section className="lt-main">
            <SegmentedTabs label="Lead detail sections" value={activeTab} onChange={setActiveTab} options={tabs.map((tab) => ({ value: tab, label: tab, count: tabCount(tab) }))} />

            {activeTab === 'Overview' ? <>
              <section className="ui-card lt-panel">
                <header className="lt-panel-head"><h2>Lead information</h2><span>Core details and assignment</span></header>
                <dl className="lt-info">{leadInformation.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
                {otherFields.length > 0 && <>
                  <h3 className="lt-sub">Additional information</h3>
                  <dl className="lt-info">{otherFields.map(([key, value]) => <div key={key}><dt>{pretty(key)}</dt><dd>{typeof value === 'object' ? JSON.stringify(value) : String(value ?? '—')}</dd></div>)}</dl>
                </>}
              </section>
              <section className="ui-card lt-panel">
                <header className="lt-panel-head"><h2>Engagement mix</h2><span>{events.length} total records</span></header>
                {mix.length ? (
                  <ul className="lt-mix">
                    {mix.map((item) => {
                      const Icon = EVENT_ICONS[item.type] || History;
                      const latest = activityGroups.find((group) => group.type === item.type)?.latest || events.find((event) => (event.event_type || 'activity') === item.type)?.occurred_at;
                      return (
                        <li key={item.type} className={`tone-${EVENT_TONES[item.type] || 'muted'}`}>
                          <span className="lt-mix-icon"><Icon size={14} /></span>
                          <div className="lt-mix-text"><b>{EVENT_LABELS[item.type] || pretty(item.type)}</b><small>Latest {formatDate(latest)}</small></div>
                          <span className="lt-mix-bar" aria-hidden="true"><i style={{ width: `${(item.count / maxMix) * 100}%` }} /></span>
                          <strong>{item.count}</strong>
                        </li>
                      );
                    })}
                  </ul>
                ) : <div className="lt-empty"><Activity size={17} /><span>No activities recorded for this lead yet.</span></div>}
              </section>
            </> : activeTab === 'Emails' ? <MailInboxPage leadId={id} leadEmail={lead.email || ''} leadName={lead.name || ''} embedded /> : activeTab === 'SMS' ? <LeadSmsPanel leadId={id} lead={lead} /> : (
              <section className="ui-card lt-panel" role="tabpanel">
                <header className="lt-panel-head"><h2>{activeTab}</h2><span>{visibleEvents.length} {visibleEvents.length === 1 ? 'record' : 'records'}</span></header>
                {visibleEvents.length ? <ol className="lt-list">{visibleEvents.map((event) => <TimelineEvent key={`${event.event_type}-${event.id}`} event={event} />)}</ol> : <div className="lt-empty"><Activity size={18} /><span>No {activeTab.toLowerCase()} have been recorded for this lead.</span></div>}
              </section>
            )}
          </section>

          <aside className="ui-card lt-journey" aria-label="Activity timeline">
            <header><div><h2>Lead journey</h2><p>Latest interactions and updates</p></div><span className="lt-count">{events.length}</span></header>
            {events.length ? streamGroups.map((group) => (
              <section key={group.label} className="lt-day">
                <h3>{group.label}</h3>
                <ol className="lt-list is-stream">{group.items.map((event) => <TimelineEvent key={`${event.event_type}-${event.id}`} event={event} compact />)}</ol>
              </section>
            )) : <div className="lt-empty"><Clock3 size={18} /><span>No activity recorded yet.</span></div>}
            {events.length === 1000 && <p className="lt-limit">Showing the latest 1,000 records.</p>}
          </aside>
        </div>

        <Modal
          open={editOpen}
          onClose={() => { if (!savingEdit) setEditOpen(false); }}
          title="Edit lead"
          subtitle="Update the lead’s contact and qualification details."
          closeOnBackdrop={!savingEdit}
          footer={<>
            <button type="button" className="ui-btn ui-btn--ghost" onClick={() => setEditOpen(false)} disabled={savingEdit}>Cancel</button>
            <button type="submit" form="lt-edit-form" className="ui-btn ui-btn--primary" disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save changes'}</button>
          </>}
        >
          <form id="lt-edit-form" className="lt-form" onSubmit={saveLeadEdits}>
            <label className="ui-field lt-span"><span>Full name</span><input className="ui-input" required minLength={1} value={editForm.name} onChange={(event) => setEditForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label className="ui-field"><span>Email</span><input className="ui-input" type="email" value={editForm.email} onChange={(event) => setEditForm((current) => ({ ...current, email: event.target.value }))} /></label>
            <label className="ui-field"><span>Phone</span><input className="ui-input" type="tel" value={editForm.phone} onChange={(event) => setEditForm((current) => ({ ...current, phone: event.target.value }))} /></label>
            <label className="ui-field"><span>Source</span><input className="ui-input" value={editForm.source} onChange={(event) => setEditForm((current) => ({ ...current, source: event.target.value }))} /></label>
            <label className="ui-field"><span>Status</span><input className="ui-input" value={editForm.status} onChange={(event) => setEditForm((current) => ({ ...current, status: event.target.value }))} /></label>
          </form>
        </Modal>
      </>}
      <QuickNoteModal isOpen={noteOpen} onClose={() => setNoteOpen(false)} leadId={id} onNoteAdded={loadLead} />
      <LogCallModal isOpen={callOpen} onClose={() => setCallOpen(false)} leadId={id} onCallLogged={loadLead} />
      <FollowUpModal isOpen={followUpOpen} onClose={() => setFollowUpOpen(false)} leadId={id} onFollowUpCreated={loadLead} />
    </div>
  );
}
