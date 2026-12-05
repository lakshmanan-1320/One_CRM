import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CircleCheck, Clock3, Columns3, Filter, ListTodo, Pencil, Plus, RotateCcw, Rows3, Search } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../api/axiosClient';
import { useAuth } from '../hooks/useAuth';
import { getCurrentUserId } from '../utils/currentUser';
import { PageHeader } from '../components/ui/PageHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { StatusChip } from '../components/ui/StatusChip';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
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
  const [layout, setLayout] = useState('board');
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


  const nameOf = (id, fallback) => fallback || users.find((item) => item.id === id)?.name || '';
  const isOverdue = (task) => Boolean(dateKey(task.due_at) && dateKey(task.due_at) < localToday) && task.status !== 'completed';
  const dueTone = (task) => {
    const due = dateKey(task.due_at);
    if (!due) return { tone: 'muted', label: 'No due date' };
    if (task.status === 'completed') return { tone: 'muted', label: `Due ${dateLabel(task.due_at)}` };
    if (due < localToday) return { tone: 'bad', label: `Overdue · ${dateLabel(task.due_at)}` };
    if (due === localToday) return { tone: 'warn', label: 'Due today' };
    return { tone: 'info', label: `Due ${dateLabel(task.due_at)}` };
  };
  const priorityTone = { low: 'muted', medium: 'warn', high: 'bad', urgent: 'bad' };
  const responseTone = { pending: 'info', accepted: 'ok', declined: 'bad' };
  const viewOptions = [
    { value: 'all', label: 'All Tasks' },
    { value: 'today', label: 'Today' },
    { value: 'upcoming', label: 'Upcoming' },
    { value: 'overdue', label: 'Overdue' },
    { value: 'completed', label: 'Completed' },
  ];
  const lanes = [
    { key: 'open', label: 'Open', tone: 'info', icon: ListTodo },
    { key: 'in_progress', label: 'In Progress', tone: 'warn', icon: Clock3 },
    { key: 'completed', label: 'Completed', tone: 'ok', icon: CircleCheck },
  ];
  const laneFor = (task) => (lanes.some((lane) => lane.key === task.status) ? task.status : 'open');
  const donePct = taskMetrics.all ? Math.round((taskMetrics.completed / taskMetrics.all) * 100) : 0;
  const filtersActive = Object.values(filters).some(Boolean);
  const openResponse = (task, action, reason = '') => { setResponseDialog({ task, action }); setResponseReason(reason); };
  const responseTitle = responseDialog && ({ overdue_update: 'Explain the delay', decline: 'Decline this task', accept: 'Accept this task', complete: 'Complete this task' }[responseDialog.action]);
  const needsReason = responseDialog && (responseDialog.action === 'decline' || responseDialog.action === 'overdue_update');

  const taskActions = (task, compact = false) => (
    <div className={`tk-actions ${compact ? 'is-compact' : ''}`}>
      {canRespond && currentUserId && task.assigned_to === currentUserId && task.status !== 'completed' && <>
        {task.response_status === 'pending' && <>
          <button className="ui-btn ui-btn--secondary ui-btn--sm" type="button" onClick={() => openResponse(task, 'accept')}>Accept</button>
          <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" onClick={() => openResponse(task, 'decline')}>Decline</button>
        </>}
        {task.response_status === 'accepted' && <button className="ui-btn ui-btn--secondary ui-btn--sm" type="button" onClick={() => openResponse(task, 'complete')}><CircleCheck size={14} /> Complete</button>}
        {isOverdue(task) && <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" onClick={() => openResponse(task, 'overdue_update', task.overdue_update || '')}>Delay update</button>}
      </>}
      {canRespond && currentUserId && task.assigned_to !== currentUserId && <span className="tk-only">Assignee only</span>}
      <span className="tk-actions-end">
        {canEdit && <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" aria-label={`Edit ${task.title}`} title="Edit" onClick={() => openEdit(task)}><Pencil size={15} /></button>}
        {canEdit && <button type="button" className={`tk-switch ${task.is_active ? 'is-on' : ''}`} role="switch" aria-checked={Boolean(task.is_active)} aria-label={task.is_active ? `Mark ${task.title} inactive` : `Mark ${task.title} active`} title={task.is_active ? 'Active · click to mark inactive' : 'Inactive · click to mark active'} onClick={() => toggleTaskActive(task)}><i /></button>}
      </span>
    </div>
  );

  const reviewNotes = (task) => (
    (task.response_status || task.response_reason || task.overdue_update) ? (
      <div className="tk-review">
        {task.response_status && <StatusChip tone={responseTone[task.response_status] || 'muted'} label={readable(task.response_status)} />}
        {task.response_reason && <p><b>Declined:</b> {task.response_reason}</p>}
        {task.overdue_update && <p><b>Delay:</b> {task.overdue_update}</p>}
      </div>
    ) : null
  );

  return (
    <div className="ui-page tk-page">
      <PageHeader
        crumbs={['Activities', 'Tasks']}
        title="Tasks"
        subtitle="Create, assign and track work for your team."
        icon={ListTodo}
        variant="split"
        context={(
          <div className="tk-pulse" aria-label="Task summary">
            <div className="tk-ring" style={{ '--pct': `${donePct * 3.6}deg` }}><b>{donePct}%</b><small>done</small></div>
            <dl>
              <div><dt>Showing</dt><dd>{taskMetrics.all}</dd></div>
              <div><dt>Created today</dt><dd>{taskMetrics.today}</dd></div>
              <div className={taskMetrics.overdue ? 'is-bad' : ''}><dt>Overdue</dt><dd>{taskMetrics.overdue}</dd></div>
              <div className="is-ok"><dt>Completed</dt><dd>{taskMetrics.completed}</dd></div>
            </dl>
          </div>
        )}
        actions={canCreate && <button className="ui-btn ui-btn--primary" type="button" onClick={openCreate}><Plus size={16} /> Add a Task</button>}
      />

      <section className="ui-card tk-filters" aria-label="Filter tasks">
        <label className="ui-search tk-search"><Search size={15} /><input name="search" value={filterDraft.search} onChange={updateFilterDraft} onKeyDown={(event) => { if (event.key === 'Enter') applyFilters(); }} placeholder="Search title, description or people" aria-label="Search tasks" /></label>
        <select className="ui-select" name="status" value={filterDraft.status} onChange={updateFilterDraft} aria-label="Filter by status"><option value="">All Status</option><option value="open">Open</option><option value="in_progress">In Progress</option><option value="completed">Completed</option></select>
        <select className="ui-select" name="priority" value={filterDraft.priority} onChange={updateFilterDraft} aria-label="Filter by priority"><option value="">All Priority</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select>
        <select className="ui-select" name="assignedTo" value={filterDraft.assignedTo} onChange={updateFilterDraft} aria-label="Filter by assignee"><option value="">All Assignees</option>{users.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        <div className="tk-date">
          <button type="button" className="ui-btn ui-btn--secondary tk-date-btn" onClick={openStartDatePicker}><CalendarDays size={15} /><span>{startDateFilterLabel}</span></button>
          <input ref={startDatePickerRef} className="tk-date-native" type="date" name="startDate" value={filterDraft.startDate} onChange={updateFilterDraft} aria-label="Filter by task start date" />
        </div>
        <div className="tk-filter-btns">
          <button className="ui-btn ui-btn--primary" type="button" onClick={applyFilters}><Filter size={15} /> Filter</button>
          <button className="ui-btn ui-btn--ghost" type="button" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
        </div>
      </section>

      <div className="tk-bar">
        <SegmentedTabs label="Task views" value={taskView} onChange={setTaskView} options={viewOptions} />
        <div className="tk-bar-right">
          {filtersActive && <span className="tk-filtered">Filters applied</span>}
          <SegmentedTabs label="Layout" size="sm" value={layout} onChange={setLayout} options={[{ value: 'board', label: 'Board', icon: Columns3 }, { value: 'list', label: 'List', icon: Rows3 }]} />
        </div>
      </div>

      {loading ? (
        <div className="ui-card tk-empty">Loading tasks…</div>
      ) : filteredTasks.length === 0 ? (
        <div className="ui-card tk-empty">
          <ListTodo size={28} />
          <strong>{tasks.length ? 'No tasks match these filters.' : 'No tasks yet.'}</strong>
          <span>{tasks.length ? 'Change the view or reset the filters.' : 'Add a task to get started.'}</span>
          {!tasks.length && canCreate && <button className="ui-btn ui-btn--primary ui-btn--sm" type="button" onClick={openCreate}><Plus size={14} /> Add a Task</button>}
        </div>
      ) : layout === 'board' ? (
        <section className="tk-board" aria-label="Tasks by status">
          {lanes.map((lane) => {
            const laneTasks = filteredTasks.filter((task) => laneFor(task) === lane.key);
            const LaneIcon = lane.icon;
            return (
              <section key={lane.key} className={`tk-lane tone-${lane.tone}`} aria-label={`${lane.label} tasks`}>
                <header><span className="tk-lane-icon"><LaneIcon size={15} /></span><h2>{lane.label}</h2><span className="tk-lane-count">{laneTasks.length}</span></header>
                {laneTasks.length === 0 ? <p className="tk-lane-empty">Nothing here.</p> : (
                  <ul>
                    {laneTasks.map((task) => {
                      const due = dueTone(task);
                      const assignee = nameOf(task.assigned_to, task.assigned_to_name);
                      return (
                        <li key={task.task_id || task.id} className={`tk-card ${task.is_active ? '' : 'is-inactive'} ${due.tone === 'bad' ? 'is-late' : ''}`}>
                          <div className="tk-card-top">
                            <span className={`tk-due tone-${due.tone}`}><CalendarDays size={12} /> {due.label}</span>
                            <StatusChip tone={priorityTone[task.priority] || 'muted'} label={task.priority ? task.priority[0].toUpperCase() + task.priority.slice(1) : '—'} />
                          </div>
                          <h3>{task.title}</h3>
                          {task.description && <p className="tk-desc">{task.description}</p>}
                          <div className="tk-people">
                            <Avatar name={assignee || '?'} />
                            <div><b>{assignee || 'Unassigned'}</b><small>by {nameOf(task.created_by, task.created_by_name) || '—'}{task.start_date ? ` · starts ${dateLabel(task.start_date)}` : ''}</small></div>
                            {!task.is_active && <span className="tk-inactive">Inactive</span>}
                          </div>
                          {reviewNotes(task)}
                          {taskActions(task, true)}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </section>
      ) : (
        <section className="ui-card ui-card--flush tk-list">
          <div className="ui-table-wrap">
            <table className="ui-table tk-table">
              <thead><tr><th>Task</th><th>Assigned To</th><th>Created By</th><th>Start</th><th>Due</th><th>Priority</th><th>Status</th><th>Review</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {paginatedTasks.map((task) => {
                  const due = dueTone(task);
                  return (
                    <tr key={task.task_id || task.id} className={task.is_active ? '' : 'is-inactive'}>
                      <td><b className="tk-cell-title">{task.title}</b><small className="tk-cell-desc">{task.description || '—'}</small></td>
                      <td><div className="tk-cell-person"><Avatar name={nameOf(task.assigned_to, task.assigned_to_name) || '?'} /><b>{nameOf(task.assigned_to, task.assigned_to_name) || '—'}</b></div></td>
                      <td>{nameOf(task.created_by, task.created_by_name) || '—'}</td>
                      <td className="tk-nowrap">{dateLabel(task.start_date)}</td>
                      <td><span className={`tk-due tone-${due.tone}`}>{dateKey(task.due_at) ? (due.tone === 'bad' ? `${dateLabel(task.due_at)} · Overdue` : dateLabel(task.due_at)) : '—'}</span></td>
                      <td><StatusChip tone={priorityTone[task.priority] || 'muted'} label={task.priority ? task.priority[0].toUpperCase() + task.priority.slice(1) : '—'} /></td>
                      <td><StatusChip tone={task.status === 'completed' ? 'ok' : task.status === 'in_progress' ? 'warn' : 'info'} label={readable(task.status)} dot /></td>
                      <td className="tk-review-cell">{reviewNotes(task) || '—'}</td>
                      <td>{taskActions(task)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="tk-pages" aria-label="Task pages">
            <span>Page {activePage} of {pageCount} · {filteredTasks.length} task{filteredTasks.length === 1 ? '' : 's'}</span>
            <div>
              <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={activePage <= 1}>Previous</button>
              {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={activePage === number ? 'page' : undefined} onClick={() => setCurrentPage(number)} className={`ui-btn ui-btn--sm ${activePage === number ? 'ui-btn--secondary' : 'ui-btn--ghost'}`}>{number}</button>)}
              <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))} disabled={activePage >= pageCount}>Next</button>
            </div>
          </div>
        </section>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Task' : 'Add a Task'}
        subtitle="Task details"
        footer={<>
          <button className="ui-btn ui-btn--ghost" type="button" onClick={() => setModalOpen(false)}>Cancel</button>
          <button className="ui-btn ui-btn--primary" type="submit" form="tk-form" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Create Task'}</button>
        </>}
      >
        <form id="tk-form" className="tk-form" onSubmit={submit}>
          <label className="ui-field tk-span"><span>Task Title</span><select className="ui-select" name="taskCategoryId" value={form.taskCategoryId || (editingId && form.title ? '__legacy__' : '')} onChange={updateTaskCategory} required><option value="">Select a task category</option>{editingId && form.title && !form.taskCategoryId && <option value="__legacy__">Keep current title: {form.title}</option>}{taskCategories.filter((category) => category.is_active !== false || category.id === form.taskCategoryId || category.task_category_id === form.taskCategoryId).map((category) => <option key={category.id || category.task_category_id} value={category.id || category.task_category_id}>{category.name}</option>)}</select></label>
          <label className="ui-field tk-span"><span>Description</span><textarea className="ui-input tk-textarea" name="description" value={form.description} onChange={updateField} rows="3" placeholder="Add details about this task" /></label>
          <label className="ui-field"><span>Assigned To</span><select className="ui-select" name="assignedTo" value={form.assignedTo} onChange={updateField} required>{assigneeUsers.map((item) => <option key={item.id || item.user_id} value={item.id || item.user_id}>{item.name || item.user_name}</option>)}</select></label>
          <label className="ui-field"><span>Created By</span><input className="ui-input" value={editingId ? (tasks.find((task) => (task.task_id || task.id) === editingId)?.created_by_name || user?.user_name || user?.name || user?.email || 'Current user') : (user?.user_name || user?.name || user?.email || 'Current user')} readOnly /></label>
          <label className="ui-field"><span>Start Date</span><input className="ui-input" type="date" name="startDate" value={form.startDate} onChange={updateField} /></label>
          <label className="ui-field"><span>Due Date</span><input className="ui-input" type="date" name="dueAt" value={form.dueAt} onChange={updateField} /></label>
          <div className="ui-field tk-span">
            <span id="tk-priority-label">Priority</span>
            <div className="tk-priority-pick" role="radiogroup" aria-labelledby="tk-priority-label">
              {['low', 'medium', 'high'].map((level) => (
                <label key={level} className={`tk-priority-opt tone-${priorityTone[level]} ${form.priority === level ? 'is-on' : ''}`}>
                  <input type="radio" name="priority" value={level} checked={form.priority === level} onChange={updateField} />
                  {level[0].toUpperCase() + level.slice(1)}
                </label>
              ))}
            </div>
          </div>
          {editingId && <label className="ui-field tk-span"><span>Status</span><select className="ui-select" name="status" value={form.status} onChange={updateField}><option value="open">Open</option><option value="in_progress">In Progress</option><option value="completed">Completed</option></select></label>}
        </form>
      </Modal>

      <Modal
        open={Boolean(responseDialog)}
        onClose={() => setResponseDialog(null)}
        title={responseTitle || ''}
        subtitle={responseDialog?.task?.title}
        footer={<>
          <button className="ui-btn ui-btn--ghost" type="button" onClick={() => setResponseDialog(null)}>Cancel</button>
          <button className="ui-btn ui-btn--primary" type="button" disabled={saving || (needsReason && !responseReason.trim())} onClick={submitResponse}>Submit</button>
        </>}
      >
        {needsReason ? (
          <label className="ui-field"><span>{responseDialog.action === 'decline' ? 'Reason for declining' : 'Reason for delay'}</span><textarea className="ui-input tk-textarea" rows="4" value={responseReason} onChange={(event) => setResponseReason(event.target.value)} placeholder="Add a note for the manager to review" /></label>
        ) : (
          <p className="tk-confirm">{responseDialog?.action === 'accept' ? 'You will own this task and your manager will see it as accepted.' : 'The task will move to Completed.'}</p>
        )}
      </Modal>
    </div>
  );
}
