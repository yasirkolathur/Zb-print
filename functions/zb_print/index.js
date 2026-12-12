'use strict';
/**
 * zb_print – Catalyst Advanced I/O function
 * Web portal to print bilingual Tax Invoices and Receipt Vouchers for every Zoho Books
 * organisation the connected Zoho user can access.
 *
 * Environment variables:
 *   ZBP_CLIENT_ID, ZBP_CLIENT_SECRET  Zoho API console client (server-based) with redirect
 *                                     <function url>/oauth/callback
 *   ZBP_ACCOUNTS_SERVER               default https://accounts.zoho.com
 *   ZBP_API_DOMAIN                    default https://www.zohoapis.com
 *   ZBP_ACCESS_KEYS                   comma-separated keys that may open the portal
 *   ZBP_SETUP_KEY                     key required to run the one-time Zoho connection
 *   ZBP_BUCKET                        Stratus bucket for the stored refresh token (default customermiddleware)
 *   ZBP_REFRESH_TOKEN                 optional – if set, used instead of the stored token
 */
const express = require('express');
const path = require('path');
const crypto = require('crypto');

const app = express();
const env = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : d);
const ACCOUNTS = () => env('ZBP_ACCOUNTS_SERVER', 'https://accounts.zoho.com');
const APPS = { books: '/books/v3', inventory: '/inventory/v1' };
const appOf = (req) => (String((req && req.query && req.query.app) || '') === 'inventory' ? 'inventory' : 'books');
const API = (req) => env('ZBP_API_DOMAIN', 'https://www.zohoapis.com') + APPS[appOf(req)];
const SCOPES = 'ZohoBooks.settings.READ,ZohoBooks.invoices.READ,ZohoBooks.contacts.READ,ZohoBooks.customerpayments.READ,' +
  'ZohoInventory.settings.READ,ZohoInventory.invoices.READ,ZohoInventory.contacts.READ,ZohoInventory.customerpayments.READ,' +
  'ZohoBooks.invoices.UPDATE,ZohoInventory.invoices.UPDATE';
const TOKEN_KEY = 'zb_print/oauth.json';

// ---------- token storage (Stratus, with env override) ----------
let catalystLib = null;
try { if (!process.env.ZBP_LOCAL) catalystLib = require('zcatalyst-sdk-node'); } catch (e) { /* local test */ }

async function bucket(req) {
  const cat = catalystLib.initialize(req, { scope: 'admin' });
  return cat.stratus().bucket(env('ZBP_BUCKET', 'customermiddleware'));
}
async function loadRefreshToken(req) {
  if (env('ZBP_REFRESH_TOKEN')) return env('ZBP_REFRESH_TOKEN');
  if (!catalystLib) return null;
  try {
    const b = await bucket(req);
    const obj = await b.getObject(TOKEN_KEY);
    const chunks = [];
    for await (const c of obj) chunks.push(Buffer.from(c));
    return JSON.parse(Buffer.concat(chunks).toString('utf8')).refresh_token || null;
  } catch (e) { return null; }
}
async function readJson(req, key) {
  if (!catalystLib) return null;
  try {
    const obj = await (await bucket(req)).getObject(key);
    const chunks = [];
    for await (const c of obj) chunks.push(Buffer.from(c));
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (e) { return null; }
}
async function writeJson(req, key, data) {
  if (!catalystLib) { memStore[key] = data; return; }
  await (await bucket(req)).putObject(key, JSON.stringify(data));
}
const memStore = {};
const timeKey = (org, id) => 'zb_print/issue-times/' + org + '/' + id + '.json';
async function readIssueTime(req, org, id) {
  if (!catalystLib) return memStore[timeKey(org, id)] || null;
  return readJson(req, timeKey(org, id));
}

async function saveRefreshToken(req, token) {
  const b = await bucket(req);
  await b.putObject(TOKEN_KEY, JSON.stringify({ refresh_token: token, saved: new Date().toISOString() }));
}

// ---------- access token cache ----------
let access = { token: null, exp: 0 };
async function accessToken(req) {
  if (access.token && Date.now() < access.exp - 60000) return access.token;
  const rt = await loadRefreshToken(req);
  if (!rt) { const e = new Error('Zoho Books is not connected yet. Open /setup.'); e.status = 503; throw e; }
  const body = new URLSearchParams({
    refresh_token: rt, client_id: env('ZBP_CLIENT_ID'), client_secret: env('ZBP_CLIENT_SECRET'), grant_type: 'refresh_token'
  });
  const r = await fetch(ACCOUNTS() + '/oauth/v2/token', { method: 'POST', body });
  const j = await r.json();
  if (!j.access_token) { const e = new Error('Zoho token refresh failed: ' + (j.error || r.status)); e.status = 502; throw e; }
  access = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return access.token;
}

async function books(req, p, query, method, body) {
  const url = new URL(API(req) + p);
  Object.entries(query || {}).forEach(([k, v]) => { if (v !== undefined && v !== '') url.searchParams.set(k, v); });
  const opts = { method: method || 'GET', headers: { Authorization: 'Zoho-oauthtoken ' + (await accessToken(req)) } };
  if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.code !== undefined && j.code !== 0)) {
    const e = new Error(j.message || 'Zoho Books error ' + r.status); if (r.status === 401) e.message = 'Zoho ' + appOf(req) + ' access not granted – run /setup again. (' + e.message + ')';
    e.status = r.status === 401 ? 502 : (r.status || 502); throw e;
  }
  return j;
}

// ---------- access control ----------
function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function keyOk(k) {
  const keys = env('ZBP_ACCESS_KEYS', '').split(',').map((s) => s.trim()).filter(Boolean);
  return !!k && keys.some((x) => safeEq(x, k));
}
function requireKey(req, res, next) {
  if (keyOk(req.get('x-zbp-key'))) return next();
  res.status(401).json({ error: 'Access key required' });
}

// ---------- API ----------
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => res.status(e.status || 500).json({ error: e.message }));
const ORG_RE = /^\d{5,20}$/, ID_RE = /^\d{5,30}$/;
const orgOf = (req) => { const o = String(req.query.org || ''); if (!ORG_RE.test(o)) { const e = new Error('Bad organisation'); e.status = 400; throw e; } return o; };
const idOf = (req) => { const i = String(req.params.id || ''); if (!ID_RE.test(i)) { const e = new Error('Bad id'); e.status = 400; throw e; } return i; };

const api = express.Router();
api.use(requireKey);
api.get('/check', (req, res) => res.json({ ok: true }));
api.get('/orgs', wrap(async (req, res) => {
  const j = await books(req, '/organizations');
  const usable = (o) => o.is_org_active !== false && String(o.user_status) !== '3' &&
    !/deleted|inactive|disabled/i.test(String(o.user_status_formatted || '')) &&
    (!o.org_action || o.org_action === 'goto');
  res.json((j.organizations || []).filter(usable).map((o) => ({
    organization_id: o.organization_id, name: o.name, plan: o.plan_name, mode: o.mode
  })));
}));
api.get('/org', wrap(async (req, res) => { const o = orgOf(req); res.json((await books(req, '/organizations/' + o)).organization); }));
// ---------- list filters ----------
const F_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const INV_STATUSES = ['sent', 'draft', 'overdue', 'paid', 'void', 'unpaid', 'partially_paid'];
const PAY_MODES = ['Cash', 'Bank Transfer', 'Check', 'Credit Card', 'Bank Remittance', 'Others'];
function addFilters(req, q, kind) {
  const f = req.query;
  if (F_DATE_RE.test(String(f.from || ''))) q.date_start = f.from;
  if (F_DATE_RE.test(String(f.to || ''))) q.date_end = f.to;
  if (ID_RE.test(String(f.customer_id || ''))) q.customer_id = f.customer_id;
  if (kind === 'invoices' && INV_STATUSES.includes(String(f.status || ''))) q.status = f.status;
  if (kind === 'payments' && PAY_MODES.includes(String(f.mode || ''))) q.payment_mode = f.mode;
  return q;
}

api.get('/invoices', wrap(async (req, res) => {
  const j = await books(req, '/invoices', addFilters(req, {
    organization_id: orgOf(req), search_text: String(req.query.q || '').slice(0, 100), per_page: 50,
    page: Math.max(1, parseInt(req.query.page, 10) || 1), sort_column: 'date', sort_order: 'D'
  }, 'invoices'));
  res.json({
    items: (j.invoices || []).map((i) => ({
      invoice_id: i.invoice_id, invoice_number: i.invoice_number, customer_name: i.customer_name, date: i.date,
      total: i.total, balance: i.balance, status: i.status, currency_code: i.currency_code
    })),
    more: !!(j.page_context && j.page_context.has_more_page)
  });
}));
api.get('/invoices/:id', wrap(async (req, res) => {
  const org = orgOf(req), id = idOf(req);
  const inv = (await books(req, '/invoices/' + id, { organization_id: org })).invoice;
  const t = await readIssueTime(req, org, id);
  if (t && t.date === inv.date) inv.issue_time = t.time;
  res.json(inv);
}));

// Edit: invoice number and date are saved in Zoho; the issue time is kept by the portal.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
api.put('/invoices/:id', express.json({ limit: '10kb' }), wrap(async (req, res) => {
  const org = orgOf(req), id = idOf(req), b = req.body || {};
  // the time is not editable: an issued invoice keeps the time it was recorded with
  const number = String(b.invoice_number || '').trim(), date = String(b.date || ''), time = '';
  if (!number || number.length > 100) { const e = new Error('Invoice number is required'); e.status = 400; throw e; }
  if (!DATE_RE.test(date)) { const e = new Error('Date must be YYYY-MM-DD'); e.status = 400; throw e; }
  if (time && !TIME_RE.test(time)) { const e = new Error('Time must be HH:MM or HH:MM:SS'); e.status = 400; throw e; }
  const cur = (await books(req, '/invoices/' + id, { organization_id: org })).invoice;
  if (cur.invoice_number !== number || cur.date !== date) {
    // send every existing line so Zoho keeps them unchanged
    const lines = (cur.line_items || []).map((li) => {
      const o = { line_item_id: li.line_item_id, description: li.description, rate: li.rate, quantity: li.quantity };
      ['item_id', 'name', 'unit', 'tax_id', 'discount', 'account_id', 'item_order'].forEach((k) => { if (li[k] !== undefined && li[k] !== '') o[k] = li[k]; });
      return o;
    });
    const body = { customer_id: cur.customer_id, invoice_number: number, date: date, line_items: lines };
    if (cur.due_date && cur.due_date < date) body.due_date = date;
    await books(req, '/invoices/' + id, { organization_id: org, ignore_auto_number_generation: cur.invoice_number !== number ? 'true' : '' }, 'PUT', body);
  }
  let timeWarning = '';
  if (time) {
    try { await writeJson(req, timeKey(org, id), { date: date, time: time.length === 5 ? time + ':00' : time, saved: new Date().toISOString() }); }
    catch (e) { timeWarning = 'the time could not be saved (' + e.message + ')'; }
  }
  const inv = (await books(req, '/invoices/' + id, { organization_id: org })).invoice;
  const t = await readIssueTime(req, org, id);
  if (t && t.date === inv.date) inv.issue_time = t.time;
  const warns = [];
  if (timeWarning) warns.push(timeWarning);
  if (Math.abs(Number(inv.total) - Number(cur.total)) > 0.001) warns.push('total changed from ' + cur.total + ' to ' + inv.total);
  if (warns.length) inv.__warning = warns.join('; ');
  res.json(inv);
}));
api.get('/contacts/:id', wrap(async (req, res) => res.json((await books(req, '/contacts/' + idOf(req), { organization_id: orgOf(req) })).contact)));
api.get('/payments', wrap(async (req, res) => {
  const q = { organization_id: orgOf(req), search_text: String(req.query.q || '').slice(0, 100), per_page: 50,
    page: Math.max(1, parseInt(req.query.page, 10) || 1), sort_column: 'date' };
  addFilters(req, q, 'payments');
  const j = await books(req, '/customerpayments', q);
  res.json({
    items: (j.customerpayments || []).map((p) => ({
      payment_id: p.payment_id, payment_number: p.payment_number, customer_name: p.customer_name, customer_id: p.customer_id,
      date: p.date, amount: p.amount, payment_mode: p.payment_mode, invoice_numbers: p.invoice_numbers, currency_code: p.currency_code
    })),
    more: !!(j.page_context && j.page_context.has_more_page)
  });
}));
api.get('/customers', wrap(async (req, res) => {
  const q = { organization_id: orgOf(req), search_text: String(req.query.q || '').slice(0, 100), per_page: 25, sort_column: 'contact_name' };
  if (appOf(req) === 'books') q.contact_type = 'customer';
  const j = await books(req, '/contacts', q);
  res.json((j.contacts || []).filter((c) => !c.contact_type || c.contact_type === 'customer')
    .map((c) => ({ contact_id: c.contact_id, name: c.contact_name || c.company_name })));
}));
api.get('/payments/:id', wrap(async (req, res) => res.json((await books(req, '/customerpayments/' + idOf(req), { organization_id: orgOf(req) })).payment)));

app.use('/api', api);

// ---------- one-time Zoho connection ----------
const fnBase = (req) => (req.get('x-forwarded-proto') || req.protocol) + '://' + req.get('host') + (req.baseUrl || '');
const redirectUri = (req) => env('ZBP_REDIRECT_URI') || fnBase(req).replace(/\/$/, '') + '/oauth/callback';
// state is signed with the setup key so it survives across function instances
const sign = (v) => crypto.createHmac('sha256', env('ZBP_SETUP_KEY', '')).update(v).digest('hex').slice(0, 32);
const newState = () => { const v = Date.now() + '.' + crypto.randomBytes(8).toString('hex'); return v + '.' + sign(v); };
const stateOk = (s) => {
  const p = String(s).split('.'); if (p.length !== 3) return false;
  const v = p[0] + '.' + p[1];
  return safeEq(p[2], sign(v)) && Date.now() - Number(p[0]) < 15 * 60 * 1000;
};

app.get('/setup', (req, res) => {
  if (!env('ZBP_SETUP_KEY') || !safeEq(req.query.key || '', env('ZBP_SETUP_KEY'))) return res.status(403).send('Setup key required');
  const state = newState();
  const u = new URL(ACCOUNTS() + '/oauth/v2/auth');
  u.search = new URLSearchParams({ scope: SCOPES, client_id: env('ZBP_CLIENT_ID'), response_type: 'code',
    access_type: 'offline', prompt: 'consent', redirect_uri: redirectUri(req), state }).toString();
  res.redirect(u.toString());
});
app.get('/oauth/callback', wrap(async (req, res) => {
  if (!stateOk(req.query.state || '')) return res.status(400).send('Link expired – open /setup again.');
  const accounts = req.query['accounts-server'] && /^https:\/\/accounts\.zoho\.[a-z.]+$/.test(req.query['accounts-server'])
    ? req.query['accounts-server'] : ACCOUNTS();
  const body = new URLSearchParams({ code: String(req.query.code || ''), client_id: env('ZBP_CLIENT_ID'),
    client_secret: env('ZBP_CLIENT_SECRET'), redirect_uri: redirectUri(req), grant_type: 'authorization_code' });
  const r = await fetch(accounts + '/oauth/v2/token', { method: 'POST', body });
  const j = await r.json();
  if (!j.refresh_token) return res.status(400).send('Zoho did not return a refresh token: ' + (j.error || 'unknown'));
  await saveRefreshToken(req, j.refresh_token);
  access = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  res.send('<meta name="viewport" content="width=device-width"><h3 style="font-family:Arial">Zoho Books connected. You can close this tab and open the print portal.</h3>');
}));

// ---------- static portal ----------
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', maxAge: '1h' }));

module.exports = app;
