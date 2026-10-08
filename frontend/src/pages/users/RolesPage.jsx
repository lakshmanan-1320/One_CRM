import React, { useEffect, useState } from 'react';
import { axiosClient } from '../../api/axiosClient';

const card = { background: 'var(--surface, #fff)', border: '1px solid var(--line, #e5e7eb)', borderRadius: 12, padding: 20 };
const button = { padding: '9px 13px', borderRadius: 8, cursor: 'pointer' };

function getErrorMessage(error, fallback) {
  return error.response?.data?.error?.message
    || error.response?.data?.message
    || error.message
    || fallback;
}

export default function RolesPage() {
  const [roles, setRoles] = useState([]);
  const [available, setAvailable] = useState([]);
  const [selectedRole, setSelectedRole] = useState('');
  const [newName, setNewName] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [draggedId, setDraggedId] = useState('');
  const selectedRoleDetails = available.find((role) => role.id === selectedRole);
  const selectedRoleIsCustom = selectedRoleDetails
    && !selectedRoleDetails.is_system
    && !selectedRoleDetails.is_client_admin
    && selectedRoleDetails.code !== 'client_admin';

  async function loadHierarchy() {
    const [hierarchyResponse, rolesResponse] = await Promise.all([
      axiosClient.get('/users/roles/hierarchy'),
      axiosClient.get('/users/roles'),
    ]);
    const data = hierarchyResponse.data?.data || hierarchyResponse.data || {};
    const listedRoles = rolesResponse.data?.data || rolesResponse.data || [];
    const catalog = new Map();
    [...(data.availableRoles || []), ...(data.roles || []), ...listedRoles]
      .filter((role) => role.code !== 'client_admin' && !role.is_client_admin)
      .forEach((role) => catalog.set(role.id, role));
    const availableRoles = [...catalog.values()].sort((a, b) => a.name.localeCompare(b.name));
    setRoles(data.roles || []);
    setAvailable(availableRoles);
    setSelectedRole((current) => availableRoles.some((role) => role.id === current) ? current : availableRoles[0]?.id || '');
  }

  useEffect(() => {
    loadHierarchy().catch((error) => setMessage(getErrorMessage(error, 'Could not load the hierarchy.')));
  }, []);

  function addToArrangement() {
    const role = available.find((item) => item.id === selectedRole);
    if (!role || roles.some((item) => item.id === role.id)) return;
    setRoles((current) => [...current, role]);
    setSelectedRole(available.find((item) => item.id !== role.id && !roles.some((existing) => existing.id === item.id))?.id || '');
    setMessage('Role added to the arrangement. Save hierarchy to apply it.');
  }

  function removeFromArrangement(role) {
    if (role.is_client_admin || role.code === 'client_admin') return;
    setRoles((current) => current.filter((item) => item.id !== role.id));
    setMessage(`${role.name} removed from the arrangement. Save hierarchy to apply it.`);
  }

  function moveRole(dragged, target) {
    if (!dragged || dragged === target || dragged === roles[0]?.id) return;
    const next = [...roles];
    const from = next.findIndex((role) => role.id === dragged);
    const to = next.findIndex((role) => role.id === target);
    if (from < 1 || to < 1) return;
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setRoles(next);
  }

  async function createRole(event) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await axiosClient.post('/users/roles', { name });
      const role = response.data?.data || response.data;
      setAvailable((current) => [...current, role].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedRole(role.id);
      setNewName('');
      setMessage('Role created. Add it to the arrangement when you are ready.');
    } catch (error) {
      setMessage(getErrorMessage(error, 'Could not create the role.'));
    } finally {
      setBusy(false);
    }
  }

  async function deleteAvailableRole(role) {
    if (!role || role.is_system || role.is_client_admin || role.code === 'client_admin') return;
    if (!window.confirm(`Delete “${role.name}” from the role catalog?`)) return;
    try {
      await axiosClient.delete(`/users/roles/${role.id}`);
      setAvailable((current) => current.filter((item) => item.id !== role.id));
      setRoles((current) => current.filter((item) => item.id !== role.id));
      setSelectedRole(available.find((item) => item.id !== role.id)?.id || '');
      setMessage('Role deleted from the role catalog.');
    } catch (error) {
      setMessage(getErrorMessage(error, 'This role is assigned to a user and cannot be deleted.'));
    }
  }

  async function saveHierarchy() {
    setBusy(true);
    setMessage('');
    try {
      const response = await axiosClient.put('/users/roles/hierarchy', { roleIds: roles.map((role) => role.id) });
      setRoles(response.data?.data || response.data || []);
      setMessage('Hierarchy saved successfully.');
      try {
        await loadHierarchy();
      } catch {
        // The save already succeeded; a refresh failure must not hide that.
      }
    } catch (error) {
      setMessage(getErrorMessage(error, 'Could not save the hierarchy.'));
    } finally {
      setBusy(false);
    }
  }

  return <main style={{ padding: 28, maxWidth: 1180, margin: '0 auto' }}>
    <header style={{ marginBottom: 22 }}>
      <h1 style={{ margin: 0 }}>Create hierarchy</h1>
      <p style={{ color: 'var(--muted, #64748b)' }}>Arrange tenant roles from Admin down. The saved order defines each role’s level.</p>
    </header>
    {message && <p role="status" style={{ marginBottom: 16 }}>{message}</p>}
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr) minmax(360px, 1.25fr)', gap: 20, alignItems: 'start' }}>
      <section style={card}>
        <h2 style={{ marginTop: 0 }}>Add Role</h2>
        <label htmlFor="available-role">Choose a role from the role catalog</label>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <select id="available-role" value={selectedRole} onChange={(event) => setSelectedRole(event.target.value)} style={{ flex: 1, minWidth: 0, padding: 9 }}>
            {!available.length && <option value="">No roles available</option>}
            {available.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
          </select>
          <button type="button" className="primary" style={button} onClick={addToArrangement} disabled={!selectedRole || roles.some((role) => role.id === selectedRole)}>Add to Arrangement</button>
        </div>
        {selectedRoleIsCustom && <>
          <button type="button" onClick={() => deleteAvailableRole(selectedRoleDetails)} disabled={busy || roles.some((role) => role.id === selectedRole)} style={{ ...button, marginTop: 10 }}>Delete selected role</button>
          {roles.some((role) => role.id === selectedRole) && <small style={{ display: 'block', color: 'var(--muted, #64748b)', marginTop: 6 }}>Remove this role from the hierarchy and save before deleting it.</small>}
        </>}
        <hr style={{ border: 0, borderTop: '1px solid var(--line, #e5e7eb)', margin: '22px 0' }} />
        <h3 style={{ marginTop: 0 }}>Create a role</h3>
        <form onSubmit={createRole} style={{ display: 'flex', gap: 8 }}>
          <input aria-label="New role name" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="For example, Level 1 Manager" minLength={2} maxLength={120} required style={{ flex: 1, minWidth: 0, padding: 9 }} />
          <button type="submit" disabled={busy} style={button}>{busy ? 'Adding…' : 'Add Role'}</button>
        </form>
        <p style={{ color: 'var(--muted, #64748b)', fontSize: 13, marginBottom: 0 }}>New roles are stored in this tenant’s role catalog and can be added to the arrangement above.</p>
      </section>

      <section style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <div><h2 style={{ margin: 0 }}>Current hierarchy</h2><span style={{ color: 'var(--muted, #64748b)', fontSize: 13 }}>Drag roles to change their level.</span></div>
          <button type="button" className="primary" style={button} onClick={saveHierarchy} disabled={busy}>{busy ? 'Saving…' : 'Save hierarchy'}</button>
        </div>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 9 }}>
          {roles.map((role, index) => <li key={role.id}
            draggable={index > 0}
            onDragStart={() => setDraggedId(role.id)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => { event.preventDefault(); moveRole(draggedId, role.id); setDraggedId(''); }}
            onDragEnd={() => setDraggedId('')}
            style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 13, border: '1px solid var(--line, #e5e7eb)', borderRadius: 9, background: draggedId === role.id ? 'var(--surface-muted, #f8fafc)' : 'var(--surface, #fff)', cursor: index > 0 ? 'grab' : 'default' }}>
            <span aria-hidden="true" style={{ color: 'var(--muted, #64748b)', fontSize: 18 }}>{index === 0 ? '◆' : '⠿'}</span>
            <span style={{ flex: 1 }}><strong>{role.name}</strong><small style={{ display: 'block', color: 'var(--muted, #64748b)' }}>Level {index + 1}{index === 0 ? ' · top level' : ''}</small></span>
            {index > 0 && <button type="button" onClick={() => removeFromArrangement(role)} style={button}>Remove</button>}
          </li>)}
          {!roles.length && <li>No hierarchy roles found.</li>}
        </ol>
      </section>
    </div>
  </main>;
}
