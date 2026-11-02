import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Filter, Phone, Pencil, Plus, RotateCcw, Search, ToggleLeft, ToggleRight, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import RecordingPlayer from '../features/calling/components/RecordingPlayer';
import { useAuth } from '../hooks/useAuth';
import './CallsPage.css';

const OUTCOMES = ['Interested', 'No Answer', 'Call Back', 'Not Interested'];
const MINUTES = [5, 10, 15, 20];
const unwrap = (response) => response.data?.data ?? response.data;
const localInputValue = (value) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const dateTimeLabel = (value) => value ? new Date(value).toLocaleString() : '—';
const emptyForm = (loggedByUserId = '') => ({ participant: '', phoneNumber: '', linkedTo: '', loggedByUserId, startedAt: localInputValue(), outcome: 'Interested', durationMinutes: '' });

function SearchableRecordSelect({ value, options, onChange, placeholder, disabled, allowEmpty = false, emptyLabel = 'No linked record', inlineSearch = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef(null);
  const selected = options.find((option) => option.value === value);
  const filtered = options.filter((option) => `${option.label} ${option.searchText || ''}`.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [open]);

  const choose = (nextValue) => {
    onChange(nextValue);
    setQuery('');
    setOpen(false);
  };

  return <div className={`calls-searchable-select${disabled ? ' disabled' : ''}`} ref={rootRef}>
    {inlineSearch
      ? <input className="calls-inline-search-input" type="search" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-label="Search contact or lead" value={open ? query : selected?.label || ''} placeholder={placeholder} disabled={disabled} autoComplete="off" onFocus={() => { setQuery(''); setOpen(true); }} onChange={(event) => { setQuery(event.target.value); setOpen(true); if (value) onChange(''); }} />
      : <button type="button" className="calls-select-trigger" aria-haspopup="listbox" aria-expanded={open} disabled={disabled} onClick={() => setOpen((current) => !current)}>
        <span className={selected ? '' : 'placeholder'}>{selected?.label || placeholder}</span>
        <ChevronDown size={16} />
      </button>}
    {open && <div className="calls-select-menu">
      {!inlineSearch && <label className="calls-select-search"><Search size={15} /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by name, email, or mobile..." aria-label="Search options" /></label>}
      <div className="calls-select-options" role="listbox">
        {allowEmpty && <button type="button" role="option" aria-selected={!value} onClick={() => choose('')}>{emptyLabel}</button>}
        {filtered.map((option) => <button type="button" role="option" aria-selected={value === option.value} key={option.value} onClick={() => choose(option.value)}>{option.label}{option.details && <small>{option.details}</small>}</button>)}
        {!filtered.length && <p>No matching names.</p>}
      </div>
    </div>}
  </div>;
}

export default function CallsPage() {
  const { user } = useAuth();
  const [calls, setCalls] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [leads, setLeads] = useState([]);
  const [leadTypes, setLeadTypes] = useState([]);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(() => emptyForm(user?.user_id || ''));
  const [filters, setFilters] = useState({ search: '', outcome: '', date: '', linkedTo: '' });
  const [filterDraft, setFilterDraft] = useState({ search: '', outcome: '', date: '', linkedTo: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [viewing, setViewing] = useState(false);
  const [page, setPage] = useState(1);

  const load = async () => {
    try {
      const [callsResponse, optionsResponse] = await Promise.all([
        axiosClient.get('/crm/calls'), axiosClient.get('/crm/calls/options'),
      ]);
      setCalls(unwrap(callsResponse) || []);
      const options = unwrap(optionsResponse) || {};
      setContacts(options.contacts || []);
      setLeads(options.leads || []);
      setUsers(options.users || []);
      setLeadTypes(options.leadTypes || []);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to load call log data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filteredCalls = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return calls.filter((call) => {
      const matchesSearch = !query || [call.participant_name, call.linked_to_name, call.logged_by_name, call.outcome, call.notes]
        .some((value) => String(value || '').toLowerCase().includes(query));
      const callDate = call.started_at ? new Date(call.started_at).toLocaleDateString('en-CA') : '';
      const linkedTo = call.entity_type && call.entity_id ? `${call.entity_type}:${call.entity_id}` : '';
      return matchesSearch
        && (!filters.outcome || call.outcome === filters.outcome)
        && (!filters.date || callDate === filters.date)
        && (!filters.linkedTo || linkedTo === filters.linkedTo);
    });
  }, [calls, filters]);

  const today = new Date().toLocaleDateString('en-CA');
  const stats = {
    total: filteredCalls.length,
    today: filteredCalls.filter((call) => call.started_at && new Date(call.started_at).toLocaleDateString('en-CA') === today).length,
    interested: filteredCalls.filter((call) => call.outcome === 'Interested').length,
    callbacks: filteredCalls.filter((call) => call.outcome === 'Call Back').length,
  };
  const pageCount = Math.max(1, Math.ceil(filteredCalls.length / 10));
  const activePage = Math.min(page, pageCount);
  const pageCalls = filteredCalls.slice((activePage - 1) * 10, activePage * 10);
  useEffect(() => { setPage(1); }, [filters]);
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);

  const personOptions = [
    ...contacts.map((contact) => ({ id: contact.id || contact.contact_id, type: 'contact', phone: contact.phone, lead_type_id: contact.lead_type_id, searchText: `${contact.email || ''} ${contact.phone || ''}`, label: `${contact.name} · Contact` })),
    ...leads.map((lead) => ({ id: lead.id || lead.lead_id, type: 'lead', phone: lead.phone, lead_type_id: lead.lead_type_id, searchText: `${lead.email || ''} ${lead.phone || ''}`, label: `${lead.name} · Lead` })),
  ];
  const searchablePeople = personOptions.map((person) => ({ value: `${person.type}:${person.id}`, label: person.label, searchText: person.searchText, details: person.searchText }));
  const linkedTypeOptions = leadTypes.map((type) => ({ value: `lead_type:${type.id || type.lead_type_id}`, label: `${type.name} · Lead Type` }));

  const openCreate = () => { setEditingId(null); setViewing(false); setForm(emptyForm(user?.user_id || '')); setModalOpen(true); };
  const populateForm = (call, viewOnly) => {
    const participant = call.contact_id ? `contact:${call.contact_id}` : call.lead_id ? `lead:${call.lead_id}` : '';
    const selectedPerson = personOptions.find((person) => `${person.type}:${person.id}` === participant);
    const linkedTo = call.entity_type && call.entity_id ? `${call.entity_type}:${call.entity_id}` : selectedPerson?.lead_type_id ? `lead_type:${selectedPerson.lead_type_id}` : '';
    setEditingId(call.call_id || call.id);
    setViewing(viewOnly);
    setForm({
      participant, phoneNumber: call.phone_number || '', linkedTo, loggedByUserId: call.user_id || '', startedAt: localInputValue(call.started_at), outcome: call.outcome || OUTCOMES[0],
      durationMinutes: call.duration_seconds == null ? '' : String(Math.round(call.duration_seconds / 60)),
    });
    setModalOpen(true);
  };

  const submit = async (event) => {
    event.preventDefault();
    const [participantType, participantId] = form.participant.split(':');
    const [linkedType, linkedId] = form.linkedTo ? form.linkedTo.split(':') : [null, null];
    if (!participantId) return toast.error('Choose the Contact or Lead you called.');
    setSaving(true);
    const payload = {
      contactId: participantType === 'contact' ? participantId : null,
      leadId: participantType === 'lead' ? participantId : null,
      phoneNumber: form.phoneNumber || null,
      entityType: linkedType,
      entityId: linkedId,
      loggedByUserId: form.loggedByUserId,
      startedAt: new Date(form.startedAt).toISOString(),
      outcome: form.outcome,
      durationSeconds: Number(form.durationMinutes) * 60,
    };
    try {
      if (editingId) await axiosClient.patch(`/crm/calls/${editingId}`, payload);
      else await axiosClient.post('/crm/calls', payload);
      await load();
      setModalOpen(false);
      toast.success(editingId ? 'Call log updated.' : 'Call logged successfully.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save call log.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCallActive = async (call) => {
    const isActive = !call.is_active;
    try {
      await axiosClient.patch(`/crm/calls/${call.call_id || call.id}/status`, { isActive });
      setCalls((current) => current.map((item) => (item.call_id || item.id) === (call.call_id || call.id) ? { ...item, is_active: isActive } : item));
      toast.success(`Call marked ${isActive ? 'active' : 'inactive'}.`);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to delete call log.');
    }
  };

  const setFilterValue = (event) => setFilterDraft((current) => ({ ...current, [event.target.name]: event.target.value }));
  const setFormValue = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  return <main className="calls-page">
    <section className="page-head">
      <div><span className="eyebrow">ACTIVITIES</span><h1>Calls</h1><p>Log and review calls with your Leads and Contacts.</p></div>
      <button className="primary calls-add-button" type="button" onClick={openCreate}><Plus size={17} /> Add Call</button>
    </section>

    <section className="calls-metrics" aria-label="Call summary">
      <article><span className="calls-metric-icon blue"><Phone size={19} /></span><div><strong>{stats.total}</strong><span>Total Calls</span></div></article>
      <article><span className="calls-metric-icon violet"><Phone size={19} /></span><div><strong>{stats.today}</strong><span>Calls Today</span></div></article>
      <article><span className="calls-metric-icon green"><Phone size={19} /></span><div><strong>{stats.interested}</strong><span>Interested</span></div></article>
      <article><span className="calls-metric-icon amber"><Phone size={19} /></span><div><strong>{stats.callbacks}</strong><span>Call Back</span></div></article>
    </section>

    <section className="calls-filters" aria-label="Filter calls">
      <label className="calls-search"><Search size={17} /><input name="search" value={filterDraft.search} onChange={setFilterValue} placeholder="Search calls, contacts, or leads" aria-label="Search calls" /></label>
      <select name="outcome" value={filterDraft.outcome} onChange={setFilterValue} aria-label="Filter by outcome"><option value="">All Outcomes</option>{OUTCOMES.map((outcome) => <option key={outcome}>{outcome}</option>)}</select>
      <div className="calls-linked-filter"><SearchableRecordSelect value={filterDraft.linkedTo} options={linkedTypeOptions} placeholder="Linked To" allowEmpty emptyLabel="All lead types" onChange={(value) => setFilterDraft((current) => ({ ...current, linkedTo: value }))} /></div>
      <label className="calls-date"><span>Date</span><input type="date" name="date" value={filterDraft.date} onChange={setFilterValue} aria-label="Filter by call date" /></label>
      <button type="button" className="calls-filter-apply" onClick={() => setFilters({ ...filterDraft })}><Filter size={15} /> Filter</button>
      <button type="button" className="calls-filter-reset" onClick={() => { const emptyFilters = { search: '', outcome: '', date: '', linkedTo: '' }; setFilterDraft(emptyFilters); setFilters(emptyFilters); }}><RotateCcw size={15} /> Reset</button>
    </section>

    <div className="card table-card calls-table-card"><table>
      <thead><tr><th>Contact / Lead</th><th>Mobile Number</th><th>Linked To</th><th>Call Date &amp; Time</th><th>Outcome</th><th>Call Duration</th><th>Logged By</th><th>Actions</th></tr></thead>
      <tbody>{loading ? <tr><td colSpan="8" className="empty">Loading calls…</td></tr> : pageCalls.length === 0 ? <tr><td colSpan="8" className="empty">{calls.length ? 'No calls match these filters.' : 'No calls logged yet. Add a call to get started.'}</td></tr> : pageCalls.map((call) => <tr key={call.call_id || call.id}>
        <td><b>{call.participant_name || '—'}</b><small>{call.participant_type === 'lead' ? 'Lead' : 'Contact'}</small></td>
        <td>{call.phone_number || '—'}</td>
        <td>{call.linked_to_name ? <>{call.linked_to_name}<small>{call.entity_type === 'lead_type' ? 'Lead Type' : call.entity_type === 'lead' ? 'Lead' : 'Contact'}</small></> : '—'}</td>
        <td>{dateTimeLabel(call.started_at)}</td>
        <td><span className={`calls-outcome ${call.outcome?.toLowerCase().replaceAll(' ', '-')}`}>{call.outcome || '—'}</span></td>
        <td>{call.duration_seconds == null ? '—' : `${Math.floor(call.duration_seconds / 60)} min`}</td>
        <td>{call.logged_by_name || '—'}</td>
        <td><div className="calls-actions"><RecordingPlayer call={call} /><button type="button" title="Edit call" aria-label="Edit call" onClick={() => populateForm(call, false)}><Pencil size={16} /></button><button type="button" className={call.is_active ? 'calls-status-active' : 'calls-status-inactive'} title={call.is_active ? 'Mark inactive' : 'Mark active'} aria-label={call.is_active ? 'Mark inactive' : 'Mark active'} onClick={() => toggleCallActive(call)}>{call.is_active ? <ToggleRight size={19} /> : <ToggleLeft size={19} />}</button></div></td>
      </tr>)}</tbody>
    </table>
    {!loading && <div className="calls-pagination"><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>{Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} className={activePage === number ? 'active' : ''} aria-current={activePage === number ? 'page' : undefined} type="button" onClick={() => setPage(number)}>{number}</button>)}<button type="button" disabled={activePage >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>Next</button></div>}
    </div>

    {modalOpen && <div className="calls-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setModalOpen(false); }}>
      <section className="calls-modal" role="dialog" aria-modal="true" aria-labelledby="calls-modal-title">
        <header><div><span className="eyebrow">CALL LOG</span><h2 id="calls-modal-title">{viewing ? 'Call Details' : editingId ? 'Edit Call' : 'Add Call'}</h2></div><button type="button" aria-label="Close" onClick={() => setModalOpen(false)}><X size={19} /></button></header>
        <form onSubmit={submit}>
          <label>Contact / Lead<SearchableRecordSelect value={form.participant} options={searchablePeople} placeholder="Search by name, email, or phone" disabled={viewing} inlineSearch onChange={(value) => { const person = personOptions.find((item) => `${item.type}:${item.id}` === value); const linkedTo = person?.lead_type_id ? `lead_type:${person.lead_type_id}` : ''; setForm((current) => ({ ...current, participant: value, phoneNumber: person?.phone || '', linkedTo })); }} /></label>
          <label>Mobile Number<input type="tel" value={form.phoneNumber} placeholder="Select a Contact or Lead to load the number" readOnly /></label>
          <label>Linked To<input type="text" value={linkedTypeOptions.find((option) => option.value === form.linkedTo)?.label.replace(' · Lead Type', '') || ''} placeholder="Select a lead to load its type" readOnly /></label>
          <label>Logged By<select name="loggedByUserId" required value={form.loggedByUserId} onChange={setFormValue} disabled={viewing}><option value="">Select a user</option>{users.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <div className="calls-form-row">
            <label>Call Date &amp; Time<input type="datetime-local" name="startedAt" required value={form.startedAt} onChange={setFormValue} readOnly={viewing} /></label>
            <label>Outcome<select name="outcome" value={form.outcome} onChange={setFormValue} disabled={viewing}>{OUTCOMES.map((outcome) => <option key={outcome}>{outcome}</option>)}</select></label>
          </div>
          <label>Call Duration (minutes)<input type="number" name="durationMinutes" required min="1" max="1440" step="1" list="call-duration-presets" value={form.durationMinutes} onChange={setFormValue} readOnly={viewing} placeholder="Choose 5, 10, 15, 20 or enter minutes" /><datalist id="call-duration-presets">{MINUTES.map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</datalist></label>
          {!viewing && <footer><button type="button" onClick={() => setModalOpen(false)}>Cancel</button><button type="submit" className="primary" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Log Call'}</button></footer>}
        </form>
      </section>
    </div>}
  </main>;
}
