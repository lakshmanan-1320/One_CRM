const express = require('express');
const mailbox = require('./mailbox.service');

const router = express.Router();
const PIXEL = Buffer.from('R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=', 'base64');
function safeResponse(res) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
}

router.get('/open', async (req, res) => {
  safeResponse(res);
  try { await mailbox.trackCampaignOpen(req.query.token); }
  catch (error) { if (error.status >= 500) console.warn('[mail-campaign] Open tracking unavailable:', error.message); }
  return res.type('gif').send(PIXEL);
});

router.get('/click', async (req, res) => {
  safeResponse(res);
  try { return res.redirect(302, await mailbox.trackCampaignClick(req.query.token)); }
  catch (error) { return res.status(error.status || 400).type('text/plain').send('This campaign link is invalid or expired.'); }
});

router.get('/unsubscribe', async (req, res) => {
  safeResponse(res);
  try { return res.type('html').send(await mailbox.unsubscribeLanding(req.query.token)); }
  catch (error) { return res.status(error.status || 400).type('text/plain').send('This unsubscribe link is invalid or expired.'); }
});

router.post('/unsubscribe', async (req, res) => {
  safeResponse(res);
  try { return res.type('html').send(await mailbox.applyEmailUnsubscribe(req.query.token || req.body?.token)); }
  catch (error) { return res.status(error.status || 400).type('text/plain').send('We could not process this unsubscribe request. Please contact the sender.'); }
});

module.exports = router;
