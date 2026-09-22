/**
 * frontend/src/features/clients/components/ClientAdminForm.jsx
 *
 * Form section for capturing the initial Client Administrator credentials.
 * Automatically configured with full tenant permissions by backend provisioning.
 */

import React from 'react';
import { ShieldCheck, Mail, Phone, User } from 'lucide-react';
import { FormSection } from '../../../components/form/FormSection';
import { FormInput } from '../../../components/form/FormInput';
import { PasswordInput } from '../../../components/form/PasswordInput';

export function ClientAdminForm({
  formData,
  errors = {},
  onChange,
  disabled = false,
}) {
  const handleChange = (e) => {
    const { name, value } = e.target;
    onChange(name, value);
  };

  return (
    <FormSection
      title="Initial Client Admin"
      description="Primary administrator user for this client organization. Backend securely hashes password using bcrypt."
      icon={ShieldCheck}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '16px 24px',
        }}
      >
        {/* Admin First Name */}
        <FormInput
          label="First Name"
          name="admin_first_name"
          value={formData.admin_first_name}
          onChange={handleChange}
          placeholder="e.g. John"
          required
          disabled={disabled}
          error={errors.admin_first_name}
          icon={User}
          autoComplete="given-name"
        />

        {/* Admin Last Name */}
        <FormInput
          label="Last Name"
          name="admin_last_name"
          value={formData.admin_last_name}
          onChange={handleChange}
          placeholder="e.g. Doe"
          disabled={disabled}
          error={errors.admin_last_name}
          autoComplete="family-name"
        />

        {/* Admin Email */}
        <FormInput
          label="Admin Login Email"
          name="admin_email"
          type="email"
          value={formData.admin_email}
          onChange={handleChange}
          placeholder="e.g. admin@company.com"
          required
          disabled={disabled}
          error={errors.admin_email}
          icon={Mail}
          helperText="Will be used by the Client Admin to log in"
          autoComplete="email"
        />

        {/* Admin Phone */}
        <FormInput
          label="Admin Contact Phone"
          name="admin_phone"
          type="tel"
          value={formData.admin_phone}
          onChange={handleChange}
          placeholder="e.g. +919876543210"
          disabled={disabled}
          error={errors.admin_phone}
          icon={Phone}
          autoComplete="tel"
        />

        {/* Initial Password (Full Width) */}
        <div style={{ gridColumn: '1 / -1' }}>
          <PasswordInput
            label="Initial Password"
            name="admin_password"
            value={formData.admin_password}
            onChange={handleChange}
            placeholder="e.g. Temp@12345"
            required
            disabled={disabled}
            error={errors.admin_password}
            helperText="Minimum 8 characters. Directly hashed with bcrypt into the tenant database; never stored in plaintext."
            autoComplete="new-password"
          />
        </div>
      </div>
    </FormSection>
  );
}

export default ClientAdminForm;
