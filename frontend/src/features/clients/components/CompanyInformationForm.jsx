/**
 * frontend/src/features/clients/components/CompanyInformationForm.jsx
 *
 * Reusable company information form section.
 * Renders enterprise fields in a balanced, responsive 2-column grid.
 */

import React from 'react';
import { Building2, Globe, Mail, Phone } from 'lucide-react';
import { FormSection } from '../../../components/form/FormSection';
import { FormInput } from '../../../components/form/FormInput';
import { FormSelect } from '../../../components/form/FormSelect';
import { FormTextarea } from '../../../components/form/FormTextarea';

export const INDUSTRY_OPTIONS = [
  { value: 'education', label: 'Education & EdTech' },
  { value: 'bfsi', label: 'BFSI & Fintech' },
  { value: 'technology', label: 'Software & Technology' },
  { value: 'healthcare', label: 'Healthcare & Pharma' },
  { value: 'real_estate', label: 'Real Estate & Infrastructure' },
  { value: 'retail', label: 'Retail & E-Commerce' },
  { value: 'manufacturing', label: 'Manufacturing & Logistics' },
  { value: 'general', label: 'General / Multi-industry' },
];

export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST +05:30)' },
  { value: 'UTC', label: 'UTC (GMT +00:00)' },
  { value: 'America/New_York', label: 'America/New_York (EST -05:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT +01:00)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST +04:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT +08:00)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST +10:00)' },
];

export const CURRENCY_OPTIONS = [
  { value: 'INR', label: 'INR (₹ Indian Rupee)' },
  { value: 'USD', label: 'USD ($ US Dollar)' },
  { value: 'EUR', label: 'EUR (€ Euro)' },
  { value: 'GBP', label: 'GBP (£ British Pound)' },
  { value: 'AED', label: 'AED (د.إ UAE Dirham)' },
  { value: 'SGD', label: 'SGD (S$ Singapore Dollar)' },
];

export function CompanyInformationForm({
  formData,
  errors = {},
  onChange,
  disabled = false,
}) {
  const handleChange = (e) => {
    const { name, value } = e.target;
    onChange(name, value);
  };

  const handleCompanyCodeChange = (e) => {
    const rawVal = e.target.value;
    const cleanVal = rawVal.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    onChange('company_code', cleanVal);

    // Auto-suggest domain if not already customized
    if (cleanVal && (!formData.domain || formData.domain.endsWith('.yourcrm.com'))) {
      onChange('domain', `${cleanVal.toLowerCase()}.yourcrm.com`);
    }
  };

  return (
    <FormSection
      title="Company Information"
      description="Corporate entity profile, contact details, domain address, and localization preferences."
      icon={Building2}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '16px 24px',
        }}
      >
        {/* Row 1: Company Name & Company Code */}
        <FormInput
          label="Company Name"
          name="company_name"
          value={formData.company_name}
          onChange={handleChange}
          placeholder="e.g. ABC Technologies Pvt Ltd"
          required
          disabled={disabled}
          error={errors.company_name}
        />

        <FormInput
          label="Company Code"
          name="company_code"
          value={formData.company_code}
          onChange={handleCompanyCodeChange}
          placeholder="e.g. ABC001"
          required
          disabled={disabled}
          error={errors.company_code}
          helperText="Alphanumeric, dash, or underscore (used for workspace identifier)"
          maxLength={80}
        />

        {/* Row 2: Industry & Company Email */}
        <FormSelect
          label="Industry"
          name="industry"
          value={formData.industry}
          onChange={handleChange}
          options={INDUSTRY_OPTIONS}
          required
          disabled={disabled}
          error={errors.industry}
        />

        <FormInput
          label="Company Email"
          name="company_email"
          type="email"
          value={formData.company_email}
          onChange={handleChange}
          placeholder="e.g. admin@abc.com"
          required
          disabled={disabled}
          error={errors.company_email}
          icon={Mail}
          autoComplete="email"
        />

        {/* Row 3: Company Phone & Website */}
        <FormInput
          label="Company Phone"
          name="company_phone"
          type="tel"
          value={formData.company_phone}
          onChange={handleChange}
          placeholder="e.g. +919876543210"
          required
          disabled={disabled}
          error={errors.company_phone}
          icon={Phone}
          autoComplete="tel"
        />

        <FormInput
          label="Website"
          name="website"
          type="url"
          value={formData.website}
          onChange={handleChange}
          placeholder="e.g. https://abc.com"
          disabled={disabled}
          error={errors.website}
          icon={Globe}
        />

        {/* Row 4: Country & State */}
        <FormInput
          label="Country"
          name="country"
          value={formData.country}
          onChange={handleChange}
          placeholder="e.g. India"
          required
          disabled={disabled}
          error={errors.country}
        />

        <FormInput
          label="State / Province"
          name="state"
          value={formData.state}
          onChange={handleChange}
          placeholder="e.g. Tamil Nadu"
          disabled={disabled}
          error={errors.state}
        />

        {/* Row 5: City & Postal Code */}
        <FormInput
          label="City"
          name="city"
          value={formData.city}
          onChange={handleChange}
          placeholder="e.g. Chennai"
          disabled={disabled}
          error={errors.city}
        />

        <FormInput
          label="Postal / ZIP Code"
          name="postal_code"
          value={formData.postal_code}
          onChange={handleChange}
          placeholder="e.g. 600040"
          disabled={disabled}
          error={errors.postal_code}
        />

        {/* Row 6: Timezone & Currency */}
        <FormSelect
          label="Timezone"
          name="timezone"
          value={formData.timezone}
          onChange={handleChange}
          options={TIMEZONE_OPTIONS}
          required
          disabled={disabled}
          error={errors.timezone}
        />

        <FormSelect
          label="Currency"
          name="currency"
          value={formData.currency}
          onChange={handleChange}
          options={CURRENCY_OPTIONS}
          required
          disabled={disabled}
          error={errors.currency}
        />

        {/* Row 7: Domain (Subdomain / Hostname) */}
        <div style={{ gridColumn: '1 / -1' }}>
          <FormInput
            label="Workspace Domain"
            name="domain"
            value={formData.domain}
            onChange={(e) => onChange('domain', e.target.value.toLowerCase().trim())}
            placeholder="e.g. abc.yourcrm.com"
            required
            disabled={disabled}
            error={errors.domain}
            icon={Globe}
            helperText="Hostname for tenant resolution (do not include https:// or slashes)"
          />
        </div>

        {/* Row 8: Address (Full Width Textarea) */}
        <div style={{ gridColumn: '1 / -1' }}>
          <FormTextarea
            label="Registered Address"
            name="address"
            value={formData.address}
            onChange={handleChange}
            placeholder="e.g. Anna Nagar, Chennai, Tamil Nadu, India"
            disabled={disabled}
            error={errors.address}
            rows={2}
          />
        </div>
      </div>
    </FormSection>
  );
}

export default CompanyInformationForm;
