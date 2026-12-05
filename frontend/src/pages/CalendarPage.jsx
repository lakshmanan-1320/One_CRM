import React, { useEffect, useMemo, useState } from 'react';
import { Bell, CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Plus, RefreshCw, Trash2, Video } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { PageHeader } from '../components/ui/PageHeader';
import { Modal } from '../components/ui/Modal';
import './CalendarPage.css';

const MEETING_PROVIDERS = new Set(['zoom', 'google_meet', 'zoho_meeting', 'microsoft_teams']);
const unwrap = (response) => response.data?.data ?? response.data;
const dateKey = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const todayKey = dateKey(new Date());

export default function CalendarPage() {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [meetings, setMeetings] = useState([]);
  const [notes, setNotes] = useState([]);
  const [noteDate, setNoteDate] = useState('');
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const days = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const start = new Date(first);
    start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const day = new Date(start);
      day.setDate(start.getDate() + index);
      return day;
    });
  }, [month]);
  const meetingsByDay = useMemo(() => {
    const groups = new Map();
    meetings.forEach((meeting) => {
      if (!meeting.start_time) return;
      const key = dateKey(meeting.start_time);
      groups.set(key, [...(groups.get(key) || []), meeting]);
    });
    groups.forEach((items) => items.sort((a, b) => new Date(a.start_time) - new Date(b.start_time)));
    return groups;
  }, [meetings]);
  const notesByDay = useMemo(() => {
    const groups = new Map();
    notes.forEach((note) => groups.set(note.note_date, [...(groups.get(note.note_date) || []), note]));
    return groups;
  }, [notes]);

  const loadMeetings = async () => {
    setLoading(true);
    try {
      const response = await axiosClient.get('/tenant/integrations');
      const providers = (unwrap(response) || []).filter((provider) => MEETING_PROVIDERS.has(provider.key) && provider.connected);
      const results = await Promise.allSettled(providers.map(async (provider) => {
        const path = provider.key === 'zoom' ? '/tenant/integrations/zoom/meetings' : `/tenant/integrations/${provider.key}/meetings`;
        const meetingsResponse = await axiosClient.get(path);
        return (unwrap(meetingsResponse) || []).map((meeting) => ({ ...meeting, provider_name: provider.name }));
      }));
      setMeetings(results.flatMap((result) => result.status === 'fulfilled' ? result.value : []));
      if (results.some((result) => result.status === 'rejected')) toast.warning('Some meeting provider calendars could not be loaded.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Could not load calendar meetings.');
    } finally { setLoading(false); }
  };

  useEffect(() => { loadMeetings(); }, []);
  useEffect(() => {
    if (!days.length) return;
    axiosClient.get('/tenant/integrations/meetings/calendar-notes', { params: { start: dateKey(days[0]), end: dateKey(days[days.length - 1]) } })
      .then((response) => setNotes(unwrap(response) || []))
      .catch((error) => toast.error(error.response?.data?.error?.message || 'Could not load calendar notes.'));
  }, [days]);

  const saveNote = async (event) => {
    event.preventDefault();
    const note = draft.trim();
    if (!note || !noteDate) return;
    setSaving(true);
    try {
      const response = await axiosClient.post('/tenant/integrations/meetings/calendar-notes', { date: noteDate, note });
      setNotes((current) => [...current, unwrap(response)]);
      setDraft('');
      toast.success('Reminder note saved.');
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not save reminder note.'); }
    finally { setSaving(false); }
  };

  const deleteNote = async (id) => {
    try {
      await axiosClient.delete(`/tenant/integrations/meetings/calendar-notes/${id}`);
      setNotes((current) => current.filter((note) => note.note_id !== id));
      toast.success('Reminder note deleted.');
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Could not delete reminder note.'); }
  };

  const monthLabel = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const upcoming = meetings
    .filter((meeting) => meeting.start_time && new Date(meeting.start_time).getTime() >= Date.now() - 30 * 60 * 1000)
    .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))
    .slice(0, 6);
  const monthMeetings = meetings.filter((meeting) => meeting.start_time && new Date(meeting.start_time).getMonth() === month.getMonth() && new Date(meeting.start_time).getFullYear() === month.getFullYear()).length;
  const openDay = (key) => { setNoteDate(key); setDraft(''); };

  return <div className="ui-page cal-page">
    <PageHeader
      crumbs={['Activities', 'Calendar']}
      title="Calendar"
      subtitle="See scheduled meetings and keep reminder notes by date."
      icon={CalendarDays}
      actions={<button className="ui-btn ui-btn--secondary" type="button" onClick={loadMeetings} disabled={loading}><RefreshCw size={15} className={loading ? 'cal-spin' : ''} /> Refresh meetings</button>}
    />

    <div className="cal-layout">
      <section className="ui-card ui-card--flush cal-board" aria-label="Calendar">
        <header className="cal-board-head">
          <div><h2>{monthLabel}</h2><span>{monthMeetings} meeting{monthMeetings === 1 ? '' : 's'} · {notes.length} reminder note{notes.length === 1 ? '' : 's'}</span></div>
          <div className="cal-nav"><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" aria-label="Previous month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))}><ChevronLeft size={17}/></button><button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</button><button type="button" className="ui-btn ui-btn--secondary ui-btn--icon ui-btn--sm" aria-label="Next month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))}><ChevronRight size={17}/></button></div>
        </header>
        <div className="cal-grid" role="grid" aria-label={monthLabel}>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div className="cal-weekday" role="columnheader" key={day}>{day}</div>)}
          {days.map((day) => {
            const key = dateKey(day);
            const dayMeetings = meetingsByDay.get(key) || [];
            const dayNotes = notesByDay.get(key) || [];
            const inMonth = day.getMonth() === month.getMonth();
            return <div key={key} role="gridcell" tabIndex={0} title="Click to add or view reminder notes" aria-label={`${day.toLocaleDateString(undefined, { dateStyle: 'full' })}: ${dayMeetings.length} meetings, ${dayNotes.length} notes`} className={`cal-day ${inMonth ? '' : 'is-outside'} ${key === todayKey ? 'is-today' : ''}`} onClick={() => openDay(key)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openDay(key); } }}>
              <span className="cal-day-number">{day.getDate()}</span>
              <div className="cal-items">
                {dayMeetings.slice(0, 3).map((meeting) => <article className="cal-meeting" key={meeting.id} onClick={(event) => event.stopPropagation()}>
                  <time>{new Date(meeting.start_time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time><span title={meeting.topic || meeting.lead_name}>{meeting.topic || meeting.lead_name || 'Meeting'}</span>
                  {meeting.join_url && <a href={meeting.join_url} target="_blank" rel="noreferrer" aria-label="Join meeting"><ExternalLink size={12}/></a>}
                </article>)}
                {dayMeetings.length > 3 && <small className="cal-more">+{dayMeetings.length - 3} more meetings</small>}
                {dayNotes.slice(0, 2).map((note) => <small className="cal-note" title={note.note_text} key={note.note_id}><Bell size={11}/>{note.note_text}</small>)}
                {dayNotes.length > 2 && <small className="cal-more">+{dayNotes.length - 2} more notes</small>}
              </div>
            </div>;
          })}
        </div>
        {loading && <p className="cal-status">Loading meetings…</p>}
        {!loading && meetings.length === 0 && <p className="cal-status">No scheduled meetings. Click a date to add a reminder note.</p>}
      </section>

      <aside className="ui-card cal-agenda" aria-labelledby="cal-agenda-title">
        <h2 id="cal-agenda-title">Up next</h2>
        {upcoming.length === 0 ? <p className="cal-agenda-empty">{loading ? 'Loading…' : 'Nothing scheduled.'}</p> : <ol className="cal-upcoming">
          {upcoming.map((meeting) => {
            const start = new Date(meeting.start_time);
            return <li key={meeting.id}>
              <span className={`cal-date-tile ${dateKey(start) === todayKey ? 'is-today' : ''}`}><b>{start.getDate()}</b><small>{start.toLocaleDateString(undefined, { month: 'short' })}</small></span>
              <span className="cal-upcoming-text"><b>{meeting.topic || meeting.lead_name || 'Meeting'}</b><small>{start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}{meeting.provider_name ? ` · ${meeting.provider_name}` : ''}</small></span>
              {meeting.join_url && <a className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" href={meeting.join_url} target="_blank" rel="noreferrer" aria-label={`Join ${meeting.topic || 'meeting'}`}><Video size={15}/></a>}
            </li>;
          })}
        </ol>}
        <div className="cal-legend" aria-label="Legend"><span><i className="is-meeting"/>Meeting</span><span><i className="is-note"/>Reminder note</span><span><i className="is-today"/>Today</span></div>
        <button type="button" className="ui-btn ui-btn--primary cal-add" onClick={() => openDay(todayKey)}><Plus size={15}/> Note for today</button>
      </aside>
    </div>

    <Modal
      open={Boolean(noteDate)}
      onClose={() => setNoteDate('')}
      title={noteDate ? new Date(`${noteDate}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'full' }) : ''}
      subtitle="Notes are saved for your workspace user and stay on this date."
      footer={<><span className="cal-count">{draft.length}/280</span><button type="button" className="ui-btn ui-btn--ghost" onClick={() => setNoteDate('')}>Close</button><button type="submit" form="cal-note-form" className="ui-btn ui-btn--primary" disabled={saving || !draft.trim()}>{saving ? 'Saving…' : 'Save note'}</button></>}
    >
      {noteDate && <>
        {(meetingsByDay.get(noteDate) || []).length > 0 && <div className="cal-day-meetings">{(meetingsByDay.get(noteDate) || []).map((meeting) => <div key={meeting.id}><time>{new Date(meeting.start_time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time><span>{meeting.topic || meeting.lead_name || 'Meeting'}</span>{meeting.join_url && <a href={meeting.join_url} target="_blank" rel="noreferrer">Join <ExternalLink size={12}/></a>}</div>)}</div>}
        {(notesByDay.get(noteDate) || []).length > 0 && <div className="cal-note-list">{(notesByDay.get(noteDate) || []).map((note) => <article key={note.note_id}><Bell size={14}/><span>{note.note_text}</span><button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" aria-label="Delete note" onClick={() => deleteNote(note.note_id)}><Trash2 size={15}/></button></article>)}</div>}
        <form id="cal-note-form" onSubmit={saveNote}><label className="ui-field" htmlFor="workspace-calendar-note"><span className="ui-label">Add a note</span><textarea className="ui-input" id="workspace-calendar-note" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={280} rows={3} placeholder="e.g. Call the client about the proposal"/></label></form>
      </>}
    </Modal>
  </div>;
}
