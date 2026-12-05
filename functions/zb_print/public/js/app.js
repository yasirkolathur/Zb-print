/* ZB Print – app shell: toolbar, data loading, print / PDF.
   mode: 'invoice'  -> opened from an invoice (Tax invoice + receipt for its payments)
         'customer' -> opened from a customer (receipt vouchers for their payments)
   source: object with async methods org(), invoice(), contact(id), payment(id), customerPayments(customerId), context() */
(function (root) {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var state = { doc: 'invoice', payId: '', data: {} };

  function msg(text, err) {
    var m = $('#msg');
    m.textContent = text || '';
    m.className = 'msg' + (err ? ' err' : '');
    m.style.display = text ? 'block' : 'none';
  }

  function fit() {
    var page = $('#page'), stage = $('#stage');
    if (!page.firstChild) return;
    page.style.transform = 'none';
    var w = page.firstChild.getBoundingClientRect().width;
    var avail = stage.clientWidth - 24;
    var s = Math.min(1, avail / w);
    page.style.transform = s < 1 ? 'scale(' + s + ')' : 'none';
    page.style.height = s < 1 ? (page.firstChild.getBoundingClientRect().height) + 'px' : '';
    page.style.marginBottom = s < 1 ? '0' : '';
  }

  function render() {
    var d = state.data, html = '';
    if (state.doc === 'invoice') {
      html = (root.ZBTemplates || ZBPrint).renderInvoice(d.org, d.invoice, d.contact);
    } else {
      var pay = state.payId ? d.payments[state.payId] : blankPayment();
      html = (root.ZBTemplates || ZBPrint).renderReceipt(d.org, pay, state.payId ? (d.payContact || d.contact) : d.contact);
    }
    $('#page').innerHTML = html;
    document.querySelectorAll('.tab').forEach(function (t) { t.classList.toggle('on', t.dataset.doc === state.doc); });
    $('#paysel').style.display = state.doc === 'receipt' ? '' : 'none';
    fillTemplateSelect();
    var eb = document.getElementById('btnEdit'); if (eb) eb.style.display = state.doc === 'invoice' && state.data.invoice ? '' : 'none';
    setTimeout(fit, 30);
  }

  function fillTemplateSelect() {
    var sel = document.getElementById('tplsel'), T = root.ZBTemplates;
    if (!sel || !T) return;
    var list = state.doc === 'invoice' ? T.invoiceList : T.receiptList;
    var cur = state.doc === 'invoice' ? T.getInvoice() : T.getReceipt();
    sel.innerHTML = list.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === cur ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
    sel.onchange = function () {
      if (state.doc === 'invoice') T.setInvoice(this.value); else T.setReceipt(this.value);
      render();
    };
  }

  function blankPayment() {
    var d = state.data, inv = d.invoice;
    if (!inv) return { customer_name: d.contact ? d.contact.contact_name : '', currency_code: d.org.currency_code };
    return {
      customer_name: inv.customer_name, currency_code: inv.currency_code, amount: inv.balance,
      date: new Date().toISOString().slice(0, 10),
      invoices: [{ invoice_number: inv.invoice_number, amount_applied: inv.balance }]
    };
  }

  function fillPaymentSelect(list) {
    var sel = $('#paysel');
    sel.innerHTML = '<option value="">Blank voucher (fill by hand)</option>';
    list.forEach(function (p) {
      var o = document.createElement('option');
      o.value = p.payment_id;
      o.textContent = 'No. ' + p.payment_number + ' · ' + p.date + ' · ' + (p.currency_code || '') + ' ' +
        Number(p.amount).toLocaleString('en-US', { minimumFractionDigits: 2 });
      sel.appendChild(o);
    });
    if (list.length) { sel.value = list[0].payment_id; state.payId = list[0].payment_id; }
  }

  function fileName() {
    var d = state.data;
    var base = state.doc === 'invoice' ? 'Tax Invoice ' + d.invoice.invoice_number
      : 'Receipt Voucher ' + (state.payId ? d.payments[state.payId].payment_number : 'blank');
    return base.replace(/[^A-Za-z0-9 ._-]+/g, '-') + '.pdf';
  }

  function downloadPdf() {
    var el = $('#page .doc') || $('#page .tdoc');
    if (!el || !root.html2pdf) return window.print();
    msg('Preparing PDF…');
    var page = $('#page'), t = page.style.transform;
    page.style.transform = 'none';
    document.body.classList.add('pdf-mode');
    root.html2pdf().set({
      margin: 0, filename: fileName(),
      image: { type: 'jpeg', quality: 0.97 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.qr', '.tot'] }
    }).from(el).save().then(function () {
      msg(''); page.style.transform = t; document.body.classList.remove('pdf-mode');
    }).catch(function (e) {
      page.style.transform = t; document.body.classList.remove('pdf-mode');
      msg('PDF download was blocked here – use Print and choose “Save as PDF”. (' + e + ')', true);
    });
  }

  async function loadPayment(src, id) {
    if (!state.data.payments[id] || !state.data.payments[id].__full) {
      var p = await src.payment(id);
      p.__full = true;
      state.data.payments[id] = p;
    }
    var p2 = state.data.payments[id];
    if (state.data.contact && p2.customer_id === state.data.contact.contact_id) state.data.payContact = state.data.contact;
    else state.data.payContact = await src.contact(p2.customer_id).catch(function () { return null; });
  }

  async function start(mode, src) {
    msg('Loading…');
    try {
      var ctx = await src.context();
      var d = state.data = { payments: {} };
      d.org = await src.org();
      var list = [];
      if (mode === 'invoice') {
        d.invoice = await src.invoice(ctx.invoice_id);
        d.contact = await src.contact(d.invoice.customer_id).catch(function () { return null; });
        list = (d.invoice.payments || []).map(function (p) {
          return { payment_id: p.payment_id, payment_number: p.payment_number, date: p.date, amount: p.amount, currency_code: d.invoice.currency_code };
        });
        state.doc = 'invoice';
      } else if (mode === 'payment') {
        var full = await src.payment(ctx.payment_id);
        full.__full = true;
        d.payments[full.payment_id] = full;
        list = [full];
        d.contact = await src.contact(full.customer_id).catch(function () { return null; });
        state.doc = 'receipt';
        document.querySelector('.tab[data-doc="invoice"]').style.display = 'none';
      } else if (mode === 'blank') {
        list = [];
        state.doc = 'receipt';
        document.querySelector('.tab[data-doc="invoice"]').style.display = 'none';
      } else {
        d.contact = await src.contact(ctx.contact_id);
        list = await src.customerPayments(ctx.contact_id);
        state.doc = 'receipt';
        document.querySelector('.tab[data-doc="invoice"]').style.display = 'none';
      }
      list.forEach(function (p) { if (!d.payments[p.payment_id]) d.payments[p.payment_id] = p; });
      fillPaymentSelect(list);
      if (state.payId) await loadPayment(src, state.payId);
      msg('');
      render();
    } catch (e) {
      msg('Could not load data from Zoho: ' + (e && e.message ? e.message : e), true);
      throw e;
    }

    document.querySelectorAll('.tab').forEach(function (t) {
      t.onclick = function () { state.doc = t.dataset.doc; render(); };
    });
    $('#paysel').onchange = async function () {
      state.payId = this.value;
      if (state.payId) { msg('Loading payment…'); await loadPayment(src, state.payId); msg(''); }
      render();
    };
    $('#btnPdf').onclick = downloadPdf;
    $('#btnPrint').onclick = function () { window.print(); };
    window.addEventListener('resize', fit);
  }

  root.ZBApp = {
    start: start,
    current: function () { return state.doc; },
    invoice: function () { return state.data.invoice; },
    replaceInvoice: function (inv) { state.data.invoice = inv; state.doc = 'invoice'; render(); }
  };
})(window);
