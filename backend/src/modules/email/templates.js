/**
 * backend/src/modules/email/templates.js
 *
 * Renders outbox rows into { html, text } at send time. Every dynamic value is
 * HTML-escaped; links are only taken from server-built payload fields
 * (app_url / portal_url), validated as http(s).
 */

const BRAND = {
  accent: '#f26b38',
  text: '#0f172a',
  muted: '#64748b',
  border: '#e2e8f0',
  surface: '#f8fafc',
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const safeUrl = (url) => (typeof url === 'string' && /^https?:\/\/[^\s"'<>]+$/i.test(url) ? url : null);

const priorityLabel = (p) => (p ? String(p).charAt(0).toUpperCase() + String(p).slice(1).toLowerCase() : null);

/** Per-template content: heading, paragraphs, detail rows, optional quote and call to action. */
const CONTENT = {
  ticket_received: (p) => ({
    heading: 'We have received your ticket',
    paragraphs: [
      `Hi ${p.recipient_name || 'there'}, thank you for contacting support. Your ticket has been logged and our team will respond as soon as possible.`,
    ],
    cta: { label: 'View your ticket', url: p.portal_url, staff: false },
  }),
  agent_replied: (p) => ({
    heading: 'Support replied to your ticket',
    paragraphs: [`Hi ${p.recipient_name || 'there'}, our support team has replied to your ticket.`],
    quote: p.preview,
    cta: { label: 'Read and reply', url: p.portal_url, staff: false },
  }),
  waiting_for_client: (p) => ({
    heading: 'Action required on your ticket',
    paragraphs: [`Hi ${p.recipient_name || 'there'}, our support team needs more information from you to continue.`],
    quote: p.preview,
    cta: { label: 'Respond now', url: p.portal_url, staff: false },
  }),
  ticket_resolved: (p) => ({
    heading: 'Your ticket has been resolved',
    paragraphs: [`Hi ${p.recipient_name || 'there'}, your ticket has been marked as resolved. If the issue persists you can reopen it from the support portal.`],
    quote: p.resolution_summary,
    quoteLabel: 'Resolution summary',
    cta: { label: 'Review resolution', url: p.portal_url, staff: false },
  }),
  ticket_needs_review: (p) => ({
    heading: 'New ticket needs classification',
    paragraphs: [`A client submitted a ticket under “Other / Not Listed”. It needs to be classified before it can be routed.`],
    cta: { label: 'Open ticket queue', url: p.app_url, staff: true },
  }),
  ticket_assigned: (p) => ({
    heading: p.is_reassignment ? 'A ticket was reassigned to you' : 'A new ticket was assigned to you',
    paragraphs: [`Please review the ticket and respond within its SLA.`],
    cta: { label: 'Open ticket', url: p.app_url, staff: true },
  }),
  ticket_escalated: (p) => ({
    heading: 'Ticket escalated to the Concern Queue',
    paragraphs: [`Automatic assignment could not place this ticket: ${p.reason_label || p.reason}.`],
    cta: { label: 'Open Concern Queue', url: p.app_url, staff: true },
  }),
  sla_manager_escalation: (p) => ({
    heading: 'SLA breach: action required',
    paragraphs: [
      `The First Response SLA was breached${p.assigned_user_name ? ` for a ticket assigned to ${p.assigned_user_name}` : ''}.`,
      `You have a grace period of ${p.grace_minutes} working minutes before it escalates to the Super Admin Concern Queue.`,
    ],
    cta: { label: 'Open ticket', url: p.app_url, staff: true },
  }),
  sla_super_admin_escalation: (p) => ({
    heading: p.reason_title || 'SLA escalation',
    paragraphs: [p.reason_body].filter(Boolean),
    extraRows: [
      ['Assigned to', p.assigned_user_name],
      ['Reporting manager', p.manager_name],
    ],
    cta: { label: 'Open Concern Queue', url: p.app_url, staff: true },
  }),
  client_replied: (p) => ({
    heading: 'New client reply',
    paragraphs: [
      `${p.client_name || 'The client'} replied to the ticket.`,
      p.assigned ? null : 'This ticket is not assigned yet.',
    ].filter(Boolean),
    quote: p.preview,
    cta: { label: 'Open ticket', url: p.app_url, staff: true },
  }),
  ticket_handover: (p) => ({
    heading: 'A ticket was handed over to you',
    paragraphs: [
      `${p.from_user_name || 'The previous assignee'} went off shift, so this open ticket was reassigned to you to keep its SLA on track.`,
    ],
    cta: { label: 'Open ticket', url: p.app_url, staff: true },
  }),
  ticket_reopened: (p) => ({
    heading: 'Ticket reopened by client',
    paragraphs: [`${p.client_name || 'The client'} reopened this ticket.`],
    quote: p.reason,
    quoteLabel: 'Reason',
    cta: { label: 'Open ticket', url: p.app_url, staff: true },
  }),
  ticket_closed: (p) => ({
    heading: 'Ticket closed by client',
    paragraphs: [`${p.client_name || 'The client'} confirmed the resolution and closed this ticket.`],
    cta: { label: 'Open ticket', url: p.app_url, staff: true },
  }),
};

function render(template, payload = {}, { fromName = 'Support' } = {}) {
  const build = CONTENT[template];
  if (!build) throw new Error(`Unknown email template: ${template}`);
  const c = build(payload);
  const t = payload.ticket || {};
  const rows = [
    ['Ticket', t.ticket_number],
    ['Subject', t.subject],
    ['Priority', priorityLabel(t.priority)],
    ['Department', t.department_name],
    ...(c.extraRows || []),
  ].filter(([, v]) => v);
  const ctaUrl = safeUrl(c.cta?.url);
  const footer = c.cta?.staff
    ? 'You are receiving this because of your role in the One CRM support workflow.'
    : 'This mailbox is not monitored. Please reply from the support portal so your response is added to the ticket.';

  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(c.heading)}</title></head>
<body style="margin:0;padding:0;background:${BRAND.surface};font-family:Segoe UI,Arial,sans-serif;color:${BRAND.text};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.surface};padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid ${BRAND.border};border-radius:12px;">
        <tr><td style="padding:18px 24px;border-bottom:3px solid ${BRAND.accent};font-size:16px;font-weight:700;">${escapeHtml(fromName)}</td></tr>
        <tr><td style="padding:24px;">
          <h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;">${escapeHtml(c.heading)}</h1>
          ${c.paragraphs.map((para) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;">${escapeHtml(para)}</p>`).join('')}
          ${rows.length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:12px 0;border:1px solid ${BRAND.border};border-radius:8px;font-size:13px;">
            ${rows.map(([k, v]) => `<tr><td style="padding:8px 12px;color:${BRAND.muted};width:130px;border-bottom:1px solid ${BRAND.border};">${escapeHtml(k)}</td><td style="padding:8px 12px;border-bottom:1px solid ${BRAND.border};">${escapeHtml(v)}</td></tr>`).join('')}
          </table>` : ''}
          ${c.quote ? `<div style="margin:14px 0;padding:12px 14px;background:${BRAND.surface};border-left:3px solid ${BRAND.accent};font-size:13px;line-height:1.6;">
            ${c.quoteLabel ? `<div style="font-weight:700;margin-bottom:4px;">${escapeHtml(c.quoteLabel)}</div>` : ''}${escapeHtml(c.quote)}</div>` : ''}
          ${ctaUrl ? `<p style="margin:20px 0 4px;"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:${BRAND.accent};color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:10px 18px;border-radius:8px;">${escapeHtml(c.cta.label)}</a></p>` : ''}
        </td></tr>
        <tr><td style="padding:14px 24px;border-top:1px solid ${BRAND.border};font-size:12px;color:${BRAND.muted};">${escapeHtml(footer)}</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  const text = [
    c.heading,
    '',
    ...c.paragraphs,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(c.quote ? ['', `${c.quoteLabel || 'Message'}:`, c.quote] : []),
    ...(ctaUrl ? ['', `${c.cta.label}: ${ctaUrl}`] : []),
    '',
    '—',
    footer,
  ].join('\n');

  return { html, text };
}

module.exports = { render, escapeHtml, TEMPLATES: Object.keys(CONTENT) };
