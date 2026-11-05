/**
 * backend/src/modules/calling/calling.utils.js
 *
 * Phone number helpers shared by calling and the auto dialer.
 */

/** Outside transfer needs E.164, or TCN shows the caller ID as a US number. */
function toE164(raw, countryCode = '91') {
  const text = String(raw || '').trim();
  const digits = text.replace(/\D/g, '');
  if (!digits) return null;
  if (text.startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+${countryCode}${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+${countryCode}${digits.slice(1)}`;
  return digits.startsWith(countryCode) ? `+${digits}` : null;
}

/** TCN wants the 10 local digits; the country goes in a separate field. */
function toLocalNumber(raw, countryCode = '91') {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10 + countryCode.length && digits.startsWith(countryCode)) digits = digits.slice(countryCode.length);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.length === 10 ? digits : null;
}

/** Last 10 digits, for matching numbers saved in different formats. */
function last10(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}

module.exports = { toE164, toLocalNumber, last10 };
