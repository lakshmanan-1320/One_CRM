/**
 * frontend/src/utils/branding.js
 *
 * Company logo helpers shared by Company Profile, the sidebar and Super Admin
 * client screens. The server re-checks every upload; these checks only give
 * instant feedback.
 */

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');

export const LOGO_ACCEPT = '.png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml';
export const LOGO_MAX_BYTES = 1024 * 1024;

/** Turns an API-relative asset path (/api/branding/...) into a full URL. */
export function assetUrl(url) {
  if (!url) return null;
  return /^https?:\/\//i.test(url) ? url : `${API_ORIGIN}${url}`;
}

/** Returns an error message, or null when the file looks like an acceptable logo. */
export function checkLogoFile(file) {
  if (!file) return 'Choose a logo file.';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!['png', 'jpg', 'jpeg', 'webp', 'svg'].includes(ext)) return 'Logo must be a PNG, JPG, WebP or SVG image.';
  if (file.size > LOGO_MAX_BYTES) return 'Logo must be 1 MB or smaller.';
  return null;
}

/** Reads a File as { file_name, file_type, file_content_base64 } for the logo APIs. */
export function readLogoFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      file_name: file.name,
      file_type: file.type || undefined,
      file_content_base64: String(reader.result || ''),
    });
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(file);
  });
}

/** Initials shown when a company has no logo. */
export function companyInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'C';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}
