import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Filter, Pencil, RotateCcw, Search, ShieldCheck, Trash2, UserCheck, Users, UserX, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';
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

  return <>
    <section className="page-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16 }}>
      <div><span className="eyebrow">USER MANAGEMENT</span><h1>All Users</h1><p>Manage workspace accounts. Access is configured in Access Policies.</p></div>
      <div className="tenant-user-head-actions"><Link className="tenant-user-policy-link" to="/module/users/access-policies">Access Policies</Link><button className="primary" type="button" onClick={openAddModal}>Add User</button></div>
    </section>
    <section className="tenant-user-metrics" aria-label="User summary">
      <article className="tenant-user-metric-card"><span className="tenant-user-metric-icon blue"><Users size={19} /></span><div><strong>{userMetrics.total}</strong><span>Total Users</span></div></article>
      <article className="tenant-user-metric-card"><span className="tenant-user-metric-icon green"><UserCheck size={19} /></span><div><strong>{userMetrics.active}</strong><span>Active Users</span></div></article>
      <article className="tenant-user-metric-card"><span className="tenant-user-metric-icon amber"><UserX size={19} /></span><div><strong>{userMetrics.inactive}</strong><span>Inactive Users</span></div></article>
      <article className="tenant-user-metric-card"><span className="tenant-user-metric-icon violet"><ShieldCheck size={19} /></span><div><strong>{userMetrics.roles}</strong><span>Roles</span></div></article>
    </section>
    <section className="tenant-user-filters" aria-label="Filter users">
      <label className="tenant-user-search"><Search size={17} /><input name="search" value={filterDraft.search} onChange={updateFilterDraft} placeholder="Search name, email, or mobile" aria-label="Search users" /></label>
      <select name="role" value={filterDraft.role} onChange={updateFilterDraft} aria-label="Filter by role"><option value="">All Roles</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select>
      <select name="status" value={filterDraft.status} onChange={updateFilterDraft} aria-label="Filter by status"><option value="">All Status</option><option value="active">Active</option><option value="suspended">Inactive</option></select>
      <button className="tenant-user-filter-apply" type="button" onClick={() => setFilters({ ...filterDraft })}><Filter size={15} /> Filter</button>
      <button className="tenant-user-filter-reset" type="button" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
    </section>
    <div className="card table-card"><div style={{ overflowX: 'auto' }}><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Reports to</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      {loadingUsers ? <tr><td colSpan="6" className="empty">Loading users...</td></tr> : pageUsers.length === 0 ? <tr><td colSpan="6" className="empty">{visibleUsers.length ? 'No users match these filters.' : 'No data available.'}</td></tr> : pageUsers.map((user) => <tr key={user.id}><td><b>{user.name}</b></td><td>{user.email}</td><td>{user.role_name} · Level {user.hierarchy_level}</td><td>{user.reports_to_name || '—'}</td><td><button className="ghost" type="button" onClick={() => toggleStatus(user)} aria-label={`Change ${user.name} status`} title="Click to change status">{user.status === 'active' ? 'Active' : user.status === 'suspended' ? 'Inactive' : user.status}</button></td><td style={{ whiteSpace: 'nowrap' }}><button className="ghost" type="button" title="Edit user" aria-label={`Edit ${user.name}`} onClick={() => startEdit(user)}><Pencil size={17} /></button><button className="ghost" type="button" title="Delete user" aria-label={`Delete ${user.name}`} onClick={() => deleteUser(user)} style={{ marginLeft: 6, color: '#dc2626' }}><Trash2 size={17} /></button></td></tr>)}
    </tbody></table></div>
    {!loadingUsers && <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6, padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
      <span className="muted" style={{ marginRight: 8 }}>Page {page} of {pageCount}</span>
      <button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
      {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={page === number ? 'page' : undefined} onClick={() => setPage(number)} style={page === number ? { fontWeight: 700, color: '#2563eb' } : undefined}>{number}</button>)}
      <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button>
    </div>}</div>
    {modalOpen && <div className="tenant-user-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}>
    <form className="card tenant-user-modal" role="dialog" aria-modal="true" aria-labelledby="tenant-user-modal-title" onSubmit={submit}>
      <header className="tenant-user-modal-header">
        <div><span className="eyebrow">USER MANAGEMENT</span><h2 id="tenant-user-modal-title">{editingUserId ? 'Edit User' : 'Add User'}</h2><p>Set account details and role. Access follows the selected role.</p></div>
        <button className="tenant-user-close" type="button" onClick={closeModal} aria-label="Close"><X size={19} /></button>
      </header>
      <div className="tenant-user-modal-content">
        <section className="tenant-user-details">
          <div className="tenant-user-section-heading"><h3>Account details</h3><span>Required fields are marked *</span></div>
          <div className="tenant-user-details-grid">
            <label className="tenant-user-field">Full name <span className="required-mark">*</span><input name="name" autoComplete="name" value={form.name} onChange={update} minLength={2} placeholder="Enter full name" required /></label>
            <label className="tenant-user-field">Work email <span className="required-mark">*</span><input name="email" type="email" autoComplete="email" value={form.email} onChange={update} placeholder="name@company.com" required /></label>
            <label className="tenant-user-field">Mobile number<input name="mobile" type="tel" autoComplete="tel" value={form.mobile} onChange={update} placeholder="Enter mobile number" /></label>
            <label className="tenant-user-field">Role <span className="required-mark">*</span><select name="roleId" value={form.roleId} onChange={update} required><option value="">Select a role</option>{roles.map((role) => <option key={role.id} value={role.id}>Level {role.hierarchy_level} · {role.name}</option>)}</select></label>
            <label className="tenant-user-field">Reports to<select name="reportsToUserId" value={form.reportsToUserId} onChange={update} disabled={!selectedRoleLevel}><option value="">Reports to me</option>{eligibleReportingUsers.map((user) => <option key={user.id} value={user.id}>{user.name} · {user.role_name}</option>)}</select><small>{selectedRoleLevel ? 'Only users with a higher role level are shown.' : 'Select a role first to see eligible reporting managers.'}</small></label>
            <label className="tenant-user-field">Password<input name="password" type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={update} placeholder={editingUserId ? 'Leave blank to keep current password' : 'Leave blank to send an invitation'} /><small>{editingUserId ? 'Leave blank to keep the current password.' : 'Leave blank to create an invitation.'}</small></label>
          </div>
        </section>
        <div className="tenant-user-inherited-access"><ShieldCheck size={17} /><span>Access is inherited from the selected role. Manage role access or user-specific exceptions in <Link to="/module/users/access-policies">Access Policies</Link>.</span></div>
      </div>
      <footer className="tenant-user-modal-footer"><button className="tenant-user-cancel" type="button" onClick={closeModal}>Cancel</button><button className="primary tenant-user-save" type="submit" disabled={saving}>{saving ? 'Saving...' : editingUserId ? 'Save Changes' : 'Add User'}</button></footer>
    </form></div>}
  </>;
}
