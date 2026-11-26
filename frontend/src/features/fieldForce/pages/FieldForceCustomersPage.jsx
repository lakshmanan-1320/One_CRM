import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Filter, LocateFixed, MapPin, Pencil, Plus, RotateCcw, Search, Store, Trash2, ToggleLeft, ToggleRight, Users, UserCheck, X } from 'lucide-react';
import { toast } from 'react-toastify';
import axiosClient from '../../../api/axiosClient';
import { useAuth } from '../../../hooks/useAuth';
import '../../../pages/TasksPage.css';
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

  return (
    <main className="tasks-page ff-customers-page">
      <section className="page-head">
        <div><span className="eyebrow">FIELD FORCE MANAGEMENT</span><h1>Customers</h1><p>Manage customer and shop contact details for field sales.</p></div>
        {canCreate && <button className="primary tasks-add-button" type="button" onClick={openCreate}><Plus size={17} /> Add Customer</button>}
      </section>

      <section className="tasks-metrics" aria-label="Customer summary">
        <article className="tasks-metric-card"><span className="tasks-metric-icon blue"><Users size={19} /></span><div><strong>{metrics.total}</strong><span>Total Customers</span></div></article>
        <article className="tasks-metric-card"><span className="tasks-metric-icon green"><UserCheck size={19} /></span><div><strong>{metrics.active}</strong><span>Active</span></div></article>
        <article className="tasks-metric-card"><span className="tasks-metric-icon amber"><Store size={19} /></span><div><strong>{metrics.inactive}</strong><span>Inactive</span></div></article>
        <article className="tasks-metric-card"><span className="tasks-metric-icon violet"><Filter size={19} /></span><div><strong>{filteredCustomers.length}</strong><span>Matching Filters</span></div></article>
      </section>

      <section className="tasks-filters ff-customer-filters" aria-label="Filter customers">
        <label className="tasks-search"><Search size={17} /><input name="search" value={filterDraft.search} onChange={updateFilter} placeholder="Search customers" aria-label="Search customers" /></label>
        <select name="status" value={filterDraft.status} onChange={updateFilter} aria-label="Filter by status"><option value="">All Status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        <input className="ff-customer-filter-input" name="pincode" value={filterDraft.pincode} onChange={updateFilter} placeholder="Pin code" aria-label="Filter by pin code" />
        <label className="ff-customer-date-filter">Created from<input type="date" name="createdFrom" value={filterDraft.createdFrom} onChange={updateFilter} aria-label="Created from date" /></label>
        <label className="ff-customer-date-filter">Created to<input type="date" name="createdTo" value={filterDraft.createdTo} onChange={updateFilter} aria-label="Created to date" /></label>
        <button className="tasks-filter-apply" type="button" onClick={applyFilters}><Filter size={15} /> Filter</button>
        <button className="tasks-filter-reset" type="button" onClick={resetFilters}><RotateCcw size={15} /> Reset</button>
      </section>

      <div className="card table-card tasks-table-card ff-customers-table-card">
        <table>
          <thead><tr><th>Customer Name</th><th>Shop Name</th><th>Email</th><th>Mobile Number</th><th>Address</th><th>Pin Code</th><th>GPS Location</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan="9" className="empty">Loading customers…</td></tr>
              : visibleCustomers.length === 0 ? <tr><td colSpan="9" className="empty">{customers.length ? 'No customers match these filters.' : 'No customers yet. Add a customer to get started.'}</td></tr>
                : visibleCustomers.map((customer) => (
                  <tr key={customer.customer_id}>
                    <td><b>{customer.customer_name}</b></td><td>{customer.shop_name}</td><td>{customer.email}</td><td>{customer.mobile_number}</td>
                    <td className="ff-customer-address">{customer.address}</td><td>{customer.pincode}</td>
                    <td>{customer.latitude != null && customer.longitude != null ? <a className="ff-customer-map-link" href={`https://maps.google.com/?q=${customer.latitude},${customer.longitude}`} target="_blank" rel="noreferrer" title={`${customer.latitude}, ${customer.longitude}`}><MapPin size={14} /> View map</a> : <span className="ff-customer-no-gps">GPS not captured</span>}</td>
                    <td><span className={`pill ${customer.is_active ? 'green' : 'muted'}`}>{customer.is_active ? 'Active' : 'Inactive'}</span></td>
                    <td><div className="tasks-actions">
                      {canEdit && <button type="button" aria-label={`Edit ${customer.shop_name}`} title="Edit" onClick={() => openEdit(customer)}><Pencil size={16} /></button>}
                      {canEdit && <button type="button" className={customer.is_active ? 'tasks-status-active' : 'tasks-status-inactive'} aria-label={customer.is_active ? 'Mark inactive' : 'Mark active'} title={customer.is_active ? 'Mark inactive' : 'Mark active'} onClick={() => toggleActive(customer)}>{customer.is_active ? <ToggleRight size={19} /> : <ToggleLeft size={19} />}</button>}
                      {canDelete && <button type="button" className="ff-customer-delete" aria-label={`Delete ${customer.shop_name}`} title="Delete" onClick={() => deleteCustomer(customer)}><Trash2 size={16} /></button>}
                    </div></td>
                  </tr>
                ))}
          </tbody>
        </table>
        {!loading && <div className="tasks-pagination" aria-label="Customer pages"><span className="muted">Page {activePage} of {pageCount}</span>
          <button type="button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={activePage <= 1}>Previous</button>
          {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={activePage === number ? 'page' : undefined} onClick={() => setCurrentPage(number)} className={activePage === number ? 'active' : ''}>{number}</button>)}
          <button type="button" onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))} disabled={activePage >= pageCount}>Next</button>
        </div>}
      </div>

      {modalOpen && <div className="tasks-modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
        <section className="tasks-modal ff-customer-modal" role="dialog" aria-modal="true" aria-labelledby="customer-modal-title">
          <header><div><span className="eyebrow">FIELD SALES CUSTOMER</span><h2 id="customer-modal-title">{editingId ? 'Edit Customer' : 'Add Customer'}</h2></div><button className="tasks-close" type="button" aria-label="Close" onClick={() => setModalOpen(false)}><X size={19} /></button></header>
          <form onSubmit={submit}>
            <div className="tasks-form-row"><label>Customer Name<input name="customerName" value={form.customerName} onChange={updateForm} maxLength="180" required /></label><label>Shop Name<input name="shopName" value={form.shopName} onChange={updateForm} maxLength="180" required /></label></div>
            <div className="tasks-form-row"><label>Email ID<input type="email" name="email" value={form.email} onChange={updateForm} maxLength="254" required /></label><label>Mobile Number<input type="tel" name="mobileNumber" value={form.mobileNumber} onChange={updateForm} maxLength="30" required /></label></div>
            <label>Address<textarea name="address" value={form.address} onChange={updateForm} rows="3" maxLength="1000" required /></label>
            <label>Pin Code<input name="pincode" value={form.pincode} onChange={updateForm} maxLength="20" required /></label>
            <div className="ff-customer-gps-panel"><div><b>Customer GPS location</b><small>{form.latitude && form.longitude ? `${Number(form.latitude).toFixed(6)}, ${Number(form.longitude).toFixed(6)}` : 'Not captured yet'}</small></div><button type="button" className="tasks-filter-apply" onClick={captureCustomerGps} disabled={capturingGps}><LocateFixed size={15} />{capturingGps ? 'Getting GPS…' : 'Capture GPS'}</button></div>
            <footer><button className="tasks-cancel" type="button" onClick={() => setModalOpen(false)}>Cancel</button><button className="primary" type="submit" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save Changes' : 'Add Customer'}</button></footer>
          </form>
        </section>
      </div>}
    </main>
  );
}
