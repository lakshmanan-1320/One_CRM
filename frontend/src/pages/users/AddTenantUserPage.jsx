import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Filter, GitBranch, Mail, Pencil, Phone, RotateCcw, Search, ShieldCheck, Trash2, UserCheck, UserPlus, Users, UserX } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusChip } from '../../components/ui/StatusChip';
import { Avatar } from '../../components/ui/Avatar';
import { Modal } from '../../components/ui/Modal';
import './AddTenantUserPage.css';

const initialForm = { name: '', email: '', mobile: '', roleId: '', reportsToUserId: '', password: '' };
const initialFilters = { search: '', role: '', status: '' };

export default function AddTenantUserPage() {
  const location = useLocation();
  const [roles, setRoles] = useState([]);
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [editingUserId, setEditingUserId] = useState(null);
  const [page, setPage] = useState(1);
  const [filterDraft, setFilterDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const [drawerUserId, setDrawerUserId] = useState(null);

  const visibleUsers = useMemo(() => users.filter((item) => !item.is_client_admin), [users]);
  const filteredUsers = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return visibleUsers.filter((item) => {
      const matchesSearch = !query || [item.name, item.email, item.mobile].some((value) => String(value || '').toLowerCase().includes(query));
      return matchesSearch
        && (!filters.role || String(item.role_id) === filters.role)
        && (!filters.status || item.status === filters.status);
    });
  }, [visibleUsers, filters]);
  const userMetrics = useMemo(() => ({
    total: visibleUsers.length,
    active: visibleUsers.filter((item) => item.status === 'active').length,
    inactive: visibleUsers.filter((item) => item.status !== 'active').length,
    roles: new Set(visibleUsers.map((item) => item.role_id).filter(Boolean)).size,
  }), [visibleUsers]);
  const pageCount = Math.max(1, Math.ceil(filteredUsers.length / 10));
  const pageUsers = filteredUsers.slice((page - 1) * 10, page * 10);
  const selectedRoleLevel = Number(roles.find((role) => role.id === form.roleId)?.hierarchy_level || 0);
  const eligibleReportingUsers = users.filter((user) => (
    user.id !== editingUserId
    && selectedRoleLevel > 0
    && Number(user.hierarchy_level) > 0
    && Number(user.hierarchy_level) < selectedRoleLevel
  ));
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);
  useEffect(() => { setPage(1); }, [filters]);

  useEffect(() => { setModalOpen(false); }, [location.pathname]);

  const refreshUsers = async () => {
    const { data } = await axiosClient.get('/users');
    setUsers(data?.data || []);
  };

  useEffect(() => {
    Promise.all([axiosClient.get('/users/roles'), axiosClient.get('/users')])
      .then(([roleResponse, userResponse]) => {
        setRoles(roleResponse.data?.data || []);
        setUsers(userResponse.data?.data || []);
      })
      .catch((error) => toast.error(error.response?.data?.error?.message || 'Unable to load user setup data.'))
      .finally(() => setLoadingUsers(false));
  }, []);

  const update = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({
      ...current,
      [name]: value,
      ...(name === 'roleId' ? { reportsToUserId: '' } : {}),
    }));
  };
  const updateFilterDraft = (event) => setFilterDraft((current) => ({ ...current, [event.target.name]: event.target.value }));
  const resetFilters = () => { setFilterDraft(initialFilters); setFilters(initialFilters); };
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    const wasEditing = Boolean(editingUserId);
    try {
      const payload = {
        ...form,
        email: form.email.trim().toLowerCase(),
        reportsToUserId: form.reportsToUserId || undefined,
        password: form.password || undefined,
      };
      if (editingUserId) {
        await axiosClient.put(`/users/${editingUserId}`, payload);
      } else {
        await axiosClient.post('/users', payload);
      }
      setModalOpen(false);
      setEditingUserId(null);
      setForm(initialForm);
      await refreshUsers();
      toast.success(wasEditing ? 'User updated successfully.' : 'User added successfully. Access follows the selected role.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || (wasEditing ? 'Unable to update user.' : 'Unable to add user.'));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (user) => {
    const status = user.status === 'active' ? 'suspended' : 'active';
    try {
      await axiosClient.patch(`/users/${user.id}/status`, { status });
      toast.success('User status updated.');
      await refreshUsers();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to update user status.');
    }
  };

  const startEdit = (user) => {
    setEditingUserId(user.id);
    setForm({ name: user.name, email: user.email, mobile: user.mobile || '', roleId: user.role_id, reportsToUserId: user.reports_to_user_id || '', password: '' });
    setModalOpen(true);
  };

  const openAddModal = async () => {
    setEditingUserId(null);
    setForm(initialForm);
    setModalOpen(true);
    try {
      const response = await axiosClient.get('/users/roles');
      setRoles(response.data?.data || []);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to refresh role options.');
    }
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingUserId(null);
    setForm(initialForm);
  };

  const deleteUser = async (user) => {
    if (!window.confirm(`Delete ${user.name}? This removes their account and may clear related ownership or activity records.`)) return;
    try {
      await axiosClient.delete(`/users/${user.id}`);
      toast.success('User deleted.');
      await refreshUsers();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to delete user.');
    }
  };


  const roleCounts = useMemo(() => {
    const counts = new Map();
    visibleUsers.forEach((item) => { if (item.role_id) counts.set(item.role_id, (counts.get(item.role_id) || 0) + 1); });
    return roles.filter((role) => counts.has(role.id)).map((role) => ({ ...role, count: counts.get(role.id) })).sort((a, b) => Number(a.hierarchy_level || 99) - Number(b.hierarchy_level || 99));
  }, [roles, visibleUsers]);
  const pickRole = (roleId) => { const next = { ...filters, role: filters.role === roleId ? '' : roleId }; setFilterDraft(next); setFilters(next); };
  const statusLabel = (status) => (status === 'active' ? 'Active' : status === 'suspended' ? 'Inactive' : status || '—');
  const activePct = userMetrics.total ? Math.round((userMetrics.active / userMetrics.total) * 100) : 0;
  const drawerUser = users.find((item) => item.id === drawerUserId);
  const directReports = drawerUser ? users.filter((item) => item.reports_to_user_id === drawerUser.id) : [];

  return <div className="ui-page tu-page">
    <PageHeader
      crumbs={['User Management', 'All Users']}
      title="All Users"
      subtitle="Manage workspace accounts. Access is configured in Access Policies."
      icon={Users}
      variant="split"
      context={<div className="tu-pulse">
        <div><small>Total users</small><b>{userMetrics.total}</b></div>
        <div className="tu-meter" aria-label={`${activePct}% active`}><span><i style={{ width: `${activePct}%` }} /></span><small><b>{userMetrics.active}</b> active · <b>{userMetrics.inactive}</b> inactive</small></div>
        <div><small>Roles in use</small><b>{userMetrics.roles}</b></div>
      </div>}
      actions={<>
        <Link className="ui-btn ui-btn--secondary" to="/module/users/access-policies"><ShieldCheck size={15} /> Access Policies</Link>
        <button className="ui-btn ui-btn--primary" type="button" onClick={openAddModal}><UserPlus size={15} /> Add User</button>
      </>}
    />

    {roleCounts.length > 0 && <nav className="tu-roles" aria-label="Filter by role">
      <button type="button" className={!filters.role ? 'is-on' : ''} aria-pressed={!filters.role} onClick={() => pickRole('')}><span>Everyone</span><b>{visibleUsers.length}</b></button>
      {roleCounts.map((role) => <button key={role.id} type="button" className={filters.role === role.id ? 'is-on' : ''} aria-pressed={filters.role === role.id} onClick={() => pickRole(role.id)}>
        <em>L{role.hierarchy_level || '–'}</em><span>{role.name}</span><b>{role.count}</b>
      </button>)}
    </nav>}

    <section className="ui-card tu-filters" aria-label="Filter users">
      <label className="ui-search tu-search"><Search size={15} /><input name="search" value={filterDraft.search} onChange={updateFilterDraft} onKeyDown={(event) => { if (event.key === 'Enter') setFilters({ ...filterDraft }); }} placeholder="Search name, email, or mobile" aria-label="Search users" /></label>
      <select className="ui-select" name="role" value={filterDraft.role} onChange={updateFilterDraft} aria-label="Filter by role"><option value="">All Roles</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select>
      <select className="ui-select" name="status" value={filterDraft.status} onChange={updateFilterDraft} aria-label="Filter by status"><option value="">All Status</option><option value="active">Active</option><option value="suspended">Inactive</option></select>
      <button className="ui-btn ui-btn--primary" type="button" onClick={() => setFilters({ ...filterDraft })}><Filter size={15} /> Filter</button>
      <button className="ui-btn ui-btn--ghost" type="button" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
    </section>

    <section className="ui-card ui-card--flush tu-list">
      {loadingUsers ? <div className="tu-empty">Loading users...</div> : pageUsers.length === 0 ? <div className="tu-empty"><Users size={26} /><strong>{visibleUsers.length ? 'No users match these filters.' : 'No data available.'}</strong></div> : (
        <div className="ui-table-wrap"><table className="ui-table tu-table">
          <thead><tr><th>Name</th><th>Role</th><th>Reports to</th><th>Status</th><th aria-label="Actions" /></tr></thead>
          <tbody>{pageUsers.map((user) => <tr key={user.id} className={drawerUserId === user.id ? 'is-open' : ''}>
            <td><button type="button" className="tu-person" onClick={() => setDrawerUserId(user.id)} title="View user details">
              <Avatar name={user.name} /><div><b>{user.name}</b><small>{user.email}</small></div>
            </button></td>
            <td><div className="tu-role"><em>L{user.hierarchy_level ?? '–'}</em><b>{user.role_name || '—'}</b></div></td>
            <td>{user.reports_to_name ? <div className="tu-boss"><Avatar name={user.reports_to_name} /><b>{user.reports_to_name}</b></div> : <b className="tu-dim">—</b>}</td>
            <td><button type="button" className={`tu-status ${user.status === 'active' ? 'is-on' : ''}`} onClick={() => toggleStatus(user)} aria-label={`Change ${user.name} status`} title="Click to change status"><i />{statusLabel(user.status)}</button></td>
            <td><div className="tu-actions">
              <button className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" type="button" title="Edit user" aria-label={`Edit ${user.name}`} onClick={() => startEdit(user)}><Pencil size={15} /></button>
              <button className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm tu-danger" type="button" title="Delete user" aria-label={`Delete ${user.name}`} onClick={() => deleteUser(user)}><Trash2 size={15} /></button>
            </div></td>
          </tr>)}</tbody>
        </table></div>
      )}
      {!loadingUsers && <div className="tu-pages">
        <span>Page {page} of {pageCount} · {filteredUsers.length} user{filteredUsers.length === 1 ? '' : 's'}</span>
        <div>
          <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
          {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" className={`ui-btn ui-btn--sm ${page === number ? 'ui-btn--secondary' : 'ui-btn--ghost'}`} aria-current={page === number ? 'page' : undefined} onClick={() => setPage(number)}>{number}</button>)}
          <button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button>
        </div>
      </div>}
    </section>

    <Modal open={Boolean(drawerUser)} drawer onClose={() => setDrawerUserId(null)} title={drawerUser?.name || ''} subtitle={drawerUser?.email}
      footer={drawerUser && <>
        <button type="button" className="ui-btn ui-btn--ghost tu-danger" onClick={() => { const u = drawerUser; setDrawerUserId(null); deleteUser(u); }}><Trash2 size={15} /> Delete</button>
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => { const u = drawerUser; setDrawerUserId(null); startEdit(u); }}><Pencil size={15} /> Edit user</button>
      </>}>
      {drawerUser && <div className="tu-drawer">
        <div className="tu-drawer-hero"><Avatar name={drawerUser.name} size="lg" accent /><div><b>{drawerUser.role_name}</b><small>Level {drawerUser.hierarchy_level ?? '—'}</small></div><StatusChip tone={drawerUser.status === 'active' ? 'ok' : 'muted'} label={statusLabel(drawerUser.status)} dot /></div>
        <dl className="tu-facts">
          <div><dt><Mail size={13} /> Email</dt><dd>{drawerUser.email}</dd></div>
          <div><dt><Phone size={13} /> Mobile</dt><dd>{drawerUser.mobile || '—'}</dd></div>
          <div><dt><GitBranch size={13} /> Reports to</dt><dd>{drawerUser.reports_to_name || '—'}</dd></div>
          <div><dt><Users size={13} /> Direct reports</dt><dd>{directReports.length}</dd></div>
        </dl>
        {directReports.length > 0 && <ul className="tu-team">{directReports.map((item) => <li key={item.id}><Avatar name={item.name} /><span><b>{item.name}</b><small>{item.role_name}</small></span></li>)}</ul>}
        <button type="button" className={`ui-btn ui-btn--secondary tu-toggle`} onClick={() => toggleStatus(drawerUser)}>{drawerUser.status === 'active' ? <><UserX size={15} /> Mark inactive</> : <><UserCheck size={15} /> Mark active</>}</button>
        <p className="tu-note"><ShieldCheck size={15} /> Access is inherited from the role. Exceptions live in <Link to="/module/users/access-policies">Access Policies</Link>.</p>
      </div>}
    </Modal>

    <Modal open={modalOpen} onClose={closeModal} size="lg" title={editingUserId ? 'Edit User' : 'Add User'} subtitle="Set account details and role. Access follows the selected role."
      footer={<><button className="ui-btn ui-btn--ghost" type="button" onClick={closeModal}>Cancel</button><button className="ui-btn ui-btn--primary" type="submit" form="tu-form" disabled={saving}>{saving ? 'Saving...' : editingUserId ? 'Save Changes' : 'Add User'}</button></>}>
      <form id="tu-form" className="tu-form" onSubmit={submit}>
        <label className="ui-field"><span>Full name <i className="tu-req">*</i></span><input className="ui-input" name="name" autoComplete="name" value={form.name} onChange={update} minLength={2} placeholder="Enter full name" required /></label>
        <label className="ui-field"><span>Work email <i className="tu-req">*</i></span><input className="ui-input" name="email" type="email" autoComplete="email" value={form.email} onChange={update} placeholder="name@company.com" required /></label>
        <label className="ui-field"><span>Mobile number</span><input className="ui-input" name="mobile" type="tel" autoComplete="tel" value={form.mobile} onChange={update} placeholder="Enter mobile number" /></label>
        <label className="ui-field"><span>Role <i className="tu-req">*</i></span><select className="ui-select" name="roleId" value={form.roleId} onChange={update} required><option value="">Select a role</option>{roles.map((role) => <option key={role.id} value={role.id}>Level {role.hierarchy_level ?? '–'} · {role.name}</option>)}</select></label>
        <label className="ui-field"><span>Reports to</span><select className="ui-select" name="reportsToUserId" value={form.reportsToUserId} onChange={update} disabled={!selectedRoleLevel}><option value="">Reports to me</option>{eligibleReportingUsers.map((user) => <option key={user.id} value={user.id}>{user.name} · {user.role_name}</option>)}</select><small>{selectedRoleLevel ? 'Only users with a higher role level are shown.' : 'Select a role first to see eligible reporting managers.'}</small></label>
        <label className="ui-field"><span>Password</span><input className="ui-input" name="password" type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={update} placeholder={editingUserId ? 'Leave blank to keep current password' : 'Leave blank to send an invitation'} /><small>{editingUserId ? 'Leave blank to keep the current password.' : 'Leave blank to create an invitation.'}</small></label>
        <p className="tu-note tu-span"><ShieldCheck size={15} /> Access is inherited from the selected role. Manage role access or user-specific exceptions in <Link to="/module/users/access-policies">Access Policies</Link>.</p>
      </form>
    </Modal>
  </div>;
}
