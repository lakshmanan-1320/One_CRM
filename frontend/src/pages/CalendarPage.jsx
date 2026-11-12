import React, { useEffect, useMemo, useState } from 'react';
import { Bell, ChevronLeft, ChevronRight, ExternalLink, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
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

  return <section className="card workspace-calendar-page">
    <header className="workspace-calendar-title"><div><span className="eyebrow">ACTIVITIES</span><h1>Calendar</h1><p>See scheduled meetings and keep reminder notes by date.</p></div><button className="ghost" type="button" onClick={loadMeetings}>Refresh meetings</button></header>
    <section className="workspace-calendar-card" aria-label="Calendar">
      <header className="workspace-calendar-header"><div><h2>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2><span>Meetings and your reminder notes</span></div><div className="workspace-calendar-navigation"><button type="button" aria-label="Previous month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() - 1, 1))}><ChevronLeft size={17}/></button><button type="button" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</button><button type="button" aria-label="Next month" onClick={() => setMonth((value) => new Date(value.getFullYear(), value.getMonth() + 1, 1))}><ChevronRight size={17}/></button></div></header>
      <div className="workspace-calendar-grid" role="grid" aria-label={month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div className="workspace-calendar-weekday" role="columnheader" key={day}>{day}</div>)}
        {days.map((day) => {
          const key = dateKey(day);
          const dayMeetings = meetingsByDay.get(key) || [];
          const dayNotes = notesByDay.get(key) || [];
          const inMonth = day.getMonth() === month.getMonth();
          return <div key={key} role="gridcell" tabIndex={0} title="Click to add or view reminder notes" className={`workspace-calendar-day ${inMonth ? '' : 'outside-month'} ${key === todayKey ? 'today' : ''} ${dayNotes.length ? 'has-notes' : ''}`} onClick={() => { setNoteDate(key); setDraft(''); }} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); setNoteDate(key); setDraft(''); } }}>
            <span className="workspace-calendar-day-number">{day.getDate()}</span>
            <div className="workspace-calendar-items">
              {dayMeetings.slice(0, 3).map((meeting) => <article className="workspace-calendar-meeting" key={meeting.id} onClick={(event) => event.stopPropagation()}>
                <time>{new Date(meeting.start_time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time><span title={meeting.topic || meeting.lead_name}>{meeting.topic || meeting.lead_name || 'Meeting'}</span>
                {meeting.join_url && <a href={meeting.join_url} target="_blank" rel="noreferrer" aria-label="Join meeting"><ExternalLink size={12}/></a>}
              </article>)}
              {dayMeetings.length > 3 && <small className="workspace-calendar-more">+{dayMeetings.length - 3} more meetings</small>}
              {dayNotes.slice(0, 2).map((note) => <small className="workspace-calendar-note" title={note.note_text} key={note.note_id}><Bell size={11}/>{note.note_text}</small>)}
              {dayNotes.length > 2 && <small className="workspace-calendar-more">+{dayNotes.length - 2} more notes</small>}
            </div>
          </div>;
        })}
      </div>
      {loading && <p className="workspace-calendar-status">Loading meetings…</p>}
      {!loading && meetings.length === 0 && <p className="workspace-calendar-status">No scheduled meetings. Click a date to add a reminder note.</p>}
    </section>
    {noteDate && <div className="workspace-calendar-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setNoteDate(''); }}>
      <section className="workspace-calendar-modal" role="dialog" aria-modal="true" aria-labelledby="workspace-calendar-note-title">
        <header><div><span className="eyebrow">REMINDER NOTE</span><h2 id="workspace-calendar-note-title">{new Date(`${noteDate}T12:00:00`).toLocaleDateString(undefined, { dateStyle: 'full' })}</h2><p>Notes are saved for your workspace user and stay on this date.</p></div><button type="button" aria-label="Close" onClick={() => setNoteDate('')}><X size={18}/></button></header>
        {(notesByDay.get(noteDate) || []).length > 0 && <div className="workspace-calendar-note-list">{(notesByDay.get(noteDate) || []).map((note) => <article key={note.note_id}><span>{note.note_text}</span><button type="button" aria-label="Delete note" onClick={() => deleteNote(note.note_id)}><Trash2 size={15}/></button></article>)}</div>}
        <form onSubmit={saveNote}><label htmlFor="workspace-calendar-note">Add a note</label><textarea id="workspace-calendar-note" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={280} rows={3} placeholder="e.g. Call the client about the proposal"/><footer><span>{draft.length}/280</span><div><button type="button" onClick={() => setNoteDate('')}>Close</button><button type="submit" disabled={saving || !draft.trim()}>{saving ? 'Saving…' : 'Save note'}</button></div></footer></form>
      </section>
    </div>}
  </section>;
}
