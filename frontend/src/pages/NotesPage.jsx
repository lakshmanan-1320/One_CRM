import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, CalendarDays, CircleCheck, CircleX, FileText, Filter, Link2, Pencil, Plus, RotateCcw, Search, StickyNote } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import { currentUserOnly, getCurrentUserId } from '../utils/currentUser';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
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
    <input className="ui-input notes-inline-search-input" type="search" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-label="Search contact or lead" autoComplete="off" value={open ? query : selectedLabel || query} onFocus={() => { setQuery(''); showMenu(); setOpen(true); }} onChange={(event) => { setQuery(event.target.value); setOpen(true); if (value) onChange(''); }} placeholder="Search by name, email, or phone" />
    {open && createPortal(<div ref={menuRef} style={menuStyle} className="notes-record-menu" id="notes-record-options" role="listbox">
      {filtered.map((person) => <button type="button" role="option" aria-selected={`${person.type}:${person.id}` === value} key={`${person.type}:${person.id}`} onClick={() => { onChange(`${person.type}:${person.id}`); setQuery(''); setOpen(false); }}><span>{person.name} · {person.type === 'lead' ? 'Lead' : 'Contact'}</span>{(person.email || person.phone) && <small>{[person.email, person.phone].filter(Boolean).join(' · ')}</small>}</button>)}
      {!filtered.length && <p>No matching contacts or leads.</p>}
    </div>, document.body)}
  </div>;
}

export default function NotesPage() {
  const { user } = useAuth();
  const currentUserId = getCurrentUserId(user);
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
  const authorOptions = currentUserOnly(users, user);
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
  const openCreate = () => { setEditingId(''); setForm(emptyForm(currentUserId)); setModalOpen(true); };
  const openEdit = (note) => {
    setEditingId(note.id || note.note_id);
    setForm({ participant: `${note.entity_type}:${note.entity_id}`, body: note.body || '', authorId: note.author_id || '', createdAt: localDateTime(note.created_at) });
    setModalOpen(true);
  };
  const closeModal = () => { if (!saving) { setModalOpen(false); setEditingId(''); } };

  const submit = async (event) => {
    event.preventDefault();
    if (!participant) { toast.error('Choose a contact or lead for this note.'); return; }
    setSaving(true);
    const payload = { body: form.body.trim(), entityType: participant.type, entityId: participant.id };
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


  const todayKey = dateKey(new Date());
  const scope = filters.status || (filters.date === todayKey ? 'today' : 'all');
  const typeTone = (name) => ({ hot: 'bad', warm: 'warn', cold: 'info' }[String(name || '').toLowerCase()] || 'muted');
  const relative = (value) => {
    if (!value) return '—';
    const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes} min ago`;
    if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
    if (minutes < 10080) return `${Math.round(minutes / 1440)} d ago`;
    return new Date(value).toLocaleDateString();
  };
  const authorLabel = editingId
    ? (notes.find((note) => (note.id || note.note_id) === editingId)?.author_name || user?.user_name || user?.name || 'Current user')
    : (authorOptions[0]?.name || authorOptions[0]?.user_name || user?.email || 'Current user');

  return <div className="ui-page nt-page">
    <PageHeader
      crumbs={['Activities', 'Notes']}
      title="Notes"
      subtitle="Capture and manage notes linked to your contacts and leads."
      icon={StickyNote}
      actions={<button className="ui-btn ui-btn--primary" type="button" onClick={openCreate}><Plus size={16} /> Add Note</button>}
    />

    <section className="nt-controls">
      <SegmentedTabs
        label="Note scope"
        value={scope}
        onChange={applyCardFilter}
        options={[
          { value: 'all', label: 'All Notes', icon: FileText, count: noteMetrics.total },
          { value: 'active', label: 'Active', icon: CircleCheck, count: noteMetrics.active },
          { value: 'inactive', label: 'Inactive', icon: CircleX, count: noteMetrics.inactive },
          { value: 'today', label: 'Created Today', icon: CalendarDays, count: noteMetrics.today },
        ]}
      />
      <div className="ui-card nt-filters" aria-label="Filter notes" role="search">
        <label className="ui-search nt-search"><Search size={15} /><input name="search" value={filterDraft.search} onChange={updateFilterDraft} onKeyDown={(event) => { if (event.key === 'Enter') setFilters({ ...filterDraft }); }} placeholder="Search notes, linked records, or authors" aria-label="Search notes" /></label>
        <label className="nt-date"><CalendarDays size={14} /><span>Date</span><input className="ui-input" type="date" name="date" value={filterDraft.date} onChange={updateFilterDraft} aria-label="Filter by date" /></label>
        <select className="ui-select" name="linkedTo" value={filterDraft.linkedTo} onChange={updateFilterDraft} aria-label="Filter by linked lead type"><option value="">All linked types</option>{linkedTypes.map((item) => <option key={item}>{item}</option>)}</select>
        <select className="ui-select" name="status" value={filterDraft.status} onChange={updateFilterDraft} aria-label="Filter by status"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => setFilters({ ...filterDraft })}><Filter size={15} /> Filter</button>
        <button type="button" className="ui-btn ui-btn--ghost" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
      </div>
    </section>

    {loading ? <div className="ui-card nt-empty">Loading notes…</div> : !pageNotes.length ? (
      <div className="ui-card nt-empty">
        <StickyNote size={28} />
        <strong>{notes.length ? 'No notes match these filters.' : 'No notes yet.'}</strong>
        <span>{notes.length ? 'Try another scope or reset the filters.' : 'Add a note to get started.'}</span>
        {!notes.length && <button className="ui-btn ui-btn--primary ui-btn--sm" type="button" onClick={openCreate}><Plus size={14} /> Add Note</button>}
      </div>
    ) : (
      <section className="nt-wall" aria-label="Notes">
        {pageNotes.map((note) => {
          const isLead = (note.entity_type || '').toLowerCase() === 'lead';
          return (
            <article key={note.id || note.note_id} className={`nt-note ${isLead ? 'is-lead' : 'is-contact'} ${note.is_active ? '' : 'is-inactive'}`}>
              <header>
                <span className={`nt-kind ${isLead ? 'is-lead' : ''}`}><Link2 size={12} /> {note.linked_record_type || (isLead ? 'Lead' : 'Contact')}</span>
                {note.linked_to_name && <StatusChip tone={typeTone(note.linked_to_name)} label={note.linked_to_name} dot />}
                {!note.is_active && <span className="nt-off">Inactive</span>}
              </header>
              <p className="nt-body">{note.body}</p>
              <div className="nt-record">
                <Avatar name={note.linked_record_name || '?'} />
                <div><b>{note.linked_record_name || '—'}</b><small>by {note.author_name || '—'}</small></div>
              </div>
              <footer>
                <time dateTime={note.created_at} title={dateTimeLabel(note.created_at)}><CalendarClock size={13} /> {relative(note.created_at)}</time>
                <span className="nt-actions">
                  <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" title="Edit note" aria-label="Edit note" onClick={() => openEdit(note)}><Pencil size={15} /></button>
                  <button type="button" className={`nt-switch ${note.is_active ? 'is-on' : ''}`} role="switch" aria-checked={Boolean(note.is_active)} title={note.is_active ? 'Mark inactive' : 'Mark active'} aria-label={note.is_active ? 'Mark inactive' : 'Mark active'} onClick={() => toggleActive(note)}><i /></button>
                </span>
              </footer>
            </article>
          );
        })}
      </section>
    )}

    {!loading && filteredNotes.length > 0 && <nav className="nt-pages" aria-label="Note pages">
      <span>Page {activePage} of {pageCount} · {filteredNotes.length} note{filteredNotes.length === 1 ? '' : 's'}</span>
      <div>
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={activePage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
        {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} className={`ui-btn ui-btn--sm ${activePage === number ? 'ui-btn--secondary' : 'ui-btn--ghost'}`} aria-current={activePage === number ? 'page' : undefined} type="button" onClick={() => setPage(number)}>{number}</button>)}
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm" disabled={activePage >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button>
      </div>
    </nav>}

    <Modal
      open={modalOpen}
      onClose={closeModal}
      title={editingId ? 'Edit Note' : 'Add Note'}
      subtitle="Note details"
      closeOnBackdrop={!saving}
      footer={<>
        <button type="button" className="ui-btn ui-btn--ghost" onClick={closeModal} disabled={saving}>Cancel</button>
        <button type="submit" form="nt-form" className="ui-btn ui-btn--primary" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Save Note'}</button>
      </>}
    >
      <form id="nt-form" className="nt-form" onSubmit={submit}>
        <label className="ui-field nt-span"><span>Note</span><textarea className="ui-input nt-textarea" value={form.body} onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))} rows="5" maxLength={10000} required placeholder="Write the note details" /><small>{form.body.length.toLocaleString()} / 10,000</small></label>
        <div className="ui-field nt-span"><span>Contact / Lead</span><ContactLeadSearch people={people} value={form.participant} onChange={(participantValue) => setForm((current) => ({ ...current, participant: participantValue }))} /></div>
        <label className="ui-field nt-span"><span>Linked To</span><div className="nt-readonly"><Link2 size={15} /><input className="ui-input" readOnly value={participant?.lead_type_name || ''} placeholder="Select a lead or contact to load its linked type" /></div></label>
        <label className="ui-field"><span>Author</span><input className="ui-input" value={authorLabel} readOnly /></label>
        <label className="ui-field"><span>Created On</span><div className="nt-readonly"><CalendarClock size={15} /><input className="ui-input" type="datetime-local" value={form.createdAt} readOnly /></div></label>
      </form>
    </Modal>
  </div>;
}
