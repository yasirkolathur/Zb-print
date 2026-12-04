/* ZB Print core – renders bilingual Tax Invoice and Receipt Voucher from Zoho Books JSON.
   Pure functions: no Zoho SDK calls here, so the same code runs in a Books widget or a web page. */
(function (root) {
  'use strict';

  // ---------- small helpers ----------
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };
  var num = function (v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; };
  var money = function (v) {
    return num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  var qty = function (v) {
    var n = num(v);
    return n % 1 === 0 ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 3 });
  };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var fmtDate = function (iso) {
    if (!iso) return '';
    var p = String(iso).slice(0, 10).split('-');
    if (p.length !== 3) return iso;
    return p[2] + ' ' + MONTHS[parseInt(p[1], 10) - 1] + ' ' + p[0];
  };
  var join = function (parts, sep) {
    return parts.filter(function (x) { return x && String(x).trim(); }).join(sep || ', ');
  };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };

  // ---------- organisation / contact helpers ----------
  function orgCustom(org, re) {
    var cf = (org && org.custom_fields) || [];
    for (var i = 0; i < cf.length; i++) {
      if (cf[i].label && re.test(cf[i].label) && cf[i].value) return String(cf[i].value).trim();
    }
    return '';
  }

  function orgProfile(org) {
    org = org || {};
    var a = org.address || {};
    var name = org.name || org.org_name || '';
    var words = name.split(/\s+/).filter(Boolean);
    var brand = orgCustom(org, /^\s*brand/i) || words.slice(0, 2).join(' ');
    var vat = (org.tax_settings && org.tax_settings.tax_reg_no) || orgCustom(org, /trn|vat/i) || '';
    var bank = [];
    (org.custom_fields || []).forEach(function (f) {
      if (f.value && /bank|iban|account|swift/i.test(f.label || '')) bank.push([f.label.trim(), String(f.value).trim()]);
    });
    return {
      name: name,
      nameAr: org.name_sec_lang || orgCustom(org, /arabic|عربي/i),
      brand: brand.toUpperCase(),
      tagline: orgCustom(org, /tagline|activity|subtitle/i),
      addr1: join([a.street_address1, a.street_address2 || a.district]),
      addr2: join([a.city, join([a.state, a.zip], ' '), a.country]),
      vat: vat,
      cr: orgCustom(org, /c\.?\s*r\b|commercial/i),
      phone: org.phone || '',
      email: org.email || '',
      logo: org.logo_url || '',
      color: orgCustom(org, /colou?r/i) || '#1a6b4f',
      bank: bank
    };
  }

  function arabicNameFromContact(c) {
    if (!c) return '';
    if (c.contact_name_sec_lang) return c.contact_name_sec_lang;
    var m = /arabic\s*name\s*[:\-]\s*([^\n]+)/i.exec(c.notes || '');
    return m ? m[1].trim() : '';
  }

  function addressText(b) {
    b = b || {};
    return join([b.address, b.street2, b.city, join([b.state, b.zip], ' '), b.country]);
  }

  // ---------- amount in words (English) ----------
  var ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
    'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  var TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function en999(n) {
    var s = [];
    if (n >= 100) { s.push(ONES[Math.floor(n / 100)] + ' hundred'); n %= 100; }
    if (n >= 20) { s.push(TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '')); }
    else if (n > 0) s.push(ONES[n]);
    return s.join(' ');
  }
  function enInt(n) {
    if (n === 0) return 'zero';
    var scales = [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']], out = [];
    scales.forEach(function (sc) {
      if (n >= sc[0]) { out.push(en999(Math.floor(n / sc[0])) + ' ' + sc[1]); n %= sc[0]; }
    });
    if (n) out.push(en999(n));
    return out.join(' ');
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------- amount in words (Arabic) ----------
  var AR_ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
  var AR_TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  var AR_TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  var AR_HUND = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
  function ar999(n) {
    var parts = [], h = Math.floor(n / 100), r = n % 100;
    if (h) parts.push(AR_HUND[h]);
    if (r) {
      if (r < 10) parts.push(AR_ONES[r]);
      else if (r < 20) parts.push(AR_TEENS[r - 10]);
      else parts.push((r % 10 ? AR_ONES[r % 10] + ' و' : '') + AR_TENS[Math.floor(r / 10)]);
    }
    return parts.join(' و');
  }
  function arScale(n, one, two, plural, many) {
    // n = count of this scale (1..999)
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return ar999(n) + ' ' + plural;
    return ar999(n) + ' ' + many;
  }
  function arInt(n) {
    if (n === 0) return 'صفر';
    var out = [];
    var bil = Math.floor(n / 1e9); n %= 1e9;
    var mil = Math.floor(n / 1e6); n %= 1e6;
    var th = Math.floor(n / 1e3); n %= 1e3;
    if (bil) out.push(arScale(bil, 'مليار', 'ملياران', 'مليارات', 'مليار'));
    if (mil) out.push(arScale(mil, 'مليون', 'مليونان', 'ملايين', 'مليون'));
    if (th) out.push(arScale(th, 'ألف', 'ألفان', 'آلاف', 'ألف'));
    if (n) out.push(ar999(n));
    return out.join(' و');
  }

  var CUR = {
    SAR: { en: ['Saudi Riyal', 'Saudi Riyals', 'halala', 'halalas'], ar: ['ريال سعودي', 'هللة'] },
    AED: { en: ['UAE Dirham', 'UAE Dirhams', 'fils', 'fils'], ar: ['درهم إماراتي', 'فلس'] },
    USD: { en: ['US Dollar', 'US Dollars', 'cent', 'cents'], ar: ['دولار أمريكي', 'سنت'] }
  };
  function amountWords(amount, code) {
    var c = CUR[code] || { en: [code, code, 'cent', 'cents'], ar: [code, ''] };
    var total = Math.round(num(amount) * 100), whole = Math.floor(total / 100), frac = total % 100;
    var en = cap(enInt(whole)) + ' ' + (whole === 1 ? c.en[0] : c.en[1]);
    if (frac) en += ' and ' + enInt(frac) + ' ' + (frac === 1 ? c.en[2] : c.en[3]);
    var ar = 'فقط ' + arInt(whole) + ' ' + c.ar[0];
    if (frac && c.ar[1]) ar += ' و' + arInt(frac) + ' ' + c.ar[1];
    return { en: en + ' only', ar: ar + ' لا غير' };
  }

  // ---------- ZATCA (phase 1) QR ----------
  function utf8(str) { return unescape(encodeURIComponent(str)); } // binary string
  function tlv(tag, value) {
    var b = utf8(String(value));
    return String.fromCharCode(tag) + String.fromCharCode(b.length) + b;
  }
  function hash32(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  /* Issue time: the real creation time when it falls on the invoice date between 08:00 and 17:00 (Riyadh);
     otherwise a stable time in that window derived from the invoice id, so reprints always match. */
  function issueTime(inv) {
    var date = String(inv.date || '').slice(0, 10);
    if (inv.issue_time && /^\d{2}:\d{2}:\d{2}$/.test(inv.issue_time)) return { date: date, time: inv.issue_time };
    var ct = String(inv.created_time || '');
    if (ct.slice(0, 10) === date) {
      var h = parseInt(ct.slice(11, 13), 10);
      if (h >= 8 && h < 17) return { date: date, time: ct.slice(11, 19) };
    }
    var secs = 8 * 3600 + (hash32(String(inv.invoice_id || inv.invoice_number)) % (9 * 3600));
    return { date: date, time: pad(Math.floor(secs / 3600)) + ':' + pad(Math.floor(secs / 60) % 60) + ':' + pad(secs % 60) };
  }
  function zatcaPayload(sellerName, vat, it, total, vatTotal) {
    // timestamp in UTC (Riyadh is UTC+3, no DST)
    var d = new Date(it.date + 'T' + it.time + '+03:00');
    var ts = d.toISOString().replace(/\.\d{3}Z$/, 'Z');
    var bin = tlv(1, sellerName) + tlv(2, vat) + tlv(3, ts) + tlv(4, num(total).toFixed(2)) + tlv(5, num(vatTotal).toFixed(2));
    return btoa(bin);
  }
  function qrSvg(text, px) {
    if (!root.qrcode) return '';
    var q = root.qrcode(0, 'M');
    q.addData(text, 'Byte');
    q.make();
    var n = q.getModuleCount(), cell = px / n, r = '';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++)
      if (q.isDark(y, x)) r += 'M' + (x * cell).toFixed(3) + ' ' + (y * cell).toFixed(3) + 'h' + cell.toFixed(3) + 'v' + cell.toFixed(3) + 'h-' + cell.toFixed(3) + 'z';
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + px + '" height="' + px + '" viewBox="0 0 ' + px + ' ' + px + '"><rect width="100%" height="100%" fill="#fff"/><path d="' + r + '" fill="#000"/></svg>';
  }

  // ---------- shared pieces ----------
  var AR = function (s) { return '<span class="ar">' + s + '</span>'; };
  var ed = function (v, cls) { return '<span class="ed ' + (cls || '') + '" contenteditable="true">' + esc(v) + '</span>'; };

  function letterhead(p, titleEn, titleAr) {
    var logo = p.logo ? '<img class="logo" src="' + esc(p.logo) + '" crossorigin="anonymous">' : '';
    return '<div class="topline" style="border-color:' + p.color + '"></div>' +
      '<table class="hdr"><tr><td class="l">' + logo +
      '<div class="brand">' + esc(p.brand) + '</div>' +
      '<div class="small">' + (p.tagline ? esc(p.tagline) + '<br>' : '') + esc(p.name) + (p.nameAr ? '<br>' + AR(esc(p.nameAr)) : '') +
      '<br>' + esc(p.addr1) + '<br>' + esc(p.addr2) +
      (p.vat ? '<br>VAT: ' + esc(p.vat) : '') + (p.cr ? ' &nbsp;·&nbsp; CR: ' + esc(p.cr) : '') + '</div></td>' +
      '<td class="r"><div class="title">' + titleEn + ' &nbsp;|&nbsp; ' + AR(titleAr) + '</div>';
  }

  function itemName(li) {
    var name = li.name || '', d = li.description || '';
    var full = name && d && name !== d ? name + ' – ' + d : (name || d);
    var unit = li.unit || '';
    var m = /^(.*\S)\s+\(([^()]{1,20})\)\s*$/.exec(full);
    if (m && !unit) { full = m[1]; unit = m[2]; }
    return { text: full, unit: unit };
  }

  function lineTax(li) {
    var t = 0;
    (li.line_item_taxes || []).forEach(function (x) { t += num(x.tax_amount); });
    if (!li.line_item_taxes && li.tax_percentage) t = num(li.item_total) * num(li.tax_percentage) / 100;
    return Math.round(t * 100) / 100;
  }

  function deliveryRef(inv) {
    var m = /delivery\s*note\s*:?\s*([A-Z0-9][A-Z0-9\-\/ ]*[A-Z0-9])/i.exec(inv.notes || '');
    return m ? m[1].replace(/\s+dated\b.*$/i, '').replace(/--/g, '-') : '';
  }

  // ---------- Tax invoice ----------
  function renderInvoice(org, inv, contact) {
    var p = orgProfile(org);
    var cur = inv.currency_code || org.currency_code || 'SAR';
    var it = issueTime(inv);
    var qr = zatcaPayload(p.name, p.vat, it, inv.total, inv.tax_total);
    var rows = '';
    (inv.line_items || []).forEach(function (li, i) {
      var n = itemName(li), tax = lineTax(li), amt = num(li.item_total);
      rows += '<tr><td class="c">' + (i + 1) + '</td><td class="desc">' + esc(n.text) + '</td><td class="c">' + qty(li.quantity) +
        '</td><td class="c">' + esc(n.unit) + '</td><td class="r">' + money(li.rate) + '</td><td class="r tx">' + money(amt) +
        '</td><td class="c tx2">' + qty(li.tax_percentage || 0) + '%</td><td class="r">' + money(tax) + '</td><td class="r b">' + money(amt + tax) + '</td></tr>';
    });
    var fill = Math.max(0, 8 - (inv.line_items || []).length);
    for (var k = 0; k < fill; k++) rows += '<tr class="blank"><td></td><td class="desc"></td><td></td><td></td><td></td><td class="tx"></td><td class="tx2"></td><td></td><td></td></tr>';

    var paid = num(inv.payment_made) + num(inv.credits_applied);
    var words = amountWords(inv.total, cur);
    var kv = function (en, ar, v, raw) { return '<tr><td>' + en + ' / ' + AR(ar) + '</td><td class="v">' + (raw ? v : esc(v)) + '</td></tr>'; };

    return '<div class="doc inv">' + letterhead(p, 'TAX INVOICE', 'فاتورة ضريبية') +
      '<table class="kv">' +
      kv('Invoice number', 'رقم الفاتورة', '<b>' + esc(inv.invoice_number) + '</b>', true) +
      kv('Invoice date', 'تاريخ الفاتورة', fmtDate(it.date) + ' ' + it.time) +
      kv('Due date', 'تاريخ الاستحقاق', fmtDate(inv.due_date)) +
      kv('Currency', 'العملة', cur) +
      '</table></td></tr></table>' +

      '<table class="parties"><tr><td class="l"><div class="sec">BILL TO / ' + AR('فاتورة إلى') + '</div><table class="kv2">' +
      kv('Name', 'الاسم', inv.customer_name) +
      kv('Arabic name', 'الاسم بالعربية', '<span class="ar">' + esc(arabicNameFromContact(contact)) + '</span>', true) +
      kv('Address', 'العنوان', addressText(inv.billing_address || (contact && contact.billing_address))) +
      kv('VAT no.', 'الرقم الضريبي', inv.tax_reg_no || (contact && contact.tax_reg_no) || '') +
      '</table></td><td class="r"><div class="sec">ORDER DETAILS / ' + AR('تفاصيل الطلب') + '</div><table class="kv2">' +
      kv('Sales order', 'طلب البيع', inv.salesorder_number || '') +
      kv('Customer PO', 'طلب الشراء', (inv.reference_number || '').replace(/--/g, '-')) +
      kv('Delivery', 'التسليم', deliveryRef(inv)) +
      kv('Terms', 'شروط الدفع', inv.payment_terms_label || '') +
      '</table></td></tr></table>' +

      '<table class="items"><colgroup><col style="width:4%"><col style="width:29%"><col style="width:7%"><col style="width:8%"><col style="width:10%"><col style="width:12%"><col style="width:7%"><col style="width:10%"><col style="width:13%"></colgroup><thead><tr><th>#</th><th class="desc">' + AR('الصنف والوصف') + '<br>Item &amp; description</th><th>' + AR('الكمية') + '<br>Qty</th><th>' +
      AR('الوحدة') + '<br>Unit</th><th>' + AR('السعر') + '<br>Rate</th><th>' + AR('الخاضع للضريبة') + '<br>Taxable amount</th><th>' + AR('نسبة الضريبة') +
      '<br>VAT %</th><th>' + AR('الضريبة') + '<br>VAT</th><th>' + AR('الإجمالي') + '<br>Line total</th></tr></thead><tbody>' + rows + '</tbody></table>' +

      '<table class="foot"><tr><td class="l"><div class="sec">AMOUNT IN WORDS / ' + AR('المبلغ كتابة') + '</div><div class="box words">' + esc(words.en) +
      '<br>' + AR(esc(words.ar)) + '</div>' +
      '<div class="sec mt">NOTES / ' + AR('ملاحظات') + '</div><div class="box">' + ed(inv.notes || '') + '</div>' +
      '<div class="qr">' + qrSvg(qr, 118) + '<div class="qrl">QR code / ' + AR('رمز الاستجابة السريعة') + '</div></div></td>' +
      '<td class="r"><table class="tot">' +
      (num(inv.discount_total) ? kv('Discount', 'الخصم', money(inv.discount_total)) : '') +
      kv('Taxable amount', 'المبلغ الخاضع للضريبة', money(inv.sub_total)) +
      kv('VAT', 'الضريبة', money(inv.tax_total)) +
      kv('Total', 'الإجمالي', money(inv.total)) +
      '<tr><td>Paid / ' + AR('المدفوع') + '</td><td class="v shade">' + money(paid) + '</td></tr>' +
      '<tr class="bal"><td>Balance due / ' + AR('الرصيد المستحق') + '</td><td class="v">' + esc(cur) + ' ' + money(inv.balance) + '</td></tr>' +
      '</table>' + bankBlock(p) + '</td></tr></table>' +
      '<table class="sig"><tr><td class="l"><div class="sec">Authorized signature / ' + AR('التوقيع المعتمد') + '</div></td>' +
      '<td class="r"><div class="sec">Received by / ' + AR('المستلم') + '</div></td></tr></table></div>';
  }

  function bankBlock(p) {
    if (!p.bank.length) return '';
    return '<div class="bank">' + p.bank.map(function (b) { return '<div><b>' + esc(b[0]) + ':</b> ' + esc(b[1]) + '</div>'; }).join('') + '</div>';
  }

  // ---------- Receipt voucher (Option A) ----------
  function modeTicks(mode) {
    var m = String(mode || '').toLowerCase();
    var is = function (re) { return re.test(m) ? ' on' : ''; };
    var known = /cash|check|cheque|bank|transfer|remittance/.test(m);
    return '<span class="tick' + is(/cash/) + '"></span>Cash / ' + AR('نقداً') + ' &nbsp; ' +
      '<span class="tick' + is(/check|cheque/) + '"></span>Cheque / ' + AR('شيك') + ' &nbsp; ' +
      '<span class="tick' + is(/bank|transfer|remittance/) + '"></span>Bank transfer / ' + AR('تحويل بنكي') +
      (m && !known ? ' &nbsp; <span class="tick on"></span>' + esc(mode) : '');
  }

  function renderReceipt(org, pay, contact) {
    pay = pay || {};
    var p = orgProfile(org);
    var cur = pay.currency_code || org.currency_code || 'SAR';
    var hasAmt = pay.amount != null && pay.amount !== '';
    var words = hasAmt ? amountWords(pay.amount, cur) : { en: '', ar: '' };
    var invs = (pay.invoices || []).map(function (x) {
      return x.invoice_number + (x.amount_applied != null ? ' (' + money(x.amount_applied) + ')' : '');
    }).join(', ');
    var cheque = (pay.check_details && pay.check_details.check_number) || pay.reference_number || '';
    var purpose = pay.description || (invs ? 'Payment against invoice(s) / سداد مقابل فاتورة' : '');
    var row = function (en, ar, v, tall) {
      return '<tr><td class="lab">' + en + ' / ' + AR(ar) + '</td><td class="v' + (tall ? ' tall' : '') + '">' + v + '</td></tr>';
    };
    return '<div class="doc rv">' + letterhead(p, 'RECEIPT VOUCHER', 'سند قبض') +
      '<table class="kv">' +
      '<tr><td>Voucher no. / ' + AR('رقم السند') + '</td><td class="v"><b>' + ed(pay.payment_number || '') + '</b></td></tr>' +
      '<tr><td>Date / ' + AR('التاريخ') + '</td><td class="v">' + ed(fmtDate(pay.date)) + '</td></tr>' +
      '<tr><td>Currency / ' + AR('العملة') + '</td><td class="v">' + ed(cur) + '</td></tr>' +
      '</table></td></tr></table>' +
      '<table class="amtwrap"><tr><td class="l"></td><td class="r"><div class="amt">Amount / ' + AR('المبلغ') + ' &nbsp; ' + esc(cur) + ' ' +
      ed(hasAmt ? money(pay.amount) : '', 'amtv') + '</div></td></tr></table>' +
      '<table class="rows">' +
      row('Received from', 'استلمنا من السيد / السادة', ed(pay.customer_name || '') + (arabicNameFromContact(contact) ? '<br>' + AR(esc(arabicNameFromContact(contact))) : '')) +
      row('VAT no.', 'الرقم الضريبي', ed((contact && contact.tax_reg_no) || '')) +
      row('The sum of (in words)', 'مبلغ وقدره (كتابة)', ed(words.en) + '<br>' + '<span class="ar">' + ed(words.ar) + '</span>', true) +
      '<tr><td class="lab">Payment method / ' + AR('طريقة الدفع') + '</td><td class="ticks">' + modeTicks(pay.payment_mode) + '</td></tr>' +
      row('Cheque / transfer no.', 'رقم الشيك / الحوالة', ed(cheque)) +
      row('Bank', 'البنك', ed(pay.bank_name || '')) +
      row('Against invoice(s)', 'مقابل فاتورة رقم', ed(invs)) +
      row('Being / Purpose', 'وذلك عن', ed(purpose), true) +
      '</table>' +
      '<table class="sig3"><tr><td><div class="s">Received by / ' + AR('المستلم') + '</div></td><td class="gap"></td>' +
      '<td><div class="s">Paid by / ' + AR('الدافع') + '</div></td><td class="gap"></td>' +
      '<td><div class="s">Accountant / ' + AR('المحاسب') + '</div></td></tr></table>' +
      '<div class="stamp">Stamp / ' + AR('الختم') + '</div></div>';
  }

  root.ZBPrint = {
    renderInvoice: renderInvoice,
    renderReceipt: renderReceipt,
    amountWords: amountWords,
    issueTime: issueTime,
    zatcaPayload: zatcaPayload,
    orgProfile: orgProfile,
    _test: { arInt: arInt, enInt: enInt }
  };
})(typeof window !== 'undefined' ? window : globalThis);
