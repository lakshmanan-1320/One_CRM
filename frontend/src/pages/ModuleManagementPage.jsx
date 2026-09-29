import React, { useEffect, useState } from 'react';
import {
  getClients,
  getClientModuleListing,
  updateClientModules,
} from '../features/clients/services/clientService';
import './ModuleManagementPage.css';

export default function ModuleManagementPage() {
  const [clients, setClients] = useState([]);
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [modules, setModules] = useState({
    common: [],
    industrySpecific: [],
  });

  const [loadingClients, setLoadingClients] = useState(true);
  const [loadingModules, setLoadingModules] = useState(false);
  const [savingCode, setSavingCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadClients() {
      try {
        setError('');
        const result = await getClients();
        const clientList = Array.isArray(result) ? result : result?.clients || [];

        setClients(clientList);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load clients.');
      } finally {
        setLoadingClients(false);
      }
    }

    loadClients();
  }, []);

  useEffect(() => {
    if (!selectedTenantId) {
      setModules({ common: [], industrySpecific: [] });
      return;
    }

    async function loadModules() {
      try {
        setLoadingModules(true);
        setError('');

        const result = await getClientModuleListing(selectedTenantId);

        setModules({
          common: result?.common || [],
          industrySpecific: result?.industrySpecific || [],
        });
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load modules.');
      } finally {
        setLoadingModules(false);
      }
    }

    loadModules();
  }, [selectedTenantId]);

  async function handleToggle(module, enabled) {
    if (!selectedTenantId) return;

    const key = module.code;
    setSavingCode(key);
    setError('');

    try {
      await updateClientModules(selectedTenantId, [
        {
          featureCode: module.code,
          enabled,
          configuration: module.configuration || {},
        },
      ]);

      setModules((current) => ({
        common: current.common.map((item) =>
          item.code === key ? { ...item, enabled } : item
        ),
        industrySpecific: current.industrySpecific.map((item) =>
          item.code === key ? { ...item, enabled } : item
        ),
      }));
    } catch (err) {
      setError(err.response?.data?.message || `Failed to update ${module.name}.`);
    } finally {
      setSavingCode('');
    }
  }

  function renderModuleList(title, items) {
    return (
      <section className="module-section">
        <h2>{title}</h2>

        {items.length === 0 ? (
          <p className="module-empty">No modules available in this category.</p>
        ) : (
          <div className="module-grid">
            {items.map((module) => (
              <article className="module-card" key={module.id || module.code}>
                <div className="module-card-content">
                  <h3>{module.name}</h3>
                  <p>{module.description || 'No description available.'}</p>
                  <small>{module.code}</small>
                </div>

                <label className="module-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(module.enabled)}
                    disabled={savingCode === module.code || loadingModules}
                    onChange={(event) =>
                      handleToggle(module, event.target.checked)
                    }
                  />
                  <span>{module.enabled ? 'ON' : 'OFF'}</span>
                </label>
              </article>
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <main className="module-management-page">
      <header className="module-page-header">
        <div>
          <h1>Module Management</h1>
          <p>Manage common and industry-specific modules for each client.</p>
        </div>
      </header>

      <div className="module-client-selector">
        <label htmlFor="module-client">Select Client</label>

        <select
          id="module-client"
          value={selectedTenantId}
          disabled={loadingClients}
          onChange={(event) => setSelectedTenantId(event.target.value)}
        >
          <option value="">
            {loadingClients ? 'Loading clients...' : 'Choose a client'}
          </option>

          {clients.map((client) => (
            <option
              key={client.tenant_id || client.id}
              value={client.tenant_id || client.id}
            >
              {client.tenant_name || client.company_name || client.name}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="module-error">{error}</div>}

      {!selectedTenantId ? (
        <p className="module-empty">Select a client to view its modules.</p>
      ) : loadingModules ? (
        <p className="module-empty">Loading modules...</p>
      ) : (
        <>
          {renderModuleList('Common Modules', modules.common)}
          {renderModuleList('Industry-Specific Modules', modules.industrySpecific)}
        </>
      )}
    </main>
  );
}