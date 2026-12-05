/* New black & white A4 templates for thermal page printers (separate from the original green template).
   Uses ZBPrint (core.js) only for shared calculations: org profile, amount in words, issue time, ZATCA payload. */
(function (root) {
  'use strict';
  var P = root.ZBPrint;
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var num = function (v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; };
  var money = function (v) { return num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var qty = function (v) { var n = num(v); return n % 1 === 0 ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 3 }); };
  var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var fdate = function (iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return p.length === 3 ? p[2] + ' ' + M[+p[1] - 1] + ' ' + p[0] : iso; };
  var AR = function (s) { return '<span class="ar">' + s + '</span>'; };
  var join = function (a, s) { return a.filter(function (x) { return x && String(x).trim(); }).join(s || ', '); };

  function qr(text, px) {
    var q = root.qrcode(0, 'M'); q.addData(text, 'Byte'); q.make();
    var n = q.getModuleCount(), c = px / n, d = '';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + (x * c).toFixed(3) + ' ' + (y * c).toFixed(3) + 'h' + c.toFixed(3) + 'v' + c.toFixed(3) + 'h-' + c.toFixed(3) + 'z';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + px + '" height="' + px + '" viewBox="0 0 ' + px + ' ' + px + '"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }
  function arName(c) {
    if (!c) return '';
    if (c.contact_name_sec_lang) return c.contact_name_sec_lang;
    var m = /arabic\s*name\s*[:\-]\s*([^\n]+)/i.exec(c.notes || ''); return m ? m[1].trim() : '';
  }
  function addr(b) { b = b || {}; return join([b.address, b.street2, b.city, join([b.state, b.zip], ' '), b.country]); }
  function lines(inv) {
    return (inv.line_items || []).map(function (li, i) {
      var name = li.name || '', d = li.description || '';
      var text = name && d && name !== d ? name + ' – ' + d : (name || d), unit = li.unit || '';
      var m = /^(.*\S)\s+\(([^()]{1,20})\)\s*$/.exec(text); if (m && !unit) { text = m[1]; unit = m[2]; }
      var tax = 0; (li.line_item_taxes || []).forEach(function (t) { tax += num(t.tax_amount); });
      tax = Math.round(tax * 100) / 100;
      var amt = num(li.item_total);
      return { n: i + 1, text: text, unit: unit, qty: li.quantity, rate: li.rate, amt: amt, pct: li.tax_percentage || 0, tax: tax, total: amt + tax };
    });
  }
  function ctx(org, inv, contact) {
    var p = P.orgProfile(org), it = P.issueTime(inv), cur = inv.currency_code || org.currency_code || 'SAR';
    return {
      p: p, it: it, cur: cur, L: lines(inv), w: P.amountWords(inv.total, cur),
      qr: qr(P.zatcaPayload(p.name, p.vat, it, inv.total, inv.tax_total), 130),
      cust: inv.customer_name, custAr: arName(contact), custAddr: addr(inv.billing_address || (contact && contact.billing_address)),
      custVat: inv.tax_reg_no || (contact && contact.tax_reg_no) || '',
      paid: num(inv.payment_made) + num(inv.credits_applied),
      po: (inv.reference_number || '').replace(/--/g, '-')
    };
  }
  var seller = function (p) {
    return esc(p.name) + (p.nameAr ? '<br>' + AR(esc(p.nameAr)) : '') + '<br>' + esc(p.addr1) + ', ' + esc(p.addr2) +
      '<br>VAT / ' + AR('الرقم الضريبي') + ': <b>' + esc(p.vat) + '</b>' + (p.cr ? ' &nbsp; CR: ' + esc(p.cr) : '');
  };

  /* ===== Invoice T1 – Centered classic ===== */
  function t1(org, inv, contact) {
    var c = ctx(org, inv, contact), p = c.p;
    var rows = c.L.map(function (l) {
      return '<tr><td class="c">' + l.n + '</td><td>' + esc(l.text) + '</td><td class="c">' + qty(l.qty) + ' ' + esc(l.unit) + '</td><td class="r">' + money(l.rate) +
        '</td><td class="r">' + money(l.amt) + '</td><td class="r">' + money(l.tax) + '</td><td class="r b">' + money(l.total) + '</td></tr>';
    }).join('');
    return '<div class="tdoc t1">' +
      '<div class="t1-head"><div class="t1-brand">' + esc(p.brand) + '</div><div class="t1-seller">' + seller(p) + '</div></div>' +
      '<div class="t1-title"><span>TAX INVOICE &nbsp; ' + AR('فاتورة ضريبية') + '</span></div>' +
      '<table class="grid t1-meta"><tr>' +
      '<td><i>Invoice no. / ' + AR('رقم الفاتورة') + '</i><b>' + esc(inv.invoice_number) + '</b></td>' +
      '<td><i>Date &amp; time / ' + AR('التاريخ والوقت') + '</i><b>' + fdate(c.it.date) + ' ' + c.it.time + '</b></td>' +
      '<td><i>Due date / ' + AR('الاستحقاق') + '</i><b>' + fdate(inv.due_date) + '</b></td>' +
      '<td><i>PO / ' + AR('أمر الشراء') + '</i><b>' + esc(c.po) + '</b></td></tr></table>' +
      '<table class="grid t1-cust"><tr><td class="lbl">Customer<br>' + AR('العميل') + '</td><td><b>' + esc(c.cust) + '</b>' + (c.custAr ? '<br>' + AR(esc(c.custAr)) : '') +
      '<br>' + esc(c.custAddr) + '</td><td class="lbl">VAT no.<br>' + AR('الرقم الضريبي') + '</td><td><b>' + esc(c.custVat) + '</b></td></tr></table>' +
      '<table class="grid items"><thead><tr><th>#</th><th>Description / ' + AR('الوصف') + '</th><th>Qty / ' + AR('الكمية') + '</th><th>Price / ' + AR('السعر') +
      '</th><th>Amount / ' + AR('المبلغ') + '</th><th>VAT 15% / ' + AR('الضريبة') + '</th><th>Total / ' + AR('الإجمالي') + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<table class="t1-foot"><tr><td class="qrcell">' + c.qr + '</td><td class="words"><i>Amount in words / ' + AR('المبلغ كتابة') + '</i>' + esc(c.w.en) + '<br>' + AR(esc(c.w.ar)) +
      (inv.notes ? '<div class="notes"><i>Notes / ' + AR('ملاحظات') + '</i>' + esc(inv.notes) + '</div>' : '') + '</td><td class="totcell"><table class="grid tot">' +
      '<tr><td>Taxable / ' + AR('الخاضع للضريبة') + '</td><td class="r">' + money(inv.sub_total) + '</td></tr>' +
      '<tr><td>VAT 15% / ' + AR('الضريبة') + '</td><td class="r">' + money(inv.tax_total) + '</td></tr>' +
      '<tr class="big"><td>Total / ' + AR('الإجمالي') + '</td><td class="r">' + esc(c.cur) + ' ' + money(inv.total) + '</td></tr>' +
      '<tr><td>Paid / ' + AR('المدفوع') + '</td><td class="r">' + money(c.paid) + '</td></tr>' +
      '<tr><td><b>Balance / ' + AR('المتبقي') + '</b></td><td class="r b">' + money(inv.balance) + '</td></tr></table></td></tr></table>' +
      '<table class="sigs"><tr><td>Prepared by / ' + AR('أعده') + '</td><td>Approved by / ' + AR('اعتمده') + '</td><td>Received by / ' + AR('المستلم') + '</td></tr></table></div>';
  }

  /* ===== Invoice T2 – Ledger with side panel ===== */
  function t2(org, inv, contact) {
    var c = ctx(org, inv, contact), p = c.p;
    var rows = c.L.map(function (l) {
      return '<tr><td>' + l.n + '. ' + esc(l.text) + '<small>' + qty(l.qty) + ' ' + esc(l.unit) + ' × ' + money(l.rate) + '</small></td><td class="r">' + money(l.amt) +
        '</td><td class="r">' + money(l.tax) + '</td><td class="r b">' + money(l.total) + '</td></tr>';
    }).join('');
    var kv = function (en, ar, v) { return '<div class="kv"><i>' + en + ' / ' + AR(ar) + '</i><b>' + v + '</b></div>'; };
    return '<div class="tdoc t2"><table class="t2-wrap"><tr>' +
      '<td class="side"><div class="t2-brand">' + esc(p.brand) + '</div><div class="t2-seller">' + seller(p) + '</div>' +
      '<div class="t2-title">TAX INVOICE<br>' + AR('فاتورة ضريبية') + '</div>' +
      kv('Invoice no.', 'رقم الفاتورة', esc(inv.invoice_number)) + kv('Date', 'التاريخ', fdate(c.it.date)) + kv('Time', 'الوقت', c.it.time) +
      kv('Due', 'الاستحقاق', fdate(inv.due_date)) + (c.po ? kv('PO', 'أمر الشراء', esc(c.po)) : '') +
      '<div class="t2-qr">' + c.qr + '</div></td>' +
      '<td class="main"><div class="t2-cust"><i>Bill to / ' + AR('فاتورة إلى') + '</i><b>' + esc(c.cust) + '</b>' + (c.custAr ? '<br>' + AR(esc(c.custAr)) : '') +
      '<br>' + esc(c.custAddr) + '<br>VAT: <b>' + esc(c.custVat) + '</b></div>' +
      '<table class="items"><thead><tr><th>Item / ' + AR('الصنف') + '</th><th class="r">Amount<br>' + AR('المبلغ') + '</th><th class="r">VAT<br>' + AR('الضريبة') + '</th><th class="r">Total<br>' + AR('الإجمالي') + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<table class="t2-tot"><tr><td>Taxable / ' + AR('الخاضع للضريبة') + '</td><td class="r">' + money(inv.sub_total) + '</td></tr>' +
      '<tr><td>VAT 15% / ' + AR('الضريبة') + '</td><td class="r">' + money(inv.tax_total) + '</td></tr>' +
      '<tr class="big"><td>TOTAL / ' + AR('الإجمالي') + '</td><td class="r">' + esc(c.cur) + ' ' + money(inv.total) + '</td></tr>' +
      '<tr><td>Balance due / ' + AR('المستحق') + '</td><td class="r b">' + money(inv.balance) + '</td></tr></table>' +
      '<div class="t2-words">' + esc(c.w.en) + '<br>' + AR(esc(c.w.ar)) + '</div>' +
      (inv.notes ? '<div class="t2-notes"><i>Notes / ' + AR('ملاحظات') + '</i> ' + esc(inv.notes) + '</div>' : '') +
      '<table class="sigs"><tr><td>Authorized signature / ' + AR('التوقيع') + '</td><td>Customer / ' + AR('العميل') + '</td></tr></table>' +
      '</td></tr></table></div>';
  }

  /* ===== Invoice T3 – Arabic first (right-to-left) ===== */
  function t3(org, inv, contact) {
    var c = ctx(org, inv, contact), p = c.p;
    var rows = c.L.map(function (l) {
      return '<tr><td class="c">' + l.n + '</td><td>' + esc(l.text) + '</td><td class="c">' + qty(l.qty) + '</td><td class="c">' + esc(l.unit) + '</td><td class="num">' + money(l.rate) +
        '</td><td class="num">' + money(l.amt) + '</td><td class="num">' + money(l.tax) + '</td><td class="num b">' + money(l.total) + '</td></tr>';
    }).join('');
    var f = function (ar, en, v) { return '<tr><th>' + ar + '<small>' + en + '</small></th><td>' + v + '</td></tr>'; };
    return '<div class="tdoc t3" dir="rtl">' +
      '<table class="t3-head"><tr><td class="t3-sellerAr"><div class="t3-brand">' + esc(p.nameAr || p.brand) + '</div>' + (p.nameAr ? '<div class="en" dir="ltr">' + esc(p.name) + '</div>' : '') +
      '<div class="en" dir="ltr">' + esc(p.addr1) + ', ' + esc(p.addr2) + '</div><div>الرقم الضريبي: <b>' + esc(p.vat) + '</b></div></td>' +
      '<td class="t3-qr">' + c.qr + '</td></tr></table>' +
      '<div class="t3-title">فاتورة ضريبية <small>TAX INVOICE</small></div>' +
      '<table class="t3-two"><tr><td><table class="t3-f">' +
      f('رقم الفاتورة', 'Invoice no.', '<b dir="ltr">' + esc(inv.invoice_number) + '</b>') +
      f('تاريخ الفاتورة', 'Date', '<span dir="ltr">' + fdate(c.it.date) + '</span>') +
      f('الوقت', 'Time', '<span dir="ltr">' + c.it.time + '</span>') +
      f('تاريخ الاستحقاق', 'Due date', '<span dir="ltr">' + fdate(inv.due_date) + '</span>') + '</table></td><td><table class="t3-f">' +
      f('العميل', 'Customer', (c.custAr ? '<b>' + esc(c.custAr) + '</b><br>' : '') + '<span dir="ltr">' + esc(c.cust) + '</span>') +
      f('الرقم الضريبي', 'VAT no.', '<span dir="ltr">' + esc(c.custVat) + '</span>') +
      f('العنوان', 'Address', '<span dir="ltr">' + esc(c.custAddr) + '</span>') + '</table></td></tr></table>' +
      '<table class="grid items"><thead><tr><th>م<small>#</small></th><th>الوصف<small>Description</small></th><th>الكمية<small>Qty</small></th><th>الوحدة<small>Unit</small></th><th>السعر<small>Price</small></th><th>المبلغ<small>Amount</small></th><th>الضريبة<small>VAT</small></th><th>الإجمالي<small>Total</small></th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<table class="t3-foot"><tr><td class="t3-words"><b>المبلغ كتابة:</b> ' + esc(c.w.ar) + '<div dir="ltr" class="en">' + esc(c.w.en) + '</div>' +
      (inv.notes ? '<div class="t3-notes"><b>ملاحظات:</b> <span dir="ltr">' + esc(inv.notes) + '</span></div>' : '') + '</td><td class="t3-totc"><table class="grid tot">' +
      '<tr><td>الإجمالي قبل الضريبة <small>Taxable</small></td><td class="num">' + money(inv.sub_total) + '</td></tr>' +
      '<tr><td>ضريبة القيمة المضافة 15% <small>VAT</small></td><td class="num">' + money(inv.tax_total) + '</td></tr>' +
      '<tr class="big"><td>الإجمالي <small>Total</small></td><td class="num">' + money(inv.total) + ' ' + esc(c.cur) + '</td></tr>' +
      '<tr><td>المتبقي <small>Balance</small></td><td class="num b">' + money(inv.balance) + '</td></tr></table></td></tr></table>' +
      '<table class="sigs"><tr><td>توقيع البائع <small>Seller</small></td><td>توقيع المستلم <small>Receiver</small></td><td>الختم <small>Stamp</small></td></tr></table></div>';
  }

  /* ===== Invoice T4 – Simple, large type ===== */
  function t4(org, inv, contact) {
    var c = ctx(org, inv, contact), p = c.p;
    var rows = c.L.map(function (l) {
      return '<tr><td>' + esc(l.text) + '</td><td class="c">' + qty(l.qty) + ' ' + esc(l.unit) + '</td><td class="r">' + money(l.rate) + '</td><td class="r b">' + money(l.amt) + '</td></tr>';
    }).join('');
    return '<div class="tdoc t4">' +
      '<table class="t4-head"><tr><td><div class="t4-brand">' + esc(p.brand) + '</div><div class="t4-seller">' + seller(p) + '</div></td>' +
      '<td class="t4-titlec"><div class="t4-title">TAX INVOICE</div><div class="t4-title ar">فاتورة ضريبية</div>' +
      '<div class="t4-no">' + esc(inv.invoice_number) + '</div><div>' + fdate(c.it.date) + ' · ' + c.it.time + '</div></td></tr></table>' +
      '<div class="t4-cust"><b>' + esc(c.cust) + '</b>' + (c.custAr ? ' &nbsp; ' + AR(esc(c.custAr)) : '') + '<br>VAT ' + esc(c.custVat) + ' · ' + esc(c.custAddr) + '</div>' +
      '<table class="items"><thead><tr><th>Item / ' + AR('الصنف') + '</th><th class="c">Qty / ' + AR('الكمية') + '</th><th class="r">Price / ' + AR('السعر') + '</th><th class="r">Amount / ' + AR('المبلغ') + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<table class="t4-sum"><tr><td class="t4-qr">' + c.qr + '</td><td>' +
      '<div class="row"><span>Subtotal / ' + AR('المجموع') + '</span><span>' + money(inv.sub_total) + '</span></div>' +
      '<div class="row"><span>VAT 15% / ' + AR('الضريبة') + '</span><span>' + money(inv.tax_total) + '</span></div>' +
      '<div class="row grand"><span>TOTAL / ' + AR('الإجمالي') + '</span><span>' + esc(c.cur) + ' ' + money(inv.total) + '</span></div>' +
      '<div class="row"><span>Balance due / ' + AR('المستحق') + '</span><span>' + money(inv.balance) + '</span></div>' +
      '<div class="t4-words">' + esc(c.w.en) + '<br>' + AR(esc(c.w.ar)) + '</div></td></tr></table>' +
      (inv.notes ? '<div class="t4-notes">' + esc(inv.notes) + '</div>' : '') +
      '<table class="sigs"><tr><td>Signature / ' + AR('التوقيع') + '</td><td>Received by / ' + AR('المستلم') + '</td></tr></table></div>';
  }

  /* ===== Invoice T5 – Boxed blocks ===== */
  function t5(org, inv, contact) {
    var c = ctx(org, inv, contact), p = c.p;
    var rows = c.L.map(function (l) {
      return '<tr><td class="c">' + l.n + '</td><td>' + esc(l.text) + '</td><td class="c">' + qty(l.qty) + '</td><td class="c">' + esc(l.unit) + '</td><td class="r">' + money(l.rate) +
        '</td><td class="r">' + money(l.amt) + '</td><td class="r">' + money(l.tax) + '</td><td class="r b">' + money(l.total) + '</td></tr>';
    }).join('');
    return '<div class="tdoc t5">' +
      '<table class="t5-top"><tr><td class="t5-s"><div class="t5-brand">' + esc(p.brand) + '</div><div class="t5-small">' + seller(p) + '</div></td>' +
      '<td class="t5-mid"><div class="t5-title">TAX INVOICE</div><div class="t5-title ar">فاتورة ضريبية</div><div class="t5-no">' + esc(inv.invoice_number) + '</div>' +
      '<div class="t5-small">' + fdate(c.it.date) + ' · ' + c.it.time + '</div></td><td class="t5-q">' + c.qr + '</td></tr></table>' +
      '<table class="t5-blocks"><tr><td><div class="t5-h">BILL TO · ' + AR('فاتورة إلى') + '</div><b>' + esc(c.cust) + '</b>' + (c.custAr ? '<br>' + AR(esc(c.custAr)) : '') +
      '<br>' + esc(c.custAddr) + '<br>VAT / ' + AR('الرقم الضريبي') + ': <b>' + esc(c.custVat) + '</b></td>' +
      '<td class="t5-det"><div class="t5-h">DETAILS · ' + AR('التفاصيل') + '</div>Due / ' + AR('الاستحقاق') + ': <b>' + fdate(inv.due_date) + '</b><br>PO / ' + AR('أمر الشراء') + ': <b>' + esc(c.po || '—') +
      '</b><br>Terms / ' + AR('الشروط') + ': <b>' + esc(inv.payment_terms_label || '') + '</b><br>Currency / ' + AR('العملة') + ': <b>' + esc(c.cur) + '</b></td></tr></table>' +
      '<table class="t5-items"><thead><tr><th>#</th><th>Item / ' + AR('الصنف') + '</th><th>Qty<br>' + AR('الكمية') + '</th><th>Unit<br>' + AR('الوحدة') + '</th><th>Price<br>' + AR('السعر') +
      '</th><th>Amount<br>' + AR('المبلغ') + '</th><th>VAT<br>' + AR('الضريبة') + '</th><th>Total<br>' + AR('الإجمالي') + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<table class="t5-bottom"><tr><td class="t5-w"><div class="t5-h">IN WORDS · ' + AR('كتابة') + '</div>' + esc(c.w.en) + '<br>' + AR(esc(c.w.ar)) +
      (inv.notes ? '<div class="t5-h" style="margin-top:8px">NOTES · ' + AR('ملاحظات') + '</div>' + esc(inv.notes) : '') + '</td>' +
      '<td class="t5-t"><div class="tr"><span>Taxable / ' + AR('الخاضع') + '</span><span>' + money(inv.sub_total) + '</span></div>' +
      '<div class="tr"><span>VAT 15% / ' + AR('الضريبة') + '</span><span>' + money(inv.tax_total) + '</span></div>' +
      '<div class="tr grand"><span>TOTAL / ' + AR('الإجمالي') + '</span><span>' + money(inv.total) + '</span></div>' +
      '<div class="tr"><span>Paid / ' + AR('المدفوع') + '</span><span>' + money(c.paid) + '</span></div>' +
      '<div class="tr"><span><b>Balance / ' + AR('المتبقي') + '</b></span><span><b>' + money(inv.balance) + '</b></span></div></td></tr></table>' +
      '<table class="sigs"><tr><td>Prepared / ' + AR('أعده') + '</td><td>Checked / ' + AR('راجعه') + '</td><td>Received / ' + AR('استلمه') + '</td></tr></table></div>';
  }

  /* ===== Invoice T6 – Till-receipt column (monospace, centered) ===== */
  function t6(org, inv, contact) {
    var c = ctx(org, inv, contact), p = c.p;
    var rows = c.L.map(function (l) {
      return '<div class="t6-item"><div>' + esc(l.text) + '</div><div class="t6-line"><span>' + qty(l.qty) + ' ' + esc(l.unit) + ' x ' + money(l.rate) + '</span><span>' + money(l.amt) + '</span></div>' +
        '<div class="t6-line sub"><span>VAT ' + qty(l.pct) + '%</span><span>' + money(l.tax) + '</span></div></div>';
    }).join('');
    var ln = function (a, b, cls) { return '<div class="t6-line ' + (cls || '') + '"><span>' + a + '</span><span>' + b + '</span></div>'; };
    return '<div class="tdoc t6"><div class="t6-col">' +
      '<div class="t6-c t6-brand">' + esc(p.brand) + '</div><div class="t6-c t6-small">' + seller(p) + '</div>' +
      '<div class="t6-rule">================================</div>' +
      '<div class="t6-c t6-title">TAX INVOICE · ' + AR('فاتورة ضريبية') + '</div>' +
      ln('Invoice / ' + AR('رقم'), '<b>' + esc(inv.invoice_number) + '</b>') + ln('Date / ' + AR('التاريخ'), fdate(c.it.date)) + ln('Time / ' + AR('الوقت'), c.it.time) +
      ln('Due / ' + AR('الاستحقاق'), fdate(inv.due_date)) +
      '<div class="t6-rule">--------------------------------</div>' +
      '<div class="t6-cust"><b>' + esc(c.cust) + '</b>' + (c.custAr ? '<br>' + AR(esc(c.custAr)) : '') + '<br>VAT ' + esc(c.custVat) + '</div>' +
      '<div class="t6-rule">--------------------------------</div>' + rows +
      '<div class="t6-rule">--------------------------------</div>' +
      ln('Taxable / ' + AR('الخاضع للضريبة'), money(inv.sub_total)) + ln('VAT 15% / ' + AR('الضريبة'), money(inv.tax_total)) +
      '<div class="t6-rule">================================</div>' +
      ln('TOTAL ' + esc(c.cur) + ' / ' + AR('الإجمالي'), money(inv.total), 'grand') +
      '<div class="t6-rule">================================</div>' +
      ln('Paid / ' + AR('المدفوع'), money(c.paid)) + ln('Balance / ' + AR('المتبقي'), money(inv.balance)) +
      '<div class="t6-words">' + esc(c.w.en) + '<br>' + AR(esc(c.w.ar)) + '</div>' +
      '<div class="t6-c t6-qr">' + c.qr + '</div>' +
      (inv.notes ? '<div class="t6-c t6-small">' + esc(inv.notes) + '</div>' : '') +
      '<div class="t6-c t6-small">Thank you · ' + AR('شكراً لتعاملكم معنا') + '</div></div></div>';
  }

  /* ===== Invoice T7 – Formal, framed, English | Arabic columns ===== */
  function t7(org, inv, contact) {
    var c = ctx(org, inv, contact), p = c.p;
    var rows = c.L.map(function (l) {
      return '<tr><td class="c">' + l.n + '</td><td>' + esc(l.text) + '</td><td class="c">' + qty(l.qty) + ' ' + esc(l.unit) + '</td><td class="r">' + money(l.rate) +
        '</td><td class="c">' + qty(l.pct) + '%</td><td class="r">' + money(l.tax) + '</td><td class="r b">' + money(l.total) + '</td></tr>';
    }).join('');
    var f = function (en, v, ar) { return '<tr><td class="en">' + en + '</td><td class="v">' + v + '</td><td class="arl">' + AR(ar) + '</td></tr>'; };
    return '<div class="tdoc t7"><div class="t7-frame">' +
      '<table class="t7-head"><tr><td class="t7-l"><div class="t7-brand">' + esc(p.name) + '</div><div class="t5-small">' + esc(p.addr1) + ', ' + esc(p.addr2) + '<br>VAT No. ' + esc(p.vat) + '</div></td>' +
      '<td class="t7-q">' + c.qr + '</td>' +
      '<td class="t7-r" dir="rtl"><div class="t7-brand ar">' + esc(p.nameAr || p.brand) + '</div><div class="t5-small">الرقم الضريبي ' + esc(p.vat) + '</div></td></tr></table>' +
      '<div class="t7-title"><span>TAX INVOICE</span><span class="ar">فاتورة ضريبية</span></div>' +
      '<table class="t7-f">' + f('Invoice number', '<b>' + esc(inv.invoice_number) + '</b>', 'رقم الفاتورة') +
      f('Invoice date &amp; time', fdate(c.it.date) + ' ' + c.it.time, 'تاريخ ووقت الفاتورة') + f('Due date', fdate(inv.due_date), 'تاريخ الاستحقاق') +
      f('Customer', '<b>' + esc(c.cust) + '</b>' + (c.custAr ? '<br>' + AR(esc(c.custAr)) : ''), 'اسم العميل') +
      f('Customer VAT no.', esc(c.custVat), 'الرقم الضريبي للعميل') + f('Address', esc(c.custAddr), 'العنوان') + '</table>' +
      '<table class="grid t7-items"><thead><tr><th>#</th><th>Description<br>' + AR('الوصف') + '</th><th>Quantity<br>' + AR('الكمية') + '</th><th>Unit price<br>' + AR('سعر الوحدة') +
      '</th><th>VAT rate<br>' + AR('نسبة الضريبة') + '</th><th>VAT amount<br>' + AR('مبلغ الضريبة') + '</th><th>Total incl. VAT<br>' + AR('الإجمالي شامل الضريبة') + '</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<table class="t7-f t7-tot">' + f('Total excluding VAT', money(inv.sub_total), 'الإجمالي غير شامل الضريبة') + f('Total VAT', money(inv.tax_total), 'مجموع ضريبة القيمة المضافة') +
      f('<b>Total amount due</b>', '<b>' + esc(c.cur) + ' ' + money(inv.total) + '</b>', 'إجمالي المبلغ المستحق') + f('Balance', money(inv.balance), 'الرصيد') + '</table>' +
      '<div class="t7-words">' + esc(c.w.en) + ' &nbsp;|&nbsp; ' + AR(esc(c.w.ar)) + '</div>' +
      (inv.notes ? '<div class="t7-notes">' + esc(inv.notes) + '</div>' : '') +
      '<table class="sigs"><tr><td>Seller signature / ' + AR('توقيع البائع') + '</td><td>Stamp / ' + AR('الختم') + '</td><td>Customer signature / ' + AR('توقيع العميل') + '</td></tr></table>' +
      '</div></div>';
  }

  /* ===== Receipt shared ===== */
  function rctx(org, pay, contact) {
    pay = pay || {};
    var p = P.orgProfile(org), cur = pay.currency_code || org.currency_code || 'SAR', has = pay.amount != null && pay.amount !== '';
    var invs = (pay.invoices || []).map(function (x) { return x.invoice_number + (x.amount_applied != null ? ' (' + money(x.amount_applied) + ')' : ''); }).join(', ');
    var mode = String(pay.payment_mode || '').toLowerCase();
    return { p: p, pay: pay, cur: cur, amt: has ? money(pay.amount) : '', w: has ? P.amountWords(pay.amount, cur) : { en: '', ar: '' }, invs: invs,
      cash: /cash/.test(mode), chq: /check|cheque/.test(mode), bank: /bank|transfer|remittance/.test(mode),
      chqNo: (pay.check_details && pay.check_details.check_number) || pay.reference_number || '', custAr: arName(contact), custVat: (contact && contact.tax_reg_no) || '' };
  }
  var box = function (on) { return '<span class="ck' + (on ? ' on' : '') + '"></span>'; };
  var opts = function (c) {
    var o = function (on, en, ar) { return '<span class="opt" dir="ltr">' + box(on) + en + ' / ' + AR(ar) + '</span>'; };
    return o(c.cash, 'Cash', 'نقداً') + o(c.chq, 'Cheque', 'شيك') + o(c.bank, 'Transfer', 'تحويل');
  };
  var ed = function (v) { return '<span class="ed" contenteditable="true">' + esc(v) + '</span>'; };

  /* ===== Receipt R1 – Cheque style ===== */
  function r1(org, pay, contact) {
    var c = rctx(org, pay, contact), p = c.p;
    var line = function (en, ar, v) { return '<tr><td class="en">' + en + '</td><td class="v">' + v + '</td><td class="arl">' + AR(ar) + '</td></tr>'; };
    return '<div class="tdoc r1"><div class="r1-frame">' +
      '<table class="r1-head"><tr><td><div class="t1-brand">' + esc(p.brand) + '</div><div class="t1-seller">' + seller(p) + '</div></td>' +
      '<td class="r1-titlec"><div class="r1-title">RECEIPT VOUCHER</div><div class="r1-title ar">سند قبض</div>' +
      '<table class="grid r1-no"><tr><td>No. / ' + AR('رقم') + '</td><td><b>' + ed(c.pay.payment_number || '') + '</b></td></tr><tr><td>Date / ' + AR('التاريخ') + '</td><td>' + ed(fdate(c.pay.date)) + '</td></tr></table></td></tr></table>' +
      '<div class="r1-amt"><span>' + esc(c.cur) + '</span><b>' + ed(c.amt) + '</b></div>' +
      '<table class="r1-lines">' +
      line('Received from Mr./M/s', 'استلمنا من السيد / السادة', ed(c.pay.customer_name || '') + (c.custAr ? ' – ' + AR(esc(c.custAr)) : '')) +
      line('The sum of', 'مبلغ وقدره', ed(c.w.en)) + line('', '', '<span class="ar">' + ed(c.w.ar) + '</span>') +
      line('Payment', 'طريقة الدفع', opts(c)) +
      line('Cheque / Ref. no.', 'رقم الشيك / المرجع', ed(c.chqNo)) +
      line('Being', 'وذلك عن', ed(c.invs ? 'Invoice(s) ' + c.invs : (c.pay.description || ''))) + '</table>' +
      '<table class="sigs"><tr><td>Receiver / ' + AR('المستلم') + '</td><td>Accountant / ' + AR('المحاسب') + '</td><td>Payer / ' + AR('الدافع') + '</td></tr></table>' +
      '</div></div>';
  }

  /* ===== Receipt R2 – Two copies on one A4 (original + copy) ===== */
  function r2half(c, label) {
    var p = c.p;
    var row = function (en, ar, v) { return '<tr><th>' + en + '<br>' + AR(ar) + '</th><td>' + v + '</td></tr>'; };
    return '<div class="r2-half"><table class="r2-head"><tr><td><div class="t4-brand">' + esc(p.brand) + '</div><div class="r2-seller">' + esc(p.name) + ' · VAT ' + esc(p.vat) + '</div></td>' +
      '<td class="r2-titlec"><div class="r2-title">RECEIPT VOUCHER · ' + AR('سند قبض') + '</div><div class="r2-label">' + label + '</div></td></tr></table>' +
      '<table class="grid r2-grid">' +
      row('Voucher no.', 'رقم السند', '<b>' + ed(c.pay.payment_number || '') + '</b> &nbsp;&nbsp; Date / ' + AR('التاريخ') + ': ' + ed(fdate(c.pay.date))) +
      row('Received from', 'استلمنا من', ed(c.pay.customer_name || '') + (c.custAr ? ' – ' + AR(esc(c.custAr)) : '')) +
      row('Amount', 'المبلغ', '<b class="r2-amt">' + esc(c.cur) + ' ' + ed(c.amt) + '</b>') +
      row('In words', 'كتابة', ed(c.w.en) + '<br><span class="ar">' + ed(c.w.ar) + '</span>') +
      row('Method', 'طريقة الدفع', opts(c) + '<span class="opt">No.: ' + ed(c.chqNo) + '</span>') +
      row('Against', 'مقابل', ed(c.invs || c.pay.description || '')) + '</table>' +
      '<table class="sigs"><tr><td>Receiver / ' + AR('المستلم') + '</td><td>Payer / ' + AR('الدافع') + '</td></tr></table></div>';
  }
  function r2(org, pay, contact) {
    var c = rctx(org, pay, contact);
    return '<div class="tdoc r2">' + r2half(c, 'Original / ' + AR('الأصل')) + '<div class="r2-cut">✂ - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -</div>' + r2half(c, 'Copy / ' + AR('نسخة')) + '</div>';
  }

  // Template registry used by the portal: 'green' = original colour template.
  var KEY_INV = 'zbp_tpl_inv', KEY_RV = 'zbp_tpl_rv';
  function getPref(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }
  function setPref(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  root.ZBTemplates = {
    invoiceList: [['green', 'Green (original)'], ['t1', 'B&W 1 · Centered classic'], ['t2', 'B&W 2 · Ledger side panel'], ['t3', 'B&W 3 · Arabic first'],
      ['t4', 'B&W 4 · Simple large type'], ['t5', 'B&W 5 · Boxed blocks'], ['t6', 'B&W 6 · Till receipt'], ['t7', 'B&W 7 · Formal framed']],
    receiptList: [['green', 'Green (original)'], ['r1', 'B&W 1 · Cheque style'], ['r2', 'B&W 2 · Two copies']],
    getInvoice: function () { var v = getPref(KEY_INV, 'green'); return v === 'green' || root.ZBThermal.invoices[v] ? v : 'green'; },
    getReceipt: function () { var v = getPref(KEY_RV, 'green'); return v === 'green' || root.ZBThermal.receipts[v] ? v : 'green'; },
    setInvoice: function (v) { setPref(KEY_INV, v); },
    setReceipt: function (v) { setPref(KEY_RV, v); },
    renderInvoice: function (org, inv, contact) {
      var t = this.getInvoice();
      return t === 'green' ? root.ZBPrint.renderInvoice(org, inv, contact) : root.ZBThermal.invoices[t](org, inv, contact);
    },
    renderReceipt: function (org, pay, contact) {
      var t = this.getReceipt();
      return t === 'green' ? root.ZBPrint.renderReceipt(org, pay, contact) : root.ZBThermal.receipts[t](org, pay, contact);
    }
  };

  root.ZBThermal = {
    invoices: { t1: t1, t2: t2, t3: t3, t4: t4, t5: t5, t6: t6, t7: t7 },
    receipts: { r1: r1, r2: r2 },
    names: { t1: 'Centered classic', t2: 'Ledger side panel', t3: 'Arabic first', t4: 'Simple large type', t5: 'Boxed blocks', t6: 'Till receipt', t7: 'Formal framed', r1: 'Cheque style', r2: 'Two copies (original + copy)' }
  };
})(window);
