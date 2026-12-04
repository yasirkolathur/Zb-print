/* Data source for the hosted portal: calls this function's own /api routes. */
(function (root) {
  'use strict';
  var KEY = 'zbp_key';
  function getKey() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return root.__zbpKey || ''; } }
  function setKey(k) { try { localStorage.setItem(KEY, k); } catch (e) { root.__zbpKey = k; } }

  async function call(path, params, method, body) {
    var u = new URL('api/' + path, location.href);
    Object.keys(params || {}).forEach(function (k) { if (params[k] !== undefined && params[k] !== '') u.searchParams.set(k, params[k]); });
    var opts = { method: method || 'GET', headers: { 'x-zbp-key': getKey() } };
    if (body) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    var r = await fetch(u, opts);
    var j = await r.json().catch(function () { return {}; });
    if (r.status === 401) { var e = new Error('Access key needed'); e.auth = true; throw e; }
    if (!r.ok) throw new Error(j.error || ('Error ' + r.status));
    return j;
  }

  root.ZBApi = { call: call, getKey: getKey, setKey: setKey };

  root.ZBSourceApi = function (org, ctx, app) {
    var q = { org: org, app: app || 'books' };
    return {
      context: async function () { return ctx; },
      org: function () { return call('org', q); },
      invoice: function (id) { return call('invoices/' + id, q); },
      saveInvoice: function (id, data) { return call('invoices/' + id, q, 'PUT', data); },
      contact: function (id) { return id ? call('contacts/' + id, q) : Promise.resolve(null); },
      payment: function (id) { return call('payments/' + id, q); },
      customerPayments: async function (cid) { return (await call('payments', { org: org, app: q.app, customer_id: cid })).items; }
    };
  };
})(window);
