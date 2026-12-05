import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Filter, LocateFixed, MapPin, Pencil, Plus, RotateCcw, Search, Store, Trash2, ToggleLeft, ToggleRight, Users, UserCheck } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import { useAuth } from '../../../hooks/useAuth';
import { PageHeader } from '../../../components/ui/PageHeader';
import { StatusChip } from '../../../components/ui/StatusChip';
import { Modal } from '../../../components/ui/Modal';
import './FieldForceCustomersPage.css';

const emptyCustomer = { customerName: '', shopName: '', email: '', address: '', pincode: '', mobileNumber: '', latitude: '', longitude: '' };
const unwrap = (response) => response.data?.data ?? response.data;
const PAGE_SIZE = 10;

export default function FieldForceCustomersPage() {
  const { panel, navigation } = useAuth();
  const isAdmin = panel === 'client_admin';
  const pageActions = navigation.find((menu) => menu.key === 'field_sales')
    ?.subItems?.find((item) => item.key === 'customers')?.actions || [];
  const canCreate = isAdmin || pageActions.includes('create');
  const canEdit = isAdmin || pageActions.includes('edit');
  const canDelete = isAdmin || pageActions.includes('delete');
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [capturingGps, setCapturingGps] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyCustomer);
  const [filterDraft, setFilterDraft] = useState({ search: '', status: '', pincode: '', createdFrom: '', createdTo: '' });
  const [filters, setFilters] = useState({ search: '', status: '', pincode: '', createdFrom: '', createdTo: '' });
  const [currentPage, setCurrentPage] = useState(1);

  const refresh = useCallback(async () => {
    const response = await axiosClient.get('/field-force/customers');
    setCustomers(unwrap(response) || []);
  }, []);

  useEffect(() => {
    refresh().catch((error) => toast.error(error.response?.data?.error?.message || 'Unable to load customers.'))
      .finally(() => setLoading(false));
  }, [refresh]);

  const filteredCustomers = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return customers.filter((customer) => {
      const matchesSearch = !query || [customer.customer_name, customer.shop_name, customer.email, customer.mobile_number, customer.address, customer.pincode]
        .some((value) => String(value || '').toLowerCase().includes(query));
      const pin = filters.pincode.trim().toLowerCase();
      const createdDate = String(customer.created_at || '').slice(0, 10);
      return matchesSearch
        && (!filters.status || (filters.status === 'active' ? customer.is_active : !customer.is_active))
        && (!pin || String(customer.pincode || '').toLowerCase().includes(pin))
        && (!filters.createdFrom || createdDate >= filters.createdFrom)
        && (!filters.createdTo || createdDate <= filters.createdTo);
    });
  }, [customers, filters]);

  const metrics = {
    total: customers.length,
    active: customers.filter((customer) => customer.is_active).length,
    inactive: customers.filter((customer) => !customer.is_active).length,
  };
  const pageCount = Math.max(1, Math.ceil(filteredCustomers.length / PAGE_SIZE));
  const activePage = Math.min(currentPage, pageCount);
  const visibleCustomers = filteredCustomers.slice((activePage - 1) * PAGE_SIZE, activePage * PAGE_SIZE);

  useEffect(() => { setCurrentPage(1); }, [filters]);

  const openCreate = () => { setEditingId(null); setForm(emptyCustomer); setModalOpen(true); };
  const openEdit = (customer) => {
    setEditingId(customer.customer_id);
    setForm({
      customerName: customer.customer_name || '', shopName: customer.shop_name || '', email: customer.email || '',
      address: customer.address || '', pincode: customer.pincode || '', mobileNumber: customer.mobile_number || '',
      latitude: customer.latitude == null ? '' : String(customer.latitude), longitude: customer.longitude == null ? '' : String(customer.longitude),
    });
    setModalOpen(true);
  };
  const updateForm = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const updateFilter = (event) => setFilterDraft((current) => ({ ...current, [event.target.name]: event.target.value }));
  const captureCustomerGps = () => {
    if (!navigator.geolocation) { toast.error('This browser does not support GPS location.'); return; }
    setCapturingGps(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setForm((current) => ({ ...current, latitude: String(coords.latitude), longitude: String(coords.longitude) }));
      toast.success('Customer GPS location captured.');
      setCapturingGps(false);
    }, (error) => {
      toast.error(error.code === 1 ? 'Allow location access in your browser to capture GPS.' : 'Unable to get GPS location. Try again near the customer shop.');
      setCapturingGps(false);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, latitude: form.latitude === '' ? null : Number(form.latitude), longitude: form.longitude === '' ? null : Number(form.longitude) };
      if (editingId) await axiosClient.put(`/field-force/customers/${editingId}`, payload);
      else await axiosClient.post('/field-force/customers', payload);
      await refresh();
      setModalOpen(false);
      toast.success(editingId ? 'Customer updated.' : 'Customer added.');
    } catch (error) {
      toast.error(error.response?.data?.error?.message || 'Unable to save customer.');
    } finally { setSaving(false); }
  };

  const toggleActive = async (customer) => {
    const isActive = !customer.is_active;
    try {
      await axiosClient.patch(`/field-force/customers/${customer.customer_id}/status`, { isActive });
      setCustomers((current) => current.map((item) => item.customer_id === customer.customer_id ? { ...item, is_active: isActive } : item));
      toast.success(`Customer marked ${isActive ? 'active' : 'inactive'}.`);
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to update customer status.'); }
  };

  const deleteCustomer = async (customer) => {
    if (!window.confirm(`Delete ${customer.shop_name}? This cannot be undone.`)) return;
    try {
      await axiosClient.delete(`/field-force/customers/${customer.customer_id}`);
      setCustomers((current) => current.filter((item) => item.customer_id !== customer.customer_id));
      toast.success('Customer deleted.');
    } catch (error) { toast.error(error.response?.data?.error?.message || 'Unable to delete customer.'); }
  };

  const applyFilters = () => setFilters({ ...filterDraft });
  const resetFilters = () => { const cleared = { search: '', status: '', pincode: '', createdFrom: '', createdTo: '' }; setFilterDraft(cleared); setFilters(cleared); };

  const withGps = customers.filter((customer) => customer.latitude != null && customer.longitude != null).length;
  const coverage = customers.length ? Math.round((withGps / customers.length) * 100) : 0;
  const pinGroups = Object.entries(customers.reduce((groups, customer) => ({ ...groups, [customer.pincode || '—']: (groups[customer.pincode || '—'] || 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const setStatus = (status) => { setFilterDraft((current) => ({ ...current, status })); setFilters((current) => ({ ...current, status })); };

  return (
    <main className="ui-page ffc-page">
      <PageHeader
        variant="split"
        crumbs={['Field Force', 'Customers']}
        title="Customers"
        subtitle="Manage customer and shop contact details for field sales."
        icon={Store}
        actions={canCreate && <button className="ui-btn ui-btn--primary" type="button" onClick={openCreate}><Plus size={15} /> Add Customer</button>}
        context={<div className="ffc-coverage">
          <span className="ffc-ring" style={{ '--p': `${coverage}%` }}><b>{coverage}%</b></span>
          <div><small>GPS coverage</small><strong>{withGps} of {customers.length}</strong><em>shops have a captured location</em></div>
        </div>}
      />

      <div className="ffc-top">
        <div className="ffc-status" role="group" aria-label="Customer summary">
          {[['', 'Total Customers', metrics.total, Users], ['active', 'Active', metrics.active, UserCheck], ['inactive', 'Inactive', metrics.inactive, Store]].map(([value, label, count, Icon]) => <button key={label} type="button" className={`ffc-stat ${filters.status === value ? 'is-on' : ''}`} aria-pressed={filters.status === value} onClick={() => setStatus(value)}><Icon size={16} /><small>{label}</small><b>{count}</b></button>)}
          <div className="ffc-stat is-static"><Filter size={16} /><small>Matching Filters</small><b>{filteredCustomers.length}</b></div>
        </div>
        <section className="ui-card ffc-pins" aria-label="Customers by pin code"><h2>Top pin codes</h2><ul>{pinGroups.map(([pin, count]) => <li key={pin}><span>{pin}</span><i style={{ width: `${(count / Math.max(1, pinGroups[0]?.[1] || 1)) * 100}%` }} /><b>{count}</b></li>)}{!pinGroups.length && <li className="ffc-muted">No customers yet.</li>}</ul></section>
      </div>

      <section className="ui-card ui-card--flush ffc-directory">
        <div className="ffc-filters" aria-label="Filter customers">
          <label className="ui-search ffc-search"><Search size={15} /><input name="search" value={filterDraft.search} onChange={updateFilter} placeholder="Search customers" aria-label="Search customers" /></label>
          <select className="ui-select" name="status" value={filterDraft.status} onChange={updateFilter} aria-label="Filter by status"><option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          <input className="ui-input ffc-pin" name="pincode" value={filterDraft.pincode} onChange={updateFilter} placeholder="Pin code" aria-label="Filter by pin code" />
          <label className="ffc-date">Created from<input className="ui-input" type="date" name="createdFrom" value={filterDraft.createdFrom} onChange={updateFilter} aria-label="Created from date" /></label>
          <label className="ffc-date">Created to<input className="ui-input" type="date" name="createdTo" value={filterDraft.createdTo} onChange={updateFilter} aria-label="Created to date" /></label>
          <div className="ffc-filter-actions"><button className="ui-btn ui-btn--secondary ui-btn--sm" type="button" onClick={applyFilters}><Filter size={14} /> Filter</button><button className="ui-btn ui-btn--ghost ui-btn--sm" type="button" onClick={resetFilters}><RotateCcw size={14} /> Reset</button></div>
        </div>
        {loading ? <p className="ffc-empty">Loading customers…</p>
          : visibleCustomers.length === 0 ? <p className="ffc-empty">{customers.length ? 'No customers match these filters.' : 'No customers yet. Add a customer to get started.'}</p>
            : <div className="ui-table-wrap"><table className="ui-table ffc-table">
              <thead><tr><th>Shop</th><th>Contact</th><th>Address</th><th>GPS Location</th><th>Status</th><th aria-label="Actions" /></tr></thead>
              <tbody>{visibleCustomers.map((customer) => <tr key={customer.customer_id} className={customer.is_active ? '' : 'is-inactive'}>
                <td><span className="ffc-shop"><span className="ffc-mark">{String(customer.shop_name || customer.customer_name || '?').slice(0, 1).toUpperCase()}</span><span><b>{customer.shop_name}</b><small>{customer.customer_name}</small></span></span></td>
                <td><span className="ffc-contact"><a href={`tel:${customer.mobile_number}`}>{customer.mobile_number}</a><a href={`mailto:${customer.email}`}>{customer.email}</a></span></td>
                <td><span className="ffc-address">{customer.address}<small>PIN {customer.pincode}</small></span></td>
                <td>{customer.latitude != null && customer.longitude != null ? <a className="ffc-map" href={`https://maps.google.com/?q=${customer.latitude},${customer.longitude}`} target="_blank" rel="noreferrer" title={`${customer.latitude}, ${customer.longitude}`}><MapPin size={13} /> View map</a> : <span className="ffc-nogps">GPS not captured</span>}</td>
                <td><StatusChip tone={customer.is_active ? 'ok' : 'muted'} label={customer.is_active ? 'Active' : 'Inactive'} dot /></td>
                <td><div className="ffc-actions">
                  {canEdit && <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm" aria-label={`Edit ${customer.shop_name}`} title="Edit" onClick={() => openEdit(customer)}><Pencil size={15} /></button>}
                  {canEdit && <button type="button" className={`ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm ffc-toggle ${customer.is_active ? 'is-active' : ''}`} aria-label={customer.is_active ? 'Mark inactive' : 'Mark active'} title={customer.is_active ? 'Mark inactive' : 'Mark active'} onClick={() => toggleActive(customer)}>{customer.is_active ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}</button>}
                  {canDelete && <button type="button" className="ui-btn ui-btn--ghost ui-btn--icon ui-btn--sm ffc-delete" aria-label={`Delete ${customer.shop_name}`} title="Delete" onClick={() => deleteCustomer(customer)}><Trash2 size={15} /></button>}
                </div></td>
              </tr>)}</tbody>
            </table></div>}
        {!loading && <nav className="ffc-pager" aria-label="Customer pages"><span>Page {activePage} of {pageCount}</span><div>
          <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={activePage <= 1}>Previous</button>
          {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={activePage === number ? 'page' : undefined} onClick={() => setCurrentPage(number)} className={`ui-btn ui-btn--sm ${activePage === number ? 'ui-btn--primary' : 'ui-btn--ghost'}`}>{number}</button>)}
          <button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))} disabled={activePage >= pageCount}>Next</button>
        </div></nav>}
      </section>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Edit Customer' : 'Add Customer'} subtitle="Field sales customer" footer={<><button className="ui-btn ui-btn--secondary" type="button" onClick={() => setModalOpen(false)}>Cancel</button><button className="ui-btn ui-btn--primary" type="submit" form="ffc-form" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Add Customer'}</button></>}>
        <form id="ffc-form" className="ffc-form" onSubmit={submit}>
          <div className="ffc-row"><label className="ui-field"><span>Customer Name</span><input className="ui-input" name="customerName" value={form.customerName} onChange={updateForm} maxLength="180" required /></label><label className="ui-field"><span>Shop Name</span><input className="ui-input" name="shopName" value={form.shopName} onChange={updateForm} maxLength="180" required /></label></div>
          <div className="ffc-row"><label className="ui-field"><span>Email ID</span><input className="ui-input" type="email" name="email" value={form.email} onChange={updateForm} maxLength="254" required /></label><label className="ui-field"><span>Mobile Number</span><input className="ui-input" type="tel" name="mobileNumber" value={form.mobileNumber} onChange={updateForm} maxLength="30" required /></label></div>
          <label className="ui-field"><span>Address</span><textarea className="ui-input ffc-textarea" name="address" value={form.address} onChange={updateForm} rows="3" maxLength="1000" required /></label>
          <label className="ui-field"><span>Pin Code</span><input className="ui-input" name="pincode" value={form.pincode} onChange={updateForm} maxLength="20" required /></label>
          <div className="ffc-gps"><span className="ffc-gps-icon"><LocateFixed size={18} /></span><div><b>Customer GPS location</b><small>{form.latitude && form.longitude ? `${Number(form.latitude).toFixed(6)}, ${Number(form.longitude).toFixed(6)}` : 'Not captured yet'}</small></div><button type="button" className="ui-btn ui-btn--secondary ui-btn--sm" onClick={captureCustomerGps} disabled={capturingGps}><LocateFixed size={14} />{capturingGps ? 'Getting GPS…' : 'Capture GPS'}</button></div>
        </form>
      </Modal>
    </main>
  );
}
