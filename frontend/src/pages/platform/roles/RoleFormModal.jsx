import React, { useEffect, useState } from 'react';
import { Loader2, Shield, X } from 'lucide-react';
import { levelLabel } from '../../../features/roles/roleHierarchy';

const emptyRole = { role_name: '', description: '', hierarchy_level: 0, is_supervisory: false, is_active: true };

/**
 * Create / edit a platform role. Placement on create is optional (default
 * Unranked); moving an existing role between levels is done from the board,
 * where every level change goes through preview + confirmation.
 */
// `newLevel` is set only when opened via "Add role at new level": that level
// does not exist yet and is created together with this role.
export default function RoleFormModal({ open, role, initialLevel = null, newLevel = null, levelOptions, saving, onCancel, onSubmit }) {
  const editing = Boolean(role);
  const [form, setForm] = useState(emptyRole);

  useEffect(() => {
    if (!open) return;
    setForm(
      role
        ? {
            role_name: role.role_name,
            description: role.description || '',
            hierarchy_level: role.hierarchy_level,
            is_supervisory: role.is_supervisory,
            is_active: role.is_active,
          }
        : { ...emptyRole, hierarchy_level: initialLevel ?? emptyRole.hierarchy_level }
    );
  }, [open, role, initialLevel]);

  if (!open) return null;

  const submit = (event) => {
    event.preventDefault();
    const payload = {
      role_name: form.role_name.trim(),
      description: form.description.trim() || null,
      is_supervisory: form.is_supervisory,
    };
    if (editing) payload.is_active = form.is_active;
    else payload.hierarchy_level = Number(form.hierarchy_level);
    onSubmit(payload);
  };

  const field = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600, color: '#0f172a' };
  const input = { padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13.5, background: '#ffffff', boxSizing: 'border-box', width: '100%' };

  return (
    <div className="rh-modal-backdrop" role="presentation" onClick={() => !saving && onCancel()}>
      <form className="rh-modal-card" onClick={(e) => e.stopPropagation()} onSubmit={submit} aria-labelledby="role-form-title">
        <div className="rh-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="rh-icon-box" style={{ width: 34, height: 34 }}>
              <Shield size={16} color="#ffffff" />
            </div>
            <div>
              <h3 id="role-form-title" style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
                {editing ? `Edit ${role.role_name}` : 'New Role'}
              </h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                {editing
                  ? `Currently at ${levelLabel(role.hierarchy_level)} · ${role.user_count} user(s)`
                  : 'Create a role and optionally place it in the hierarchy'}
              </p>
            </div>
          </div>
          <button type="button" className="rh-icon-btn" aria-label="Close" disabled={saving} onClick={onCancel}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'grid', gap: 14, marginTop: 16 }}>
          <label style={field}>
            Role Name
            <input
              required
              minLength={2}
              maxLength={100}
              value={form.role_name}
              onChange={(e) => setForm({ ...form, role_name: e.target.value })}
              style={input}
            />
          </label>

          <label style={field}>
            Description
            <textarea
              rows={2}
              maxLength={500}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              style={{ ...input, resize: 'vertical' }}
            />
          </label>

          {!editing && (
            <label style={field}>
              Hierarchy Level
              <select
                value={form.hierarchy_level}
                onChange={(e) => setForm({ ...form, hierarchy_level: Number(e.target.value) })}
                style={input}
              >
                <option value={0}>Unranked (not assignable yet)</option>
                {levelOptions.map((level) => (
                  <option key={level} value={level}>
                    {levelLabel(level)}{level === newLevel ? ' — new level (created with this role)' : ''}
                  </option>
                ))}
              </select>
              <span style={{ fontSize: 11.5, fontWeight: 400, color: '#64748b' }}>
                L1 is reserved for Super Admin. Unranked roles cannot be assigned to users until placed.
              </span>
            </label>
          )}

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={form.is_supervisory}
              onChange={(e) => setForm({ ...form, is_supervisory: e.target.checked })}
              style={{ width: 16, height: 16, marginTop: 2 }}
            />
            <div>
              <div>Supervisory role</div>
              <div style={{ fontSize: 11.5, fontWeight: 400, color: '#64748b', marginTop: 2 }}>
                Users in this role can reclassify, manually assign and close tickets. Ticket routing and
                workload are still configured per department member.
              </div>
            </div>
          </label>

          {editing && (
            <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                style={{ width: 16, height: 16, marginTop: 2 }}
              />
              <div>
                <div>Active</div>
                <div style={{ fontSize: 11.5, fontWeight: 400, color: '#64748b', marginTop: 2 }}>
                  Inactive roles cannot be assigned. A role with users cannot be deactivated.
                </div>
              </div>
            </label>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 20 }}>
          <button type="button" className="rh-btn-secondary" disabled={saving} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="rh-btn-primary" disabled={saving}>
            {saving && <Loader2 size={14} className="rh-spin" />}
            {editing ? 'Save Changes' : 'Create Role'}
          </button>
        </div>
      </form>
    </div>
  );
}
