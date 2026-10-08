import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import axiosClient from '../../api/axiosClient';

export default function TenantUsersPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const load = () => axiosClient.get('/users').then(({ data }) => setUsers(data?.data || []))
    .catch((error) => toast.error(error.response?.data?.error?.message || 'Unable to load users.'))
    .finally(() => setLoading(false));
  useEffect(() => { load(); }, []);
  const toggleStatus = async (user) => {
    const status = user.status === 'active' ? 'suspended' : 'active';
    try { await axiosClient.patch(`/users/${user.id}/status`, { status }); toast.success('User status updated.'); load(); }
    catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to update user status.'); }
  };
  return <>
    <section className="page-head"><div><span className="eyebrow">USER MANAGEMENT</span><h1>All Users</h1><p>View and manage users in your client workspace.</p></div></section>
    <div className="card table-card"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Reports to</th><th>Status</th><th>Action</th></tr></thead><tbody>
      {loading ? <tr><td colSpan="6" className="empty">Loading users…</td></tr> : users.length === 0 ? <tr><td colSpan="6" className="empty">No users found.</td></tr> : users.map((user) => <tr key={user.id}><td><b>{user.name}</b></td><td>{user.email}</td><td>{user.role_name} · Level {user.hierarchy_level}</td><td>{user.reports_to_name || '—'}</td><td>{user.status}</td><td><button className="ghost" onClick={() => toggleStatus(user)}>{user.status === 'active' ? 'Suspend' : 'Activate'}</button></td></tr>)}
    </tbody></table></div>
  </>;
}
