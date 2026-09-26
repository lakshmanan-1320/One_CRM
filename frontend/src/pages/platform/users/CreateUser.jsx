import React, { useEffect, useState } from 'react';
import { Pencil, Plus, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';

const emptyForm = { name: '', email: '', password: '', role: 'employee' };

export default function CreateUser() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [usersRes, rolesRes] = await Promise.all([
        axiosClient.get('/platform/users'),
        axiosClient.get('/platform/roles'),
      ]);
      setUsers(usersRes.data?.data || []);
      setRoles(rolesRes.data?.data || []);
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to load platform users.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const close = () => {
    if (!saving) {
      setOpen(false);
      setEditing(null);
      setForm(emptyForm);
    }
  };

  const startEdit = (user) => {
    setEditing(user);
    setForm({ name: user.platform_user_name, email: user.platform_user_email, password: '', role: user.role });
    setOpen(true);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.role || (!editing && form.password.length < 8)) {
      return toast.error(editing ? 'Enter name, email and role.' : 'Password must be at least 8 characters.');
    }
    setSaving(true);
    const payload = { ...form, name: form.name.trim(), email: form.email.trim().toLowerCase() };
    if (editing && !payload.password) delete payload.password;
    try {
      if (editing) await axiosClient.put('/platform/users/' + editing.platform_user_id, payload);
      else await axiosClient.post('/platform/users', payload);
      toast.success(editing ? 'User updated successfully.' : 'User created successfully.');
      close();
      load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save user.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (user) => {
    const status = user.platform_user_status === 'active' ? 'inactive' : 'active';
    try {
      await axiosClient.patch('/platform/users/' + user.platform_user_id + '/status', { status });
      toast.success('User is now ' + status + '.');
      load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to update user status.');
    }
  };

  return <div style={{ maxWidth: 1180, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
      <div><h1 style={{ margin: 0 }}>Create User</h1><p className="muted">Create and manage Super Admin platform users.</p></div>
      <button className="primary" onClick={() => { setEditing(null); setForm(emptyForm); setOpen(true); }}><Plus size={17} /> Add User</button>
    </div>

    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ textAlign: 'left', background: '#f8fafc' }}>
          <th style={{ padding: 14 }}>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Created</th><th style={{ padding: 14 }}>Actions</th>
        </tr></thead>
        <tbody>
          {loading ? <tr><td colSpan="6" className="muted" style={{ padding: 28, textAlign: 'center' }}>Loading users...</td></tr> :
            users.length ? users.map((user) => <tr key={user.platform_user_id} style={{ borderTop: '1px solid var(--line)' }}>
              <td style={{ padding: 14, fontWeight: 600 }}>{user.platform_user_name}</td>
              <td>{user.platform_user_email}</td>
              <td>{user.role_name || user.role}</td>
              <td><button type="button" onClick={() => toggleStatus(user)} style={{ color: user.platform_user_status === 'active' ? '#15803d' : '#6b7280', fontWeight: 700 }}>{user.platform_user_status === 'active' ? 'Active' : 'Inactive'}</button></td>
              <td>{user.created_at ? new Date(user.created_at).toLocaleDateString() : '-'}</td>
              <td style={{ padding: 14 }}><button type="button" title="Edit user" aria-label={'Edit ' + user.platform_user_name} onClick={() => startEdit(user)}><Pencil size={17} /></button></td>
            </tr>) : <tr><td colSpan="6" className="muted" style={{ padding: 28, textAlign: 'center' }}>No platform users yet.</td></tr>}
        </tbody>
      </table></div>
    </div>

    {open && <div role="presentation" onMouseDown={(e) => e.target === e.currentTarget && close()} style={{ position: 'fixed', inset: 0, zIndex: 30, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(13,18,28,.55)' }}>
      <form onSubmit={save} className="card" style={{ width: 'min(100%, 540px)', padding: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 style={{ margin: 0 }}>{editing ? 'Edit User' : 'Add User'}</h2><button type="button" onClick={close}><X size={20} /></button></div>
        <div style={{ display: 'grid', gap: 14, marginTop: 20 }}>
          <label>Name<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label>{editing ? 'New password (leave blank to keep current)' : 'Password'}<input required={!editing} minLength="8" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          <label>Platform role<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>{roles.map((role) => <option key={role.role_code} value={role.role_code}>{role.role_name}</option>)}</select></label>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={saving}>{saving ? 'Saving...' : editing ? 'Update User' : 'Create User'}</button></div>
      </form>
    </div>}
  </div>;
}