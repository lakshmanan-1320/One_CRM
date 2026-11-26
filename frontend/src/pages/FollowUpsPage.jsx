import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CircleCheck, Clock3, Filter, ListTodo, Pencil, Plus, RotateCcw, Search, ToggleLeft, ToggleRight, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import { currentUserOnly, getCurrentUserId } from '../utils/currentUser';
import './FollowUpsPage.css';

const emptyForm = { leadId: '', assignedTo: '', scheduledAt: '', channel: 'call', priority: 'medium', status: 'pending' };
const unwrap = (response) => response.data?.data ?? response.data;
const isAdmin = (user) => {
  const role = String(user.role_code || user.role_name || user.role || '').toLowerCase();
  return role.includes('admin') || String(user.name || '').trim().toLowerCase() === 'admin';
};
const dateTimeValue = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const displayDate = (value) => value ? new Date(value).toLocaleString() : '—';
const dateKey = (value) => value ? new Date(value).toLocaleDateString('en-CA') : '';
const todayKey = dateKey(new Date());
const initialFilters = { search: '', status: '', priority: '', assignedTo: '', date: '' };
const FOLLOW_UPS_PER_PAGE = 10;

export default function FollowUpsPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [leads, setLeads] = useState([]);
  const [leadTypes, setLeadTypes] = useState([]);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [leadSearch, setLeadSearch] = useState('');
  const [leadDropdownOpen, setLeadDropdownOpen] = useState(false);
  const leadDropdownRef = useRef(null);
  const [filters, setFilters] = useState(initialFilters);
  const [filterDraft, setFilterDraft] = useState(initialFilters);
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const currentUserId = getCurrentUserId(user);
  const assignableUsers = currentUserOnly(users, user);

  const refresh = useCallback(async () => {
    const response = await axiosClient.get('/crm/follow-ups');
    setRows(unwrap(response) || []);
  }, []);

  useEffect(() => {
    Promise.all([axiosClient.get('/crm/follow-ups'), axiosClient.get('/crm/leads'), axiosClient.get('/users'), axiosClient.get('/crm/leads/types')])
      .then(([followUps, leadResponse, userResponse, leadTypeResponse]) => {
        setRows(unwrap(followUps) || []);
        setLeads(unwrap(leadResponse) || []);
        setUsers(unwrap(userResponse) || []);
        setLeadTypes(unwrap(leadTypeResponse) || []);
      })
      .catch((error) => toast.error(error.response?.data?.error?.message || 'Unable to load follow-ups.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!leadDropdownOpen) return undefined;
    const closeOutside = (event) => {
      if (!leadDropdownRef.current?.contains(event.target)) setLeadDropdownOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [leadDropdownOpen]);

  const selectedLead = leads.find((lead) => lead.id === form.leadId || lead.lead_id === form.leadId);
  const selectedLeadTypeId = selectedLead?.lead_type_id || leadTypes.find((type) => type.name === selectedLead?.lead_type_name)?.lead_type_id || '';
  const selectedLeadType = leadTypes.find((type) => type.lead_type_id === selectedLeadTypeId);
  const filteredLeads = useMemo(() => {
    const term = leadSearch.trim().toLowerCase();
    return leads.filter((lead) => !term || [lead.name, lead.email, lead.phone].some((value) => String(value || '').toLowerCase().includes(term)));
  }, [leads, leadSearch]);
  const filteredRows = useMemo(() => rows.filter((row) => {
    const term = filters.search.trim().toLowerCase();
    return (!term || [row.lead_name, row.linked_to, row.assigned_to_name, row.channel, row.status, row.priority].some((value) => String(value || '').toLowerCase().includes(term)))
      && (!filters.status || row.status === filters.status)
      && (!filters.priority || row.priority === filters.priority)
      && (!filters.assignedTo || row.owner_user_id === filters.assignedTo)
      && (!filters.date || dateKey(row.scheduled_at) === filters.date);
  }), [rows, filters]);
  const metrics = useMemo(() => ({
    total: filteredRows.length,
    today: filteredRows.filter((row) => dateKey(row.scheduled_at) === todayKey).length,
    upcoming: filteredRows.filter((row) => dateKey(row.scheduled_at) > todayKey && !['completed', 'cancelled'].includes(row.status)).length,
    completed: filteredRows.filter((row) => row.status === 'completed').length,
  }), [filteredRows]);
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / FOLLOW_UPS_PER_PAGE));
  const activePage = Math.min(currentPage, pageCount);
  const pageRows = filteredRows.slice((activePage - 1) * FOLLOW_UPS_PER_PAGE, activePage * FOLLOW_UPS_PER_PAGE);

  useEffect(() => { setCurrentPage(1); }, [filters]);
  useEffect(() => { setCurrentPage((page) => Math.min(page, pageCount)); }, [pageCount]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyForm, assignedTo: currentUserId });
    setLeadSearch('');
    setLeadDropdownOpen(false);
    setModalOpen(true);
  };
  const openEdit = (row) => {
    setEditingId(row.id || row.follow_up_id);
    setForm({ leadId: row.entity_id, assignedTo: row.owner_user_id || '', scheduledAt: dateTimeValue(row.scheduled_at), channel: row.channel || 'call', priority: row.priority || 'medium', status: row.status || 'pending' });
    setLeadSearch(row.lead_name || '');
    setLeadDropdownOpen(false);
    setModalOpen(true);
  };
  const updateField = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const updateFilterDraft = (event) => setFilterDraft((current) => ({ ...current, [event.target.name]: event.target.value }));
  const applyFilters = () => setFilters({ ...filterDraft });
  const resetFilters = () => { setFilterDraft(initialFilters); setFilters(initialFilters); };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.leadId) {
      toast.error('Search and select a lead first.');
      return;
    }
    setSaving(true);
    const payload = { ...form, scheduledAt: new Date(form.scheduledAt).toISOString() };
    try {
      if (editingId) await axiosClient.patch(`/crm/follow-ups/${editingId}`, payload);
      else await axiosClient.post('/crm/follow-ups', payload);
      await refresh();
      setModalOpen(false);
      toast.success(editingId ? 'Follow-up updated.' : 'Follow-up added.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save follow-up.');
    } finally { setSaving(false); }
  };

  const toggleActive = async (row) => {
    const isActive = !row.is_active;
    try {
      await axiosClient.patch(`/crm/follow-ups/${row.id || row.follow_up_id}/status`, { isActive });
      setRows((current) => current.map((item) => (item.id || item.follow_up_id) === (row.id || row.follow_up_id) ? { ...item, is_active: isActive } : item));
      toast.success(`Follow-up marked ${isActive ? 'active' : 'inactive'}.`);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to update follow-up status.'); }
  };

  return <div className="follow-ups-page">
    <section className="page-head follow-ups-head">
      <div><span className="eyebrow">ACTIVITIES</span><h1>Follow-ups</h1><p>Schedule and manage the next steps for your leads.</p></div>
      <button className="primary" type="button" onClick={openCreate}><Plus size={17} /> Add Follow-up</button>
    </section>
    <section className="follow-ups-metrics" aria-label="Follow-up summary">
      <article><span className="follow-up-metric-icon blue"><ListTodo size={19} /></span><div><strong>{metrics.total}</strong><span>All Follow-ups</span></div></article>
      <article><span className="follow-up-metric-icon violet"><CalendarDays size={19} /></span><div><strong>{metrics.today}</strong><span>Today</span></div></article>
      <article><span className="follow-up-metric-icon amber"><Clock3 size={19} /></span><div><strong>{metrics.upcoming}</strong><span>Upcoming</span></div></article>
      <article><span className="follow-up-metric-icon green"><CircleCheck size={19} /></span><div><strong>{metrics.completed}</strong><span>Completed</span></div></article>
    </section>
    <section className="follow-ups-filters" aria-label="Filter follow-ups">
      <label className="follow-ups-search"><Search size={17} /><input name="search" value={filterDraft.search} onChange={updateFilterDraft} placeholder="Search follow-ups" aria-label="Search follow-ups" /></label>
      <select name="status" value={filterDraft.status} onChange={updateFilterDraft} aria-label="Filter by status"><option value="">All Status</option><option value="pending">Pending</option><option value="scheduled">Schedule</option><option value="rescheduled">Reschedule</option><option value="in_progress">In Progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select>
      <select name="priority" value={filterDraft.priority} onChange={updateFilterDraft} aria-label="Filter by priority"><option value="">All Priority</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
      <select name="assignedTo" value={filterDraft.assignedTo} onChange={updateFilterDraft} aria-label="Filter by assignee"><option value="">All Assignees</option>{users.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
      <label className="follow-ups-date"><span>Date</span><input type="date" name="date" value={filterDraft.date} onChange={updateFilterDraft} aria-label="Filter by next contact date" /></label>
      <button className="follow-ups-filter-apply" type="button" onClick={applyFilters}><Filter size={15} /> Filter</button>
      <button className="follow-ups-filter-reset" type="button" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
    </section>
    <div className="card table-card follow-ups-table-wrap"><table className="follow-ups-table"><thead><tr><th>Contact / Lead</th><th>Linked To</th><th>Next Contact</th><th>Assigned To</th><th>Channel</th><th>Priority</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      {loading ? <tr><td colSpan="8" className="empty">Loading follow-ups…</td></tr> : filteredRows.length === 0 ? <tr><td colSpan="8" className="empty">{rows.length ? 'No follow-ups match these filters.' : 'No follow-ups found.'}</td></tr> : pageRows.map((row) => <tr key={row.id || row.follow_up_id}><td><strong>{row.lead_name || 'Lead unavailable'}</strong></td><td>{row.linked_to || '—'}</td><td>{displayDate(row.scheduled_at)}</td><td>{row.assigned_to_name || '—'}</td><td className="capitalize">{row.channel}</td><td><span className={`follow-up-priority ${row.priority}`}>{row.priority}</span></td><td><span className={`follow-up-status ${row.status}`}>{row.status?.replace('_', ' ')}</span></td><td><div className="follow-up-actions"><button type="button" title="Edit follow-up" aria-label="Edit follow-up" onClick={() => openEdit(row)}><Pencil size={16} /></button><button type="button" className={row.is_active ? 'follow-up-active' : 'follow-up-inactive'} title={row.is_active ? 'Mark inactive' : 'Mark active'} aria-label={row.is_active ? 'Mark inactive' : 'Mark active'} onClick={() => toggleActive(row)}>{row.is_active ? <ToggleRight size={19} /> : <ToggleLeft size={19} />}</button></div></td></tr>)}
    </tbody></table>
    {!loading && <div className="follow-ups-pagination" aria-label="Follow-up pages"><span>Page {activePage} of {pageCount}</span><button type="button" disabled={activePage <= 1} onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}>Previous</button>{Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={activePage === number ? 'page' : undefined} className={activePage === number ? 'active' : ''} onClick={() => setCurrentPage(number)}>{number}</button>)}<button type="button" disabled={activePage >= pageCount} onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}>Next</button></div>}
    </div>

    {modalOpen && <div className="follow-up-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}><section className="follow-up-modal" role="dialog" aria-modal="true" aria-labelledby="follow-up-title">
      <header><div><span className="eyebrow">LEAD ACTIVITY</span><h2 id="follow-up-title">{editingId ? 'Edit Follow-up' : 'Add Follow-up'}</h2></div><button className="follow-up-close" type="button" aria-label="Close" onClick={() => setModalOpen(false)}><X size={19} /></button></header>
      <form onSubmit={submit}>
        <label>Contact / Lead
          <div className="follow-up-lead-picker" ref={leadDropdownRef}>
            <input type="search" value={leadSearch} onFocus={() => setLeadDropdownOpen(true)} onChange={(event) => { setLeadSearch(event.target.value); setForm((current) => ({ ...current, leadId: '' })); setLeadDropdownOpen(true); }} placeholder="Search leads by name, email, or phone" autoComplete="off" />
            {leadDropdownOpen && <div className="follow-up-lead-options" role="listbox">
              {filteredLeads.length ? filteredLeads.map((lead) => <button key={lead.id || lead.lead_id} type="button" role="option" aria-selected={form.leadId === (lead.id || lead.lead_id)} onClick={() => { setForm((current) => ({ ...current, leadId: lead.id || lead.lead_id })); setLeadSearch(lead.name || ''); setLeadDropdownOpen(false); }}><strong>{lead.name}</strong><small>{[lead.email, lead.phone].filter(Boolean).join(' / ') || 'Lead'}</small></button>) : <p>No matching leads found</p>}
            </div>}
          </div>
        </label>
        <label>Linked To<input value={selectedLeadType?.name || (selectedLead ? 'No lead type assigned' : '')} placeholder="Select a lead to load its type" readOnly /></label>
        <label>Next Contact<input name="scheduledAt" type="datetime-local" value={form.scheduledAt} onChange={updateField} required /></label>
        {editingId && form.assignedTo !== currentUserId ? <label>Assigned To<input value={rows.find((row) => (row.id || row.follow_up_id) === editingId)?.assigned_to_name || 'Current assignee'} readOnly /></label> : <label>Assigned To<select name="assignedTo" value={form.assignedTo} onChange={updateField} required>{assignableUsers.map((person) => <option key={person.id || person.user_id} value={person.id || person.user_id}>{person.name || person.user_name}</option>)}</select></label>}
        <div className="follow-up-form-row"><label>Channel<select name="channel" value={form.channel} onChange={updateField}><option value="meeting">Meeting</option><option value="mail">Mail</option><option value="call">Call</option></select></label><label>Priority<select name="priority" value={form.priority} onChange={updateField}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label></div>
        <label>Status<select name="status" value={form.status} onChange={updateField}><option value="pending">Pending</option><option value="scheduled">Schedule</option><option value="rescheduled">Reschedule</option><option value="in_progress">In Progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
        <footer><button className="follow-up-cancel" type="button" onClick={() => setModalOpen(false)}>Cancel</button><button className="primary" type="submit" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Save Follow-up'}</button></footer>
      </form>
    </section></div>}
  </div>;
}
