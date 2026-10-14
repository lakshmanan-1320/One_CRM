import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, CalendarDays, CircleCheck, CircleX, FileText, Filter, Link2, Pencil, Plus, RotateCcw, Search, ToggleLeft, ToggleRight, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import './NotesPage.css';

const unwrap = (response) => response.data?.data ?? response.data;
const localDateTime = (value) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const dateTimeLabel = (value) => value ? new Date(value).toLocaleString() : '—';
const emptyForm = (authorId = '') => ({ participant: '', body: '', authorId, createdAt: localDateTime() });
const isAdminName = (name) => String(name || '').trim().toLowerCase() === 'admin';
const dateKey = (value) => value ? new Date(value).toLocaleDateString('en-CA') : '';

function ContactLeadSearch({ people, value, onChange }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState({});
  const rootRef = useRef(null);
  const menuRef = useRef(null);
  const selected = people.find((person) => `${person.type}:${person.id}` === value);
  const filtered = people.filter((person) => `${person.name} ${person.email || ''} ${person.phone || ''}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 50);
  const selectedLabel = selected ? `${selected.name} · ${selected.type === 'lead' ? 'Lead' : 'Contact'}` : '';

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => { if (!rootRef.current?.contains(event.target) && !menuRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [open]);

  const showMenu = () => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom;
    const above = rect.top;
    const placeAbove = below < 260 && above > below;
    setMenuStyle({ position: 'fixed', zIndex: 1201, left: rect.left, width: rect.width, ...(placeAbove ? { bottom: window.innerHeight - rect.top + 5, maxHeight: Math.max(100, above - 12) } : { top: rect.bottom + 5, maxHeight: Math.max(100, below - 12) }) });
  };
  useEffect(() => {
    if (!open) return undefined;
    const reposition = () => showMenu();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => { window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true); };
  }, [open]);

  return <div className="notes-record-picker" ref={rootRef}>
    <input className="notes-inline-search-input" type="search" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-label="Search contact or lead" autoComplete="off" value={open ? query : selectedLabel || query} onFocus={() => { setQuery(''); showMenu(); setOpen(true); }} onChange={(event) => { setQuery(event.target.value); setOpen(true); if (value) onChange(''); }} placeholder="Search by name, email, or phone" />
    {open && createPortal(<div ref={menuRef} style={menuStyle} className="notes-record-menu" id="notes-record-options" role="listbox">
      {filtered.map((person) => <button type="button" role="option" aria-selected={`${person.type}:${person.id}` === value} key={`${person.type}:${person.id}`} onClick={() => { onChange(`${person.type}:${person.id}`); setQuery(''); setOpen(false); }}><span>{person.name} · {person.type === 'lead' ? 'Lead' : 'Contact'}</span>{(person.email || person.phone) && <small>{[person.email, person.phone].filter(Boolean).join(' · ')}</small>}</button>)}
      {!filtered.length && <p>No matching contacts or leads.</p>}
    </div>, document.body)}
  </div>;
}

export default function NotesPage() {
  const { user } = useAuth();
  const [notes, setNotes] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [leads, setLeads] = useState([]);
  const [leadTypes, setLeadTypes] = useState([]);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(() => emptyForm(user?.user_id || user?.id || ''));
  const [filterDraft, setFilterDraft] = useState({ search: '', status: '', linkedTo: '', date: '' });
  const [filters, setFilters] = useState({ search: '', status: '', linkedTo: '', date: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState('');
  const [page, setPage] = useState(1);

  const load = async () => {
    try {
      const [notesResponse, optionsResponse] = await Promise.all([axiosClient.get('/crm/notes'), axiosClient.get('/crm/notes/options')]);
      setNotes(unwrap(notesResponse) || []);
      const options = unwrap(optionsResponse) || {};
      setContacts(options.contacts || []);
      setLeads(options.leads || []);
      setLeadTypes(options.leadTypes || []);
      setUsers((options.users || []).filter((item) => !isAdminName(item.name)));
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to load notes.');
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const people = useMemo(() => [
    ...contacts.map((item) => ({ ...item, type: 'contact', lead_type_name: leadTypes.find((type) => type.id === item.lead_type_id)?.name || '' })),
    ...leads.map((item) => ({ ...item, type: 'lead', lead_type_name: leadTypes.find((type) => type.id === item.lead_type_id)?.name || '' })),
  ], [contacts, leads, leadTypes]);
  const participant = people.find((item) => `${item.type}:${item.id}` === form.participant);
  const filteredNotes = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return notes.filter((note) => {
      const searchMatches = !query || [note.body, note.linked_record_name, note.linked_to_name, note.author_name]
        .some((value) => String(value || '').toLowerCase().includes(query));
      const linkedMatches = !filters.linkedTo || String(note.linked_to_name || '') === filters.linkedTo;
      const dateMatches = !filters.date || dateKey(note.created_at) === filters.date;
      return searchMatches && linkedMatches && dateMatches && (!filters.status || (filters.status === 'active') === Boolean(note.is_active));
    });
  }, [notes, filters]);
  const noteMetrics = useMemo(() => ({
    total: notes.length,
    active: notes.filter((note) => note.is_active).length,
    inactive: notes.filter((note) => !note.is_active).length,
    today: notes.filter((note) => dateKey(note.created_at) === dateKey(new Date())).length,
  }), [notes]);
  const pageCount = Math.max(1, Math.ceil(filteredNotes.length / 10));
  const activePage = Math.min(page, pageCount);
  const pageNotes = filteredNotes.slice((activePage - 1) * 10, activePage * 10);
  const linkedTypes = [...new Set(notes.map((note) => note.linked_to_name).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  useEffect(() => { setPage(1); }, [filters]);
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);
  useEffect(() => {
    if (users.length && !users.some((item) => item.id === form.authorId)) {
      setForm((current) => ({ ...current, authorId: users.find((item) => item.id === (user?.user_id || user?.id))?.id || users[0].id }));
    }
  }, [users, user]);

  const openCreate = () => { setEditingId(''); setForm(emptyForm(users.find((item) => item.id === (user?.user_id || user?.id))?.id || users[0]?.id || '')); setModalOpen(true); };
  const openEdit = (note) => {
    setEditingId(note.id || note.note_id);
    const authorId = users.some((item) => item.id === note.author_id) ? note.author_id : users[0]?.id || '';
    setForm({ participant: `${note.entity_type}:${note.entity_id}`, body: note.body || '', authorId, createdAt: localDateTime(note.created_at) });
    setModalOpen(true);
  };
  const closeModal = () => { if (!saving) { setModalOpen(false); setEditingId(''); } };

  const submit = async (event) => {
    event.preventDefault();
    if (!participant) { toast.error('Choose a contact or lead for this note.'); return; }
    setSaving(true);
    const payload = { body: form.body.trim(), authorId: form.authorId, entityType: participant.type, entityId: participant.id };
    try {
      if (editingId) await axiosClient.patch(`/crm/notes/${editingId}`, payload);
      else await axiosClient.post('/crm/notes', payload);
      toast.success(editingId ? 'Note updated.' : 'Note added.');
      setModalOpen(false); setEditingId('');
      await load();
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to save note.'); }
    finally { setSaving(false); }
  };

  const toggleActive = async (note) => {
    const isActive = !note.is_active;
    try {
      await axiosClient.patch(`/crm/notes/${note.id || note.note_id}/status`, { isActive });
      setNotes((current) => current.map((item) => (item.id || item.note_id) === (note.id || note.note_id) ? { ...item, is_active: isActive } : item));
      toast.success(`Note marked ${isActive ? 'active' : 'inactive'}.`);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to update note status.'); }
  };

  const updateFilterDraft = (event) => setFilterDraft((current) => ({ ...current, [event.target.name]: event.target.value }));
  const resetFilters = () => { const reset = { search: '', status: '', linkedTo: '', date: '' }; setFilterDraft(reset); setFilters(reset); };
  const applyCardFilter = (kind) => {
    const next = { ...filters, status: '', date: '' };
    if (kind === 'active' || kind === 'inactive') next.status = kind;
    if (kind === 'today') next.date = dateKey(new Date());
    setFilterDraft(next);
    setFilters(next);
  };

  return <main className="notes-page">
    <section className="page-head"><div><span className="eyebrow">ACTIVITIES</span><h1>Notes</h1><p>Capture and manage notes linked to your contacts and leads.</p></div><button className="primary notes-add-button" type="button" onClick={openCreate}><Plus size={17} /> Add Note</button></section>
    <section className="notes-metrics" aria-label="Notes summary">
      <button type="button" className={`notes-metric-card${!filters.status && !filters.date ? ' selected' : ''}`} onClick={() => applyCardFilter('all')}><span className="notes-metric-icon blue"><FileText size={19} /></span><div><strong>{noteMetrics.total}</strong><span>All Notes</span></div></button>
      <button type="button" className={`notes-metric-card${filters.status === 'active' ? ' selected' : ''}`} onClick={() => applyCardFilter('active')}><span className="notes-metric-icon green"><CircleCheck size={19} /></span><div><strong>{noteMetrics.active}</strong><span>Active</span></div></button>
      <button type="button" className={`notes-metric-card${filters.status === 'inactive' ? ' selected' : ''}`} onClick={() => applyCardFilter('inactive')}><span className="notes-metric-icon amber"><CircleX size={19} /></span><div><strong>{noteMetrics.inactive}</strong><span>Inactive</span></div></button>
      <button type="button" className={`notes-metric-card${filters.date === dateKey(new Date()) ? ' selected' : ''}`} onClick={() => applyCardFilter('today')}><span className="notes-metric-icon violet"><CalendarDays size={19} /></span><div><strong>{noteMetrics.today}</strong><span>Created Today</span></div></button>
    </section>
    <section className="notes-filters" aria-label="Filter notes">
      <label className="notes-search"><Search size={17} /><input name="search" value={filterDraft.search} onChange={updateFilterDraft} placeholder="Search notes, linked records, or authors" aria-label="Search notes" /></label>
      <label className="notes-date-filter"><span>Date</span><input type="date" name="date" value={filterDraft.date} onChange={updateFilterDraft} aria-label="Filter by date" /></label>
      <select name="linkedTo" value={filterDraft.linkedTo} onChange={updateFilterDraft} aria-label="Filter by linked lead type"><option value="">All linked types</option>{linkedTypes.map((item) => <option key={item}>{item}</option>)}</select>
      <select name="status" value={filterDraft.status} onChange={updateFilterDraft} aria-label="Filter by status"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
      <button type="button" className="notes-filter-apply" onClick={() => setFilters({ ...filterDraft })}><Filter size={15} /> Filter</button>
      <button type="button" className="notes-filter-reset" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
    </section>
    <div className="card table-card notes-table-card"><table>
      <thead><tr><th>Note</th><th>Contact / Lead</th><th>Linked To</th><th>Author</th><th>Created On</th><th>Action</th></tr></thead>
      <tbody>{loading ? <tr><td colSpan="6" className="empty">Loading notes…</td></tr> : !pageNotes.length ? <tr><td colSpan="6" className="empty">{notes.length ? 'No notes match these filters.' : 'No notes yet. Add a note to get started.'}</td></tr> : pageNotes.map((note) => <tr key={note.id || note.note_id}>
        <td className="notes-body-cell" title={note.body}>{note.body}</td><td><b>{note.linked_record_name || '—'}</b><small>{note.linked_record_type || note.entity_type}</small></td><td>{note.linked_to_name || '—'}</td><td>{note.author_name || '—'}</td><td>{dateTimeLabel(note.created_at)}</td>
        <td><div className="notes-actions"><button type="button" title="Edit note" aria-label="Edit note" onClick={() => openEdit(note)}><Pencil size={16} /></button><button type="button" className={note.is_active ? 'notes-status-active' : 'notes-status-inactive'} title={note.is_active ? 'Mark inactive' : 'Mark active'} aria-label={note.is_active ? 'Mark inactive' : 'Mark active'} onClick={() => toggleActive(note)}>{note.is_active ? <ToggleRight size={19} /> : <ToggleLeft size={19} />}</button></div></td>
      </tr>)}</tbody>
    </table>
    {!loading && <div className="notes-pagination"><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>{Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} className={activePage === number ? 'active' : ''} aria-current={activePage === number ? 'page' : undefined} type="button" onClick={() => setPage(number)}>{number}</button>)}<button type="button" disabled={activePage >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button></div>}
    </div>

    {modalOpen && <div className="notes-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
      <section className="notes-modal" role="dialog" aria-modal="true" aria-labelledby="note-modal-title">
        <header><div><span className="eyebrow">NOTE DETAILS</span><h2 id="note-modal-title">{editingId ? 'Edit Note' : 'Add Note'}</h2></div><button type="button" aria-label="Close" onClick={closeModal}><X size={19} /></button></header>
        <form onSubmit={submit}>
          <label>Note<textarea value={form.body} onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))} rows="4" maxLength={10000} required placeholder="Write the note details" /></label>
          <label>Contact / Lead<ContactLeadSearch people={people} value={form.participant} onChange={(participantValue) => setForm((current) => ({ ...current, participant: participantValue }))} /></label>
          <label>Linked To<div className="notes-readonly-field"><Link2 size={16} /><input readOnly value={participant?.lead_type_name || ''} placeholder="Select a lead or contact to load its linked type" /></div></label>
          <div className="notes-form-row">
            <label>Author<select value={form.authorId} onChange={(event) => setForm((current) => ({ ...current, authorId: event.target.value }))} required><option value="">Select an author</option>{users.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Created On<div className="notes-readonly-field"><CalendarClock size={16} /><input type="datetime-local" value={form.createdAt} readOnly /></div></label>
          </div>
          <footer><button type="button" onClick={closeModal} disabled={saving}>Cancel</button><button type="submit" className="primary" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Save Note'}</button></footer>
        </form>
      </section>
    </div>}
  </main>;
}
