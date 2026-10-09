import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  GripVertical,
  Layers3,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  UsersRound,
} from 'lucide-react';
import { axiosClient } from '../../api/axiosClient';
import './RolesPage.css';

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
  const [loading, setLoading] = useState(true);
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
    loadHierarchy()
      .catch((error) => setMessage(getErrorMessage(error, 'Could not load the hierarchy.')))
      .finally(() => setLoading(false));
  }, []);

  function addToArrangement() {
    const role = available.find((item) => item.id === selectedRole);
    if (!role || roles.some((item) => item.id === role.id)) return;
    setRoles((current) => [...current, role]);
    setSelectedRole(available.find((item) => item.id !== role.id && !roles.some((existing) => existing.id === item.id))?.id || '');
    setMessage('Role added. Save your changes to apply the new hierarchy.');
  }

  function removeFromArrangement(role) {
    if (role.is_client_admin || role.code === 'client_admin') return;
    setRoles((current) => current.filter((item) => item.id !== role.id));
    setMessage(`${role.name} removed. Save your changes to apply the new hierarchy.`);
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
      setMessage('Role created. Add it to the hierarchy when you are ready.');
    } catch (error) {
      setMessage(getErrorMessage(error, 'Could not create the role.'));
    } finally {
      setBusy(false);
    }
  }

  async function deleteAvailableRole(role) {
    if (!role || role.is_system || role.is_client_admin || role.code === 'client_admin') return;
    if (!window.confirm(`Delete “${role.name}” from the role catalog?`)) return;
    setBusy(true);
    try {
      await axiosClient.delete(`/users/roles/${role.id}`);
      setAvailable((current) => current.filter((item) => item.id !== role.id));
      setRoles((current) => current.filter((item) => item.id !== role.id));
      setSelectedRole(available.find((item) => item.id !== role.id)?.id || '');
      setMessage('Role deleted from the catalog.');
    } catch (error) {
      setMessage(getErrorMessage(error, 'This role is assigned to a user and cannot be deleted.'));
    } finally {
      setBusy(false);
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
        // Preserve the successful save message if the follow-up refresh fails.
      }
    } catch (error) {
      setMessage(getErrorMessage(error, 'Could not save the hierarchy.'));
    } finally {
      setBusy(false);
    }
  }

  const selectedRoleIsInHierarchy = roles.some((role) => role.id === selectedRole);

  return (
    <main className="roles-page">
      <header className="roles-page-header">
        <div className="roles-heading-copy">
          <div className="roles-breadcrumb"><span>User Management</span><span aria-hidden="true">/</span><strong>Hierarchy</strong></div>
          <div className="roles-title-row">
            <div className="roles-title-icon"><Layers3 size={22} /></div>
            <div>
              <h1>Create hierarchy</h1>
              <p>Shape how roles report to one another across your organization.</p>
            </div>
          </div>
        </div>
        <div className="roles-header-note"><ShieldCheck size={17} /><span>Admin stays at the top level</span></div>
      </header>

      {message && <div className="roles-message" role="status"><Sparkles size={16} /><span>{message}</span></div>}

      <div className="roles-workspace">
        <section className="roles-card roles-tools-card">
          <div className="roles-card-heading">
            <span className="roles-card-icon"><UsersRound size={19} /></span>
            <div><h2>Build your hierarchy</h2><p>Add roles to the reporting structure.</p></div>
          </div>

          <div className="roles-field-group">
            <label htmlFor="available-role">Choose from role catalog</label>
            <div className="roles-add-row">
              <select id="available-role" value={selectedRole} onChange={(event) => setSelectedRole(event.target.value)} disabled={loading || !available.length}>
                {!available.length && <option value="">No roles available</option>}
                {available.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
              </select>
              <button type="button" className="roles-primary-button" onClick={addToArrangement} disabled={!selectedRole || selectedRoleIsInHierarchy}>
                <Plus size={16} /><span>Add role</span>
              </button>
            </div>
            {selectedRoleIsCustom && (
              <div className="roles-delete-row">
                <button type="button" className="roles-text-button roles-danger-button" onClick={() => deleteAvailableRole(selectedRoleDetails)} disabled={busy || selectedRoleIsInHierarchy}>
                  <Trash2 size={14} /> Delete selected role
                </button>
                {selectedRoleIsInHierarchy && <small>Remove it from the hierarchy and save before deleting.</small>}
              </div>
            )}
          </div>

          <div className="roles-divider" />

          <div className="roles-create-heading"><div><h3>Create a role</h3><p>Add a custom role to this tenant’s catalog.</p></div></div>
          <form onSubmit={createRole} className="roles-create-form">
            <label className="roles-visually-hidden" htmlFor="new-role-name">New role name</label>
            <input id="new-role-name" value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="e.g. Regional Manager" minLength={2} maxLength={120} required />
            <button type="submit" className="roles-secondary-button" disabled={busy || !newName.trim()}>{busy ? 'Adding…' : 'Create role'}</button>
          </form>
          <p className="roles-helper-text">New roles appear in the catalog. Add them above to include them in the saved hierarchy.</p>
        </section>

        <section className="roles-card roles-hierarchy-card">
          <div className="roles-hierarchy-header">
            <div className="roles-card-heading">
              <span className="roles-card-icon roles-card-icon-accent"><Layers3 size={19} /></span>
              <div><h2>Current hierarchy</h2><p>Drag a role to change its level.</p></div>
            </div>
            <button type="button" className="roles-primary-button roles-save-button" onClick={saveHierarchy} disabled={busy || loading || !roles.length}>
              <Save size={16} /><span>{busy ? 'Saving…' : 'Save changes'}</span>
            </button>
          </div>

          {loading ? (
            <div className="roles-empty-state">Loading your role hierarchy…</div>
          ) : roles.length ? (
            <ol className="roles-list" aria-label="Role hierarchy, top to bottom">
              {roles.map((role, index) => (
                <li key={role.id} className={`roles-list-item ${index === 0 ? 'is-root-role' : ''} ${draggedId === role.id ? 'is-dragging' : ''}`}
                  draggable={index > 0 && !busy}
                  onDragStart={() => setDraggedId(role.id)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => { event.preventDefault(); moveRole(draggedId, role.id); setDraggedId(''); }}
                  onDragEnd={() => setDraggedId('')}>
                  <span className="roles-level-number">{String(index + 1).padStart(2, '0')}</span>
                  {index > 0 && <ArrowDown className="roles-flow-arrow" size={15} aria-hidden="true" />}
                  <span className="roles-role-name">{role.name}</span>
                  <span className={`roles-level-badge ${index === 0 ? 'root-badge' : ''}`}>{index === 0 ? 'Admin' : `Level ${index + 1}`}</span>
                  {index === 0 ? <ShieldCheck className="roles-root-icon" size={17} aria-label="Top level role" /> : <>
                    <button type="button" className="roles-drag-handle" title={`Drag ${role.name} to reorder`} aria-label={`Drag ${role.name} to reorder`}><GripVertical size={17} /></button>
                    <button type="button" className="roles-remove-button" onClick={() => removeFromArrangement(role)} disabled={busy} aria-label={`Remove ${role.name} from hierarchy`} title="Remove from hierarchy"><Trash2 size={15} /></button>
                  </>}
                </li>
              ))}
            </ol>
          ) : (
            <div className="roles-empty-state"><Layers3 size={24} /><strong>No hierarchy roles found</strong><span>Add a role to start building your structure.</span></div>
          )}
          {!loading && roles.length > 0 && <div className="roles-list-footer"><span>{roles.length} {roles.length === 1 ? 'role' : 'roles'} in structure</span><span>Changes apply after saving</span></div>}
        </section>
      </div>
    </main>
  );
}
