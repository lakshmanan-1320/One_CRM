import React, { useEffect, useState } from 'react';
import { Pencil, Plus, X, Building2, Sliders, Shield, UserCheck, GitFork, Users, Eye, EyeOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';

const emptyForm = {
  name: '',
  email: '',
  password: '',
  role: 'employee',
  reports_to_id: '',
  department_id: '',
  max_workload: 5,
  is_eligible_for_assignment: true,
};

export default function CreateUser() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [usersRes, rolesRes, deptsRes] = await Promise.all([
        axiosClient.get('/platform/users'),
        axiosClient.get('/platform/roles'),
        axiosClient.get('/platform/departments?includeInactive=false'),
      ]);
      setUsers(usersRes.data?.data || []);
      setRoles(rolesRes.data?.data || []);
      setDepartments(deptsRes.data?.data || []);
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
    const existingDept = Array.isArray(user.departments) && user.departments.length > 0 ? user.departments[0] : null;
    setForm({
      name: user.platform_user_name,
      email: user.platform_user_email,
      password: '',
      role: user.role,
      reports_to_id: user.reports_to_id || '',
      department_id: existingDept?.department_id || '',
      max_workload: existingDept?.max_workload || 5,
      is_eligible_for_assignment: existingDept ? existingDept.is_eligible !== false : true,
    });
    setOpen(true);
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.role || (!editing && form.password.length < 8)) {
      return toast.error(editing ? 'Enter name, email and role.' : 'Password must be at least 8 characters.');
    }

    const workloadNum = parseInt(form.max_workload, 10);
    if (form.department_id && (isNaN(workloadNum) || workloadNum < 1 || workloadNum > 100)) {
      return toast.error('Workload capacity must be between 1 and 100.');
    }

    setSaving(true);
    const payload = {
      ...form,
      name: form.name.trim(),
      email: form.email.trim().toLowerCase(),
      reports_to_id: form.reports_to_id || null,
      max_workload: workloadNum || 5,
    };

    if (!payload.department_id) {
      delete payload.department_id;
      delete payload.max_workload;
      delete payload.is_eligible_for_assignment;
    }

    if (editing && !payload.password) delete payload.password;

    try {
      if (editing) await axiosClient.put('/platform/users/' + editing.platform_user_id, payload);
      else await axiosClient.post('/platform/users', payload);
      toast.success(editing ? 'User updated successfully.' : 'User created and configured successfully.');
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

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#0f172a' }}>Platform Users</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5, color: '#64748b' }}>
            Manage Super Admin platform users, portal roles, and department ticket assignments.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link
            to="/platform/users/hierarchy"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '8px 14px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#0f172a',
              textDecoration: 'none',
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            <GitFork size={16} color="#2563eb" />
            <span>Organization Hierarchy</span>
          </Link>
          <button
            className="primary"
            onClick={() => { setEditing(null); setForm(emptyForm); setOpen(true); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={17} /> Add User
          </button>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden', border: '1px solid #e2e8f0', borderRadius: 12 }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: 12, textTransform: 'uppercase', color: '#64748b', letterSpacing: '0.05em' }}>
                <th style={{ padding: '14px 18px' }}>User</th>
                <th>Email</th>
                <th>Portal Role</th>
                <th>Reports To</th>
                <th>Department Assignment</th>
                <th>Status</th>
                <th>Created</th>
                <th style={{ padding: '14px 18px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8" className="muted" style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>
                    Loading platform users...
                  </td>
                </tr>
              ) : users.length ? (
                users.map((user) => {
                  const userDepts = Array.isArray(user.departments) ? user.departments : [];
                  return (
                    <tr key={user.platform_user_id} style={{ borderTop: '1px solid #f1f5f9', fontSize: 13.5 }}>
                      <td style={{ padding: '14px 18px', fontWeight: 600, color: '#0f172a' }}>
                        {user.platform_user_name}
                      </td>
                      <td style={{ color: '#475569' }}>{user.platform_user_email}</td>
                      <td>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          padding: '3px 8px',
                          borderRadius: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          background: user.role === 'super_admin' ? '#fdf2f8' : '#f1f5f9',
                          color: user.role === 'super_admin' ? '#be185d' : '#334155',
                          border: user.role === 'super_admin' ? '1px solid #fbcfe8' : '1px solid #e2e8f0',
                        }}>
                          {user.role_name || user.role}
                        </span>
                      </td>
                      <td>
                        {user.reports_to_name ? (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            padding: '3px 8px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 600,
                            background: '#f8fafc',
                            color: '#334155',
                            border: '1px solid #e2e8f0',
                          }}>
                            <UserCheck size={12} color="#2563eb" />
                            <span>{user.reports_to_name}</span>
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: 12, fontStyle: 'italic' }}>
                            Top Level
                          </span>
                        )}
                      </td>
                      <td>
                        {userDepts.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {userDepts.map((d) => (
                              <span
                                key={d.department_id}
                                title={`Max Workload: ${d.max_workload} tickets | Automatic Assignment: ${d.is_eligible ? 'Enabled' : 'Disabled'}`}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 5,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  padding: '3px 9px',
                                  borderRadius: 6,
                                  background: '#eff6ff',
                                  color: '#1d4ed8',
                                  border: '1px solid #bfdbfe',
                                }}
                              >
                                <Building2 size={11} />
                                <span>{d.department_name}</span>
                                <span style={{ color: '#60a5fa', fontWeight: 500, fontSize: 11 }}>
                                  ({d.max_workload} cap)
                                </span>
                                {d.is_eligible && (
                                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#22c55e' }} title="Eligible for automatic ticket assignment" />
                                )}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: 12.5 }}>Unassigned</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => toggleStatus(user)}
                          style={{
                            border: 'none',
                            background: user.platform_user_status === 'active' ? '#dcfce7' : '#f1f5f9',
                            color: user.platform_user_status === 'active' ? '#15803d' : '#64748b',
                            padding: '3px 9px',
                            borderRadius: 12,
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: 'pointer',
                          }}
                        >
                          {user.platform_user_status === 'active' ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td style={{ color: '#64748b', fontSize: 12.5 }}>
                        {user.created_at ? new Date(user.created_at).toLocaleDateString() : '—'}
                      </td>
                      <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                        <button
                          type="button"
                          title="Edit user"
                          aria-label={'Edit ' + user.platform_user_name}
                          onClick={() => startEdit(user)}
                          style={{
                            padding: '6px 8px',
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#475569',
                            cursor: 'pointer',
                          }}
                        >
                          <Pencil size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="7" className="muted" style={{ padding: 36, textAlign: 'center' }}>
                    No platform users found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {open && (
        <div
          role="presentation"
          onMouseDown={(e) => e.target === e.currentTarget && close()}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 40,
            display: 'grid',
            placeItems: 'center',
            padding: 20,
            background: 'rgba(13,18,28,.6)',
            backdropFilter: 'blur(3px)',
          }}
        >
          <form
            onSubmit={save}
            className="card"
            style={{
              width: 'min(100%, 560px)',
              padding: 28,
              borderRadius: 14,
              background: '#ffffff',
              boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #f1f5f9', paddingBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0f172a' }}>
                  {editing ? 'Edit Platform User' : 'Add Platform User'}
                </h2>
                <p style={{ margin: '3px 0 0', fontSize: 13, color: '#64748b' }}>
                  Configure user credentials, portal role, and department assignment settings.
                </p>
              </div>
              <button
                type="button"
                onClick={close}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'grid', gap: 14, marginTop: 18 }}>
              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 600, color: '#334155' }}>
                Full Name
                <input
                  required
                  placeholder="e.g. Alex Morgan"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  style={{ height: 38, borderRadius: 8, border: '1px solid #cbd5e1', padding: '0 12px', fontSize: 13.5 }}
                />
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 600, color: '#334155' }}>
                Email Address
                <input
                  required
                  type="email"
                  placeholder="name@crmplatform.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  style={{ height: 38, borderRadius: 8, border: '1px solid #cbd5e1', padding: '0 12px', fontSize: 13.5 }}
                />
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 600, color: '#334155' }}>
                {editing ? 'New Password (leave blank to keep current)' : 'Password (min. 8 characters)'}
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <input
                    required={!editing}
                    minLength="8"
                    type={showPassword ? 'text' : 'password'}
                    placeholder={editing ? '••••••••' : 'Enter strong password'}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    style={{ height: 38, width: '100%', borderRadius: 8, border: '1px solid #cbd5e1', padding: '0 38px 0 12px', fontSize: 13.5 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    style={{
                      position: 'absolute',
                      right: 10,
                      border: 'none',
                      background: 'transparent',
                      color: '#64748b',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 600, color: '#334155' }}>
                Platform Portal Role
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  style={{ height: 38, borderRadius: 8, border: '1px solid #cbd5e1', padding: '0 12px', fontSize: 13.5, background: '#ffffff' }}
                >
                  {roles.map((role) => (
                    <option key={role.role_code} value={role.role_code}>
                      {role.role_name}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 600, color: '#334155' }}>
                Reports To (Reporting Manager)
                <select
                  value={form.reports_to_id || ''}
                  onChange={(e) => setForm({ ...form, reports_to_id: e.target.value })}
                  style={{ height: 38, borderRadius: 8, border: '1px solid #cbd5e1', padding: '0 12px', fontSize: 13.5, background: '#ffffff' }}
                >
                  <option value="">— None (Top-Level Executive / No Direct Manager) —</option>
                  {users
                    .filter((u) => !editing || u.platform_user_id !== editing.platform_user_id)
                    .map((u) => (
                      <option key={u.platform_user_id} value={u.platform_user_id}>
                        {u.platform_user_name} ({u.role_name || u.role})
                      </option>
                    ))}
                </select>
                <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 400 }}>
                  Defines the company hierarchy tree and reporting line.
                </span>
              </label>

              {/* Department Assignment Section */}
              <div style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                padding: '14px 16px',
                marginTop: 4,
                display: 'grid',
                gap: 12,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1e293b', fontWeight: 700, fontSize: 13.5 }}>
                  <Building2 size={16} color="#f26b38" />
                  <span>Department Assignment</span>
                </div>

                {form.role === 'super_admin' ? (
                  <div style={{ fontSize: '13px', color: '#64748b', fontStyle: 'italic', padding: '4px 0' }}>
                    Super Admins possess root platform privileges and are not assigned to operational ticket queues.
                  </div>
                ) : (
                  <>
                    <label style={{ display: 'grid', gap: 5, fontSize: 13, fontWeight: 600, color: '#475569' }}>
                      Assign to Department
                      <select
                        value={form.department_id}
                        onChange={(e) => setForm({ ...form, department_id: e.target.value })}
                        style={{ height: 38, borderRadius: 8, border: '1px solid #cbd5e1', padding: '0 12px', fontSize: 13.5, background: '#ffffff' }}
                      >
                        <option value="">— None (Do not assign to ticket queue) —</option>
                        {departments.map((dept) => (
                          <option key={dept.department_id} value={dept.department_id}>
                            {dept.department_name} ({dept.department_code})
                          </option>
                        ))}
                      </select>
                    </label>

                    {form.department_id && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, paddingTop: 6 }}>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12.5, fontWeight: 600, color: '#475569' }}>
                          Max Workload Capacity
                          <input
                            type="number"
                            min="1"
                            max="100"
                            value={form.max_workload}
                            onChange={(e) => setForm({ ...form, max_workload: e.target.value })}
                            style={{ height: 36, borderRadius: 8, border: '1px solid #cbd5e1', padding: '0 10px', fontSize: 13.5 }}
                          />
                          <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 400 }}>
                            Active open tickets limit
                          </span>
                        </label>

                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600, color: '#475569', marginTop: 18, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={form.is_eligible_for_assignment}
                            onChange={(e) => setForm({ ...form, is_eligible_for_assignment: e.target.checked })}
                            style={{ width: 16, height: 16, cursor: 'pointer', accentColor: '#2563eb' }}
                          />
                          <span>Eligible for automatic ticket assignment</span>
                        </label>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22, borderTop: '1px solid #f1f5f9', paddingTop: 16 }}>
              <button
                type="button"
                onClick={close}
                style={{ padding: '8px 16px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#ffffff', cursor: 'pointer', fontSize: 13.5, fontWeight: 600 }}
              >
                Cancel
              </button>
              <button
                className="primary"
                disabled={saving}
                style={{ padding: '8px 20px', borderRadius: 8, cursor: 'pointer', fontSize: 13.5, fontWeight: 600 }}
              >
                {saving ? 'Saving...' : editing ? 'Update User' : 'Create User'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}