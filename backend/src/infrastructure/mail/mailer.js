/**
 * backend/src/infrastructure/mail/mailer.js
 *
 * Pooled SMTP transport (nodemailer). Rebuilt automatically when the SMTP
 * settings change (e.g. saved from System Settings), so no restart is needed.
 * Only the email worker and explicit Super Admin test actions send mail.
 */

const nodemailer = require('nodemailer');
const { getMailConfig } = require('../../modules/email/mail.config');

let transport = null;
let transportFingerprint = null;
let testTransport = null;

const fingerprintOf = (cfg) => JSON.stringify([cfg.host, cfg.port, cfg.encryption, cfg.user, cfg.pass]);

function buildTransport(cfg) {
  const encryption = cfg.encryption || (cfg.secure ? 'ssl' : 'starttls');
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: encryption === 'ssl',          // implicit TLS (465)
    requireTLS: encryption === 'starttls', // must upgrade (587)
    ignoreTLS: encryption === 'none',
    auth: { user: cfg.user, pass: cfg.pass },
    pool: true,
    maxConnections: 1,
    maxMessages: 50,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
  });
}

function getTransport() {
  if (testTransport) return testTransport;
  const cfg = getMailConfig();
  const fingerprint = fingerprintOf(cfg);
  if (!transport || fingerprint !== transportFingerprint) {
    if (transport) transport.close();
    transport = buildTransport(cfg);
    transportFingerprint = fingerprint;
  }
  return transport;
}

/** Tests inject a fake transport ({ sendMail }) to avoid real SMTP. */
function setTransportForTesting(fake) {
  testTransport = fake;
}

/** Checks SMTP connectivity + credentials without sending a message. */
async function verifyTransport(cfg = null) {
  const t = cfg ? buildTransport(cfg) : getTransport();
  try {
    await t.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, code: err.code || null, responseCode: err.responseCode || null, message: err.message };
  } finally {
    if (cfg) t.close();
  }
}

function closeTransport() {
  if (transport) {
    transport.close();
    transport = null;
    transportFingerprint = null;
  }
}

module.exports = { getTransport, setTransportForTesting, verifyTransport, closeTransport, buildTransport };
