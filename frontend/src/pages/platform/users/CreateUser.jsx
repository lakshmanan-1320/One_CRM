import React, { useEffect, useMemo, useState } from 'react';
<<<<<<< Updated upstream
import { Pencil, Plus, X, Building2 } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';

const emptyForm = {
  name: '',
  email: '',
  password: '',
  role: 'employee',
  department_id: '',
  max_workload: 5,
  is_eligible_for_assignment: true,
};
=======
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';

const emptyForm = { name: '', email: '', password: '', role: 'employee', selections: {} };
>>>>>>> Stashed changes

export default function CreateUser() {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
<<<<<<< Updated upstream
  const [departments, setDepartments] = useState([]);
=======
  const [hierarchy, setHierarchy] = useState([]);
  const [access, setAccess] = useState([]);
>>>>>>> Stashed changes
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [open, setOpen] = useState(false);
  const [expandedMenus, setExpandedMenus] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);

  const load = async () => {
    setLoading(true);
    try {
<<<<<<< Updated upstream
      const [usersRes, rolesRes, deptsRes] = await Promise.all([
        axiosClient.get('/platform/users'),
        axiosClient.get('/platform/roles'),
        axiosClient.get('/platform/departments?includeInactive=false'),
      ]);
      setUsers(usersRes.data?.data || []);
      setRoles(rolesRes.data?.data || []);
      setDepartments(deptsRes.data?.data || []);
=======
      const [usersRes, rolesRes, catalogRes, accessRes] = await Promise.all([
        axiosClient.get('/platform/users'),
        axiosClient.get('/platform/roles'),
        axiosClient.get('/platform/access/catalog'),
        axiosClient.get('/platform/access'),
      ]);
      setUsers(usersRes.data?.data || []);
      setRoles(rolesRes.data?.data || []);
      setHierarchy(catalogRes.data?.data || []);
      setAccess(accessRes.data?.data || []);
>>>>>>> Stashed changes
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to load platform users and access.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

<<<<<<< Updated upstream
=======
  const accessByUser = useMemo(() => access.reduce((groups, grant) => {
    (groups[grant.platform_user_id] ||= []).push(grant);
    return groups;
  }, {}), [access]);

>>>>>>> Stashed changes
  const visibleUsers = useMemo(() => users.filter((item) => {
    const roles = [item.role_code, item.role, item.role_name]
      .map((role) => String(role || '').toLowerCase().replace(/[^a-z]/g, ''));
    return !roles.includes('superadmin');
  }), [users]);
  const pageCount = Math.max(1, Math.ceil(visibleUsers.length / 10));
  const pageUsers = visibleUsers.slice((page - 1) * 10, page * 10);
  useEffect(() => { setPage((current) => Math.min(current, pageCount)); }, [pageCount]);

  const close = () => {
    if (saving) return;
    setOpen(false);
    setEditing(null);
    setForm(emptyForm);
<<<<<<< Updated upstream
=======
    setExpandedMenus({});
  };

  const startNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setExpandedMenus({});
    setOpen(true);
>>>>>>> Stashed changes
  };

  const startEdit = (user) => {
    const grants = accessByUser[user.platform_user_id] || [];
    const selections = {};
    const expanded = {};
    grants.forEach((grant) => {
      const key = `${grant.menu_key}.${grant.submenu_key}`;
      (selections[key] ||= []).push(grant.action_code);
      expanded[grant.menu_key] = true;
    });
    setEditing(user);
<<<<<<< Updated upstream
    const existingDept = Array.isArray(user.departments) && user.departments.length > 0 ? user.departments[0] : null;
=======
>>>>>>> Stashed changes
    setForm({
      name: user.platform_user_name,
      email: user.platform_user_email,
      password: '',
      role: user.role,
<<<<<<< Updated upstream
      department_id: existingDept?.department_id || '',
      max_workload: existingDept?.max_workload || 5,
      is_eligible_for_assignment: existingDept ? existingDept.is_eligible !== false : true,
    });
=======
      selections,
    });
    setExpandedMenus(expanded);
>>>>>>> Stashed changes
    setOpen(true);
  };

  const toggleMenu = (menu) => {
    const expanded = !expandedMenus[menu.key];
    setExpandedMenus((current) => ({ ...current, [menu.key]: expanded }));
    if (!expanded) setForm((current) => {
      const selections = { ...current.selections };
      menu.subItems.forEach((subItem) => delete selections[`${menu.key}.${subItem.key}`]);
      return { ...current, selections };
    });
  };

  const toggleSubmenu = (menu, subItem) => {
    const key = `${menu.key}.${subItem.key}`;
    setForm((current) => {
      const selections = { ...current.selections };
      if (Object.hasOwn(selections, key)) delete selections[key];
      else selections[key] = [];
      return { ...current, selections };
    });
  };

  const toggleAction = (menu, subItem, action) => {
    const key = `${menu.key}.${subItem.key}`;
    setForm((current) => {
      const selected = current.selections[key] || [];
      const actions = selected.includes(action) ? selected.filter((item) => item !== action) : [...selected, action];
      return { ...current, selections: { ...current.selections, [key]: actions } };
    });
  };

  const save = async (event) => {
    event.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.role || (!editing && form.password.length < 8)) {
      return toast.error(editing ? 'Enter name, email and role.' : 'Password must be at least 8 characters.');
    }
<<<<<<< Updated upstream

    const workloadNum = parseInt(form.max_workload, 10);
    if (form.department_id && (isNaN(workloadNum) || workloadNum < 1 || workloadNum > 100)) {
      return toast.error('Workload capacity must be between 1 and 100.');
    }

    setSaving(true);
    const payload = {
      ...form,
      name: form.name.trim(),
      email: form.email.trim().toLowerCase(),
      max_workload: workloadNum || 5,
    };

    if (!payload.department_id) {
      delete payload.department_id;
      delete payload.max_workload;
      delete payload.is_eligible_for_assignment;
    }

=======
    const checked = Object.entries(form.selections);
    if (checked.some(([, actions]) => actions.length === 0)) return toast.error('Choose at least one action for every selected submenu.');
    const grants = checked.flatMap(([key, actions]) => {
      const [menuKey, submenuKey] = key.split('.');
      return actions.map((action) => ({ menuKey, submenuKey, action }));
    });
    setSaving(true);
    const payload = { name: form.name.trim(), email: form.email.trim().toLowerCase(), password: form.password, role: form.role };
>>>>>>> Stashed changes
    if (editing && !payload.password) delete payload.password;

    try {
<<<<<<< Updated upstream
      if (editing) await axiosClient.put('/platform/users/' + editing.platform_user_id, payload);
      else await axiosClient.post('/platform/users', payload);
      toast.success(editing ? 'User updated successfully.' : 'User created and configured successfully.');
      setOpen(false);
      setEditing(null);
      setForm(emptyForm);
=======
      let userId = editing?.platform_user_id;
      if (editing) await axiosClient.put('/platform/users/' + userId, payload);
      else {
        const response = await axiosClient.post('/platform/users', payload);
        userId = response.data?.data?.platform_user_id;
      }
      if (form.role === 'super_admin') await axiosClient.delete(`/platform/access/${userId}`);
      else await axiosClient.put('/platform/access', { userId, grants });
      toast.success(editing ? 'User and access updated.' : 'User created with access.');
      setOpen(false);
      setEditing(null);
      setForm(emptyForm);
      setExpandedMenus({});
>>>>>>> Stashed changes
      await load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save user and access.');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (user) => {
    const status = user.platform_user_status === 'active' ? 'inactive' : 'active';
    try {
      await axiosClient.patch('/platform/users/' + user.platform_user_id + '/status', { status });
      toast.success('User is now ' + status + '.');
      await load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to update user status.');
    }
  };

<<<<<<< Updated upstream
  return (
    <div style={{ maxWidth: 1200, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#0f172a' }}>Platform Users</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: 13.5, color: '#64748b' }}>
            Manage Super Admin platform users, portal roles, and department ticket assignments.
          </p>
        </div>
        <button
          className="primary"
          onClick={() => { setEditing(null); setForm(emptyForm); setOpen(true); }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <Plus size={17} /> Add User
        </button>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden', border: '1px solid #e2e8f0', borderRadius: 12 }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontSize: 12, textTransform: 'uppercase', color: '#64748b', letterSpacing: '0.05em' }}>
                <th style={{ padding: '14px 18px' }}>User</th>
                <th>Email</th>
                <th>Portal Role</th>
                <th>Department Assignment</th>
                <th>Status</th>
                <th>Created</th>
                <th style={{ padding: '14px 18px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7" className="muted" style={{ padding: 36, textAlign: 'center', color: '#94a3b8' }}>
                    Loading platform users...
                  </td>
                </tr>
              ) : pageUsers.length ? (
                pageUsers.map((user) => {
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
                  No data available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {!loading && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6, padding: '12px 16px', borderTop: '1px solid #e2e8f0' }}>
          <span className="muted" style={{ marginRight: 8 }}>Page {page} of {pageCount}</span>
          <button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
          {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
            <button key={number} type="button" aria-current={page === number ? 'page' : undefined} onClick={() => setPage(number)} style={page === number ? { fontWeight: 700, color: '#2563eb' } : undefined}>{number}</button>
          ))}
          <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button>
        </div>
      )}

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
                  Configure user credentials, portal role, and ticket assignment settings.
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
                <input
                  required={!editing}
                  minLength="8"
                  type="password"
                  placeholder={editing ? '••••••••' : 'Enter strong password'}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  style={{ height: 38, borderRadius: 8, border: '1px solid #cbd5e1', padding: '0 12px', fontSize: 13.5 }}
                />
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

              {/* Department Ticket Assignment Section */}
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
                  <Building2 size={16} color="#2563eb" />
                  <span>Department Ticket Assignment</span>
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
=======
  const removeAccess = async (user) => {
    if (!accessByUser[user.platform_user_id]?.length) return toast.info('This user has no saved menu access.');
    if (!window.confirm(`Remove all menu access for ${user.platform_user_name}?`)) return;
    try {
      await axiosClient.delete(`/platform/access/${user.platform_user_id}`);
      toast.success('User menu access removed.');
      await load();
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to remove user access.');
    }
  };

  const accessSummary = (user) => {
    const isSuperAdmin = [user.role, user.role_code, user.role_name]
      .some((role) => String(role || '').toLowerCase().replace(/[^a-z]/g, '') === 'superadmin');
    if (isSuperAdmin) return <strong>Full access</strong>;
    const grants = accessByUser[user.platform_user_id] || [];
    if (!grants.length) return 'No menu access';
    const grouped = grants.reduce((groups, grant) => {
      const key = `${grant.menu_key}.${grant.submenu_key}`;
      (groups[key] ||= { ...grant, actions: [] }).actions.push(grant.action_code);
      return groups;
    }, {});
    return <div style={{ minWidth: 220, display: 'grid', gap: 4 }}>{Object.values(grouped).map((grant) => {
      const menu = hierarchy.find((item) => item.key === grant.menu_key);
      const submenu = menu?.subItems.find((item) => item.key === grant.submenu_key);
      return <div key={`${grant.menu_key}.${grant.submenu_key}`}><strong>{menu?.label || grant.menu_key}</strong> › {submenu?.label || grant.submenu_key}<span className="muted"> ({grant.actions.join(', ')})</span></div>;
    })}</div>;
  };

  return <div style={{ maxWidth: 1180, margin: '0 auto' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
      <div><h1 style={{ margin: 0 }}>User Management</h1><p className="muted">Create users and manage their menu, submenu and action access here.</p></div>
      <button className="primary" onClick={startNew}><Plus size={17} /> Add User</button>
    </div>

    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ textAlign: 'left', background: '#f8fafc' }}>
          <th style={{ padding: 14 }}>Name</th><th>Email</th><th>Role</th><th>Menu access</th><th>Status</th><th>Created</th><th style={{ padding: 14 }}>Actions</th>
        </tr></thead>
        <tbody>
          {loading ? <tr><td colSpan="7" className="muted" style={{ padding: 28, textAlign: 'center' }}>Loading users...</td></tr> :
            pageUsers.length ? pageUsers.map((user) => <tr key={user.platform_user_id} style={{ borderTop: '1px solid var(--line)' }}>
              <td style={{ padding: 14, fontWeight: 600 }}>{user.platform_user_name}</td>
              <td>{user.platform_user_email}</td>
              <td>{user.role_name || user.role}</td>
              <td>{accessSummary(user)}</td>
              <td><button type="button" onClick={() => toggleStatus(user)} style={{ color: user.platform_user_status === 'active' ? '#15803d' : '#6b7280', fontWeight: 700 }}>{user.platform_user_status === 'active' ? 'Active' : 'Inactive'}</button></td>
              <td>{user.created_at ? new Date(user.created_at).toLocaleDateString() : '-'}</td>
              <td style={{ padding: 14, whiteSpace: 'nowrap' }}><button type="button" title="Edit user and access" aria-label={'Edit ' + user.platform_user_name} onClick={() => startEdit(user)}><Pencil size={17} /></button><button type="button" title="Remove all menu access" aria-label={'Remove access for ' + user.platform_user_name} onClick={() => removeAccess(user)} style={{ color: '#dc2626', marginLeft: 10 }}><Trash2 size={17} /></button></td>
            </tr>) : <tr><td colSpan="7" className="muted" style={{ padding: 28, textAlign: 'center' }}>No data available.</td></tr>}
      </tbody>
      </table></div>
      {!loading && <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 6, padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
        <span className="muted" style={{ marginRight: 8 }}>Page {page} of {pageCount}</span>
        <button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</button>
        {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={page === number ? 'page' : undefined} onClick={() => setPage(number)} style={page === number ? { fontWeight: 700, color: '#2563eb' } : undefined}>{number}</button>)}
        <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>Next</button>
      </div>}
    </div>

    {open && <div role="presentation" onMouseDown={(event) => event.target === event.currentTarget && close()} style={{ position: 'fixed', inset: 0, zIndex: 30, display: 'grid', placeItems: 'center', padding: 20, background: 'rgba(13,18,28,.55)' }}>
      <form onSubmit={save} className="card" style={{ width: 'min(100%, 760px)', maxHeight: '90vh', overflowY: 'auto', padding: 28 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 style={{ margin: 0 }}>{editing ? 'Edit User and Access' : 'Add User and Access'}</h2><button type="button" onClick={close}><X size={20} /></button></div>
        <div style={{ display: 'grid', gap: 14, marginTop: 20 }}>
          <label>Name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Email<input required type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          <label>{editing ? 'New password (leave blank to keep current)' : 'Password'}<input required={!editing} minLength="8" type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
          <label>Platform role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{roles.map((role) => <option key={role.role_code} value={role.role_code}>{role.role_name}</option>)}</select></label>
          {form.role !== 'super_admin' && <fieldset style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 14 }}><legend>Menu and action access</legend>
            {hierarchy.map((menu) => <div key={menu.key} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 9, fontWeight: 700 }}><input type="checkbox" checked={!!expandedMenus[menu.key]} onChange={() => toggleMenu(menu)} />{menu.label}</label>
              {expandedMenus[menu.key] && <div style={{ margin: '10px 0 0 24px', display: 'grid', gap: 12 }}>
                {menu.subItems.map((subItem) => {
                  const key = `${menu.key}.${subItem.key}`;
                  const selected = Object.hasOwn(form.selections, key);
                  return <div key={subItem.key} style={{ padding: '8px 0 0 12px', borderLeft: '2px solid var(--line)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}><input type="checkbox" checked={selected} onChange={() => toggleSubmenu(menu, subItem)} />{subItem.label}</label>
                    {selected && <div style={{ margin: '8px 0 0 24px', display: 'flex', flexWrap: 'wrap', gap: '8px 18px' }}>
                      {subItem.actions.map((action) => <label key={action} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textTransform: 'capitalize' }}><input type="checkbox" checked={(form.selections[key] || []).includes(action)} onChange={() => toggleAction(menu, subItem, action)} />{action}</label>)}
                    </div>}
                  </div>;
                })}
              </div>}
            </div>)}
          </fieldset>}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save Changes' : 'Create User'}</button></div>
      </form>
    </div>}
  </div>;
>>>>>>> Stashed changes
}
