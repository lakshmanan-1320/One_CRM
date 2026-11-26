import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CircleCheck, Clock3, Filter, ListTodo, Pencil, Plus, RotateCcw, Search, ToggleLeft, ToggleRight, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import { getCurrentUserId } from '../utils/currentUser';
import './TasksPage.css';

const emptyTask = { title: '', taskCategoryId: '', description: '', assignedTo: '', startDate: '', dueAt: '', priority: 'low', status: 'open' };
const unwrap = (response) => response.data?.data ?? response.data;
const readable = (value) => ({ open: 'Open', in_progress: 'In Progress', completed: 'Completed', pending: 'Awaiting response', accepted: 'Accepted', declined: 'Declined' }[value] || value || '—');
const dateLabel = (value) => value ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value).toLocaleDateString() : '—';
const dateKey = (value) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return String(value);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const localToday = dateKey(new Date());
const defaultFilters = { search: '', status: '', priority: '', assignedTo: '', startDate: '' };
const TASKS_PER_PAGE = 10;
const isAdminUser = (item) => Boolean(item.is_client_admin);

export default function TasksPage() {
  const { user, permissions = [], panel } = useAuth();
  const permissionCodes = permissions.map((entry) => typeof entry === 'string' ? entry : entry.code || entry.permission_code);
  const canRespond = panel === 'client_admin' || permissionCodes.includes('*') || permissionCodes.includes('tasks.respond');
  const canCreate = panel === 'client_admin' || permissionCodes.includes('*') || permissionCodes.includes('tasks.create');
  const canEdit = panel === 'client_admin' || permissionCodes.includes('*') || permissionCodes.includes('tasks.edit');
  const currentUserId = getCurrentUserId(user);
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [taskCategories, setTaskCategories] = useState([]);
  const [form, setForm] = useState(emptyTask);
  const [editingId, setEditingId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [responseDialog, setResponseDialog] = useState(null);
  const [responseReason, setResponseReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filterDraft, setFilterDraft] = useState(defaultFilters);
  const [filters, setFilters] = useState(defaultFilters);
  const startDatePickerRef = useRef(null);
  const [taskView, setTaskView] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const assigneeUsers = users.filter((item) => !isAdminUser(item));
  const defaultAssigneeId = assigneeUsers.find((item) => String(item.id || item.user_id) === String(currentUserId))?.id
    || assigneeUsers[0]?.id
    || assigneeUsers[0]?.user_id
    || '';

  const refresh = useCallback(async () => {
    const response = await axiosClient.get('/crm/tasks');
    setTasks(unwrap(response) || []);
  }, []);

  useEffect(() => {
    Promise.allSettled([axiosClient.get('/crm/tasks'), axiosClient.get('/crm/tasks/assignees'), axiosClient.get('/crm/master-data/task-categories')])
      .then(([taskResult, assigneeResult, categoryResult]) => {
        if (taskResult.status === 'fulfilled') setTasks(unwrap(taskResult.value) || []);
        if (assigneeResult.status === 'fulfilled') setUsers(unwrap(assigneeResult.value) || []);
        if (categoryResult.status === 'fulfilled') setTaskCategories(unwrap(categoryResult.value) || []);
        const failedResult = taskResult.status === 'rejected' ? taskResult
          : assigneeResult.status === 'rejected' ? assigneeResult
            : categoryResult.status === 'rejected' ? categoryResult : null;
        if (failedResult) toast.error(failedResult.reason.response?.data?.error?.message || 'Unable to load task data.');
      })
      .finally(() => setLoading(false));
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...emptyTask, assignedTo: defaultAssigneeId });
    setModalOpen(true);
  };

  const openEdit = (task) => {
    setEditingId(task.task_id || task.id);
    setForm({
      title: task.title || '',
      taskCategoryId: task.task_category_id || '',
      description: task.description || '',
      assignedTo: task.assigned_to || '',
      startDate: task.start_date ? String(task.start_date).slice(0, 10) : '',
      dueAt: task.due_at ? new Date(task.due_at).toISOString().slice(0, 10) : '',
      priority: task.priority || 'low',
      status: task.status || 'open',
    });
    setModalOpen(true);
  };

  const updateField = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const updateTaskCategory = (event) => {
    const value = event.target.value;
    const category = taskCategories.find((item) => item.id === value || item.task_category_id === value);
    setForm((current) => ({
      ...current,
      taskCategoryId: value === '__legacy__' ? '' : value,
      title: category?.name || (value === '__legacy__' ? current.title : ''),
    }));
  };
  const updateFilterDraft = (event) => setFilterDraft((current) => ({ ...current, [event.target.name]: event.target.value }));

  const filteredTasks = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return tasks.filter((task) => {
      const assignedName = task.assigned_to_name || users.find((item) => item.id === task.assigned_to)?.name || '';
      const createdName = task.created_by_name || users.find((item) => item.id === task.created_by)?.name || '';
      const matchesSearch = !query || [task.title, task.description, assignedName, createdName].some((value) => String(value || '').toLowerCase().includes(query));
      const createdDate = dateKey(task.created_at);
      const dueDate = dateKey(task.due_at);
      const startDate = dateKey(task.start_date);
      const isUpcoming = (startDate ? startDate > localToday : dueDate > localToday) && task.status !== 'completed';
      const isOverdue = Boolean(dueDate && dueDate < localToday) && task.status !== 'completed';
      return matchesSearch
        && (!filters.status || task.status === filters.status)
        && (!filters.priority || task.priority === filters.priority)
        && (!filters.assignedTo || task.assigned_to === filters.assignedTo)
        && (!filters.startDate || startDate === filters.startDate)
        && (taskView === 'all'
          || (taskView === 'today' && createdDate === localToday)
          || (taskView === 'upcoming' && isUpcoming)
          || (taskView === 'overdue' && isOverdue)
          || (taskView === 'completed' && task.status === 'completed'));
    });
  }, [tasks, users, filters, taskView]);

  const taskMetrics = useMemo(() => ({
    all: filteredTasks.length,
    today: filteredTasks.filter((task) => dateKey(task.created_at) === localToday).length,
    overdue: filteredTasks.filter((task) => task.status !== 'completed' && dateKey(task.due_at) && dateKey(task.due_at) < localToday).length,
    completed: filteredTasks.filter((task) => task.status === 'completed').length,
  }), [filteredTasks]);

  const pageCount = Math.max(1, Math.ceil(filteredTasks.length / TASKS_PER_PAGE));
  const activePage = Math.min(currentPage, pageCount);
  const paginatedTasks = filteredTasks.slice((activePage - 1) * TASKS_PER_PAGE, activePage * TASKS_PER_PAGE);

  useEffect(() => {
    setCurrentPage(1);
  }, [filters, taskView]);

  const applyFilters = () => setFilters({ ...filterDraft });
  const resetFilters = () => { setFilterDraft(defaultFilters); setFilters(defaultFilters); setTaskView('all'); };
  const startDateFilterLabel = filterDraft.startDate ? dateLabel(filterDraft.startDate) : 'Select start date';
  const openStartDatePicker = () => {
    const picker = startDatePickerRef.current;
    if (!picker) return;
    try {
      if (typeof picker.showPicker === 'function') picker.showPicker();
      else picker.click();
    } catch {
      picker.click();
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    const payload = { ...form, taskCategoryId: form.taskCategoryId || null, startDate: form.startDate || null, dueAt: form.dueAt ? new Date(`${form.dueAt}T23:59:59`).toISOString() : null };
    try {
      if (editingId) await axiosClient.patch(`/crm/tasks/${editingId}`, payload);
      else await axiosClient.post('/crm/tasks', payload);
      await refresh();
      setModalOpen(false);
      toast.success(editingId ? 'Task updated.' : 'Task created.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save the task.');
    } finally {
      setSaving(false);
    }
  };

  const toggleTaskActive = async (task) => {
    const id = task.task_id || task.id;
    const isActive = !task.is_active;
    try {
      await axiosClient.patch(`/crm/tasks/${id}/status`, { isActive });
      setTasks((current) => current.map((item) => (item.task_id || item.id) === id ? { ...item, is_active: isActive } : item));
      toast.success(`Task marked ${isActive ? 'active' : 'inactive'}.`);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to update task status.');
    }
  };

  const submitResponse = async () => {
    if (!responseDialog) return;
    const { task, action } = responseDialog;
    try {
      await axiosClient.post(`/crm/tasks/${task.task_id || task.id}/respond`, { action, ...(responseReason.trim() ? { reason: responseReason.trim() } : {}) });
      await refresh();
      setResponseDialog(null);
      setResponseReason('');
      toast.success(action === 'overdue_update' ? 'Delay update submitted for review.' : `Task ${action === 'complete' ? 'completed' : `${action}ed`}.`);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to submit task response.');
    }
  };

  return (
    <main className="tasks-page">
      <section className="page-head">
        <div><span className="eyebrow">ACTIVITIES</span><h1>Tasks</h1><p>Create, assign and track work for your team.</p></div>
        {canCreate && <button className="primary tasks-add-button" type="button" onClick={openCreate}><Plus size={17} /> Add a Task</button>}
      </section>

      <section className="tasks-metrics" aria-label="Task summary">
        <article className="tasks-metric-card"><span className="tasks-metric-icon blue"><ListTodo size={19} /></span><div><strong>{taskMetrics.all}</strong><span>All Tasks</span></div></article>
        <article className="tasks-metric-card"><span className="tasks-metric-icon violet"><CalendarDays size={19} /></span><div><strong>{taskMetrics.today}</strong><span>Today Tasks</span></div></article>
        <article className="tasks-metric-card"><span className="tasks-metric-icon amber"><Clock3 size={19} /></span><div><strong>{taskMetrics.overdue}</strong><span>Overdue Tasks</span></div></article>
        <article className="tasks-metric-card"><span className="tasks-metric-icon green"><CircleCheck size={19} /></span><div><strong>{taskMetrics.completed}</strong><span>Completed Tasks</span></div></article>
      </section>

      <section className="tasks-filters" aria-label="Filter tasks">
        <label className="tasks-search"><Search size={17} /><input name="search" value={filterDraft.search} onChange={updateFilterDraft} placeholder="Search tasks" aria-label="Search tasks" /></label>
        <select name="status" value={filterDraft.status} onChange={updateFilterDraft} aria-label="Filter by status"><option value="">All Status</option><option value="open">Open</option><option value="in_progress">In Progress</option><option value="completed">Completed</option></select>
        <select name="priority" value={filterDraft.priority} onChange={updateFilterDraft} aria-label="Filter by priority"><option value="">All Priority</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select>
        <select name="assignedTo" value={filterDraft.assignedTo} onChange={updateFilterDraft} aria-label="Filter by assignee"><option value="">All Assignees</option>{users.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        <div className="tasks-range-picker">
          <button type="button" className="tasks-range-trigger" onClick={openStartDatePicker}><CalendarDays size={16} /><span>{startDateFilterLabel}</span></button>
          <input ref={startDatePickerRef} className="tasks-range-native-input" type="date" name="startDate" value={filterDraft.startDate} onChange={updateFilterDraft} aria-label="Filter by task start date" />
        </div>
        <button className="tasks-filter-apply" type="button" onClick={applyFilters}><Filter size={15} /> Filter</button>
        <button className="tasks-filter-reset" type="button" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
      </section>

      <div className="tasks-view-tabs" role="group" aria-label="Task views">
        <button type="button" className={taskView === 'all' ? 'active' : ''} onClick={() => setTaskView('all')}>All Tasks</button>
        <button type="button" className={taskView === 'today' ? 'active' : ''} onClick={() => setTaskView('today')}>Today</button>
        <button type="button" className={taskView === 'upcoming' ? 'active' : ''} onClick={() => setTaskView('upcoming')}>Upcoming</button>
        <button type="button" className={taskView === 'overdue' ? 'active' : ''} onClick={() => setTaskView('overdue')}>Overdue</button>
        <button type="button" className={taskView === 'completed' ? 'active' : ''} onClick={() => setTaskView('completed')}>Completed</button>
      </div>

      <div className="card table-card tasks-table-card">
        <table>
          <thead><tr><th>Task Title</th><th>Description</th><th>Assigned To</th><th>Created By</th><th>Start Date</th><th>Due Date</th><th>Priority</th><th>Status</th><th>Review</th><th>Action</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan="10" className="empty">Loading tasks…</td></tr> : filteredTasks.length === 0 ? <tr><td colSpan="10" className="empty">{tasks.length ? 'No tasks match these filters.' : 'No tasks yet. Add a task to get started.'}</td></tr> : paginatedTasks.map((task) => (
              <tr key={task.task_id || task.id}>
                <td><b>{task.title}</b></td><td className="tasks-description">{task.description || '—'}</td>
                <td>{task.assigned_to_name || users.find((item) => item.id === task.assigned_to)?.name || '—'}</td>
                <td>{task.created_by_name || users.find((item) => item.id === task.created_by)?.name || '—'}</td><td>{dateLabel(task.start_date)}</td>
                <td>{dateLabel(task.due_at)}</td>
                <td><span className={`tasks-priority ${task.priority}`}>{task.priority?.[0]?.toUpperCase() + task.priority?.slice(1)}</span></td>
                <td><span className={`pill ${task.status === 'completed' ? 'green' : 'blue'}`}>{readable(task.status)}{dateKey(task.due_at) && dateKey(task.due_at) < localToday && task.status !== 'completed' ? ' · Overdue' : ''}</span></td>
                <td className="tasks-review-cell">{task.response_status && <b>{readable(task.response_status)}</b>}{task.response_reason && <span>Declined: {task.response_reason}</span>}{task.overdue_update && <span>Delay: {task.overdue_update}</span>}{!task.response_reason && !task.overdue_update && '—'}</td>
                <td><div className="tasks-actions">
                  {canRespond && currentUserId && task.assigned_to === currentUserId && task.status !== 'completed' && <>
                    {task.response_status === 'pending' && <><button className="tasks-response-button" type="button" onClick={() => { setResponseDialog({ task, action: 'accept' }); setResponseReason(''); }}>Accept</button><button className="tasks-response-button" type="button" onClick={() => { setResponseDialog({ task, action: 'decline' }); setResponseReason(''); }}>Decline</button></>}
                    {task.response_status === 'accepted' && <button className="tasks-response-button" type="button" onClick={() => { setResponseDialog({ task, action: 'complete' }); setResponseReason(''); }}>Complete</button>}
                    {dateKey(task.due_at) && dateKey(task.due_at) < localToday && <button className="tasks-response-button" type="button" onClick={() => { setResponseDialog({ task, action: 'overdue_update' }); setResponseReason(task.overdue_update || ''); }}>Delay update</button>}
                  </>}
                  {canRespond && currentUserId && task.assigned_to !== currentUserId && <span className="tasks-assignee-action-note">Assignee only</span>}
                  {canEdit && <button type="button" aria-label={`Edit ${task.title}`} title="Edit" onClick={() => openEdit(task)}><Pencil size={16} /></button>}
                  {canEdit && <button type="button" className={task.is_active ? 'tasks-status-active' : 'tasks-status-inactive'} aria-label={task.is_active ? 'Mark inactive' : 'Mark active'} title={task.is_active ? 'Mark inactive' : 'Mark active'} onClick={() => toggleTaskActive(task)}>{task.is_active ? <ToggleRight size={19} /> : <ToggleLeft size={19} />}</button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && <div className="tasks-pagination" aria-label="Task pages">
          <span className="muted">Page {activePage} of {pageCount}</span>
          <button type="button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={activePage <= 1}>Previous</button>
          {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={activePage === number ? 'page' : undefined} onClick={() => setCurrentPage(number)} className={activePage === number ? 'active' : ''}>{number}</button>)}
          <button type="button" onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))} disabled={activePage >= pageCount}>Next</button>
        </div>}
      </div>

      {modalOpen && <div className="tasks-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
        <section className="tasks-modal" role="dialog" aria-modal="true" aria-labelledby="task-modal-title">
          <header><div><span className="eyebrow">TASK DETAILS</span><h2 id="task-modal-title">{editingId ? 'Edit Task' : 'Add a Task'}</h2></div><button className="tasks-close" type="button" aria-label="Close" onClick={() => setModalOpen(false)}><X size={19} /></button></header>
          <form onSubmit={submit}>
            <label>Task Title<select name="taskCategoryId" value={form.taskCategoryId || (editingId && form.title ? '__legacy__' : '')} onChange={updateTaskCategory} required><option value="">Select a task category</option>{editingId && form.title && !form.taskCategoryId && <option value="__legacy__">Keep current title: {form.title}</option>}{taskCategories.filter((category) => category.is_active !== false || category.id === form.taskCategoryId || category.task_category_id === form.taskCategoryId).map((category) => <option key={category.id || category.task_category_id} value={category.id || category.task_category_id}>{category.name}</option>)}</select></label>
            <label>Description<textarea name="description" value={form.description} onChange={updateField} rows="3" placeholder="Add details about this task" /></label>
            <div className="tasks-form-row">
              <label>Assigned To<select name="assignedTo" value={form.assignedTo} onChange={updateField} required>{assigneeUsers.map((item) => <option key={item.id || item.user_id} value={item.id || item.user_id}>{item.name || item.user_name}</option>)}</select></label>
              <label>Created By<input value={editingId ? (tasks.find((task) => (task.task_id || task.id) === editingId)?.created_by_name || user?.user_name || user?.name || user?.email || 'Current user') : (user?.user_name || user?.name || user?.email || 'Current user')} readOnly /></label>
            </div>
            <div className="tasks-form-row">
              <label>Start Date<input type="date" name="startDate" value={form.startDate} onChange={updateField} /></label>
              <label>Due Date<input type="date" name="dueAt" value={form.dueAt} onChange={updateField} /></label>
            </div>
            <div className="tasks-form-row">
              <label>Priority<select name="priority" value={form.priority} onChange={updateField}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
            </div>
            {editingId && <label>Status<select name="status" value={form.status} onChange={updateField}><option value="open">Open</option><option value="in_progress">In Progress</option><option value="completed">Completed</option></select></label>}
            <footer><button className="tasks-cancel" type="button" onClick={() => setModalOpen(false)}>Cancel</button><button className="primary" type="submit" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Create Task'}</button></footer>
          </form>
        </section>
      </div>}
      {responseDialog && <div className="tasks-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setResponseDialog(null); }}><section className="tasks-modal tasks-response-modal" role="dialog" aria-modal="true" aria-labelledby="task-response-title"><header><div><span className="eyebrow">TASK RESPONSE</span><h2 id="task-response-title">{responseDialog.action === 'overdue_update' ? 'Explain the delay' : responseDialog.action === 'decline' ? 'Decline this task' : responseDialog.action === 'accept' ? 'Accept this task' : 'Complete this task'}</h2></div><button className="tasks-close" type="button" aria-label="Close" onClick={() => setResponseDialog(null)}><X size={19} /></button></header><div className="tasks-response-body">{(responseDialog.action === 'decline' || responseDialog.action === 'overdue_update') && <label>{responseDialog.action === 'decline' ? 'Reason for declining' : 'Reason for delay'}<textarea rows="4" value={responseReason} onChange={(event) => setResponseReason(event.target.value)} placeholder="Add a note for the manager to review" /></label>}<footer><button className="tasks-cancel" type="button" onClick={() => setResponseDialog(null)}>Cancel</button><button className="primary" type="button" disabled={saving || ((responseDialog.action === 'decline' || responseDialog.action === 'overdue_update') && !responseReason.trim())} onClick={submitResponse}>Submit</button></footer></div></section></div>}
    </main>
  );
}
