/**
 * Approval Process: Techpack & Multi-Department Approval Portal (Google Apps Script version).
 *
 * The page (Index.html) is the same React app as the Cloud Run version, built with
 * `npm run build:gas`. Every request from the page arrives in api() below.
 *
 *  - Who you are: the Google Workspace account opening the web app (Session.getActiveUser).
 *  - Data: tabs in the Google Sheet this script is attached to.
 *  - Files: a private "Approval Process Uploads" folder in the owner's Google Drive.
 *  - Email: Gmail (MailApp), sent from the account that deployed the web app.
 *
 * Settings (Project Settings → Script properties), all optional:
 *  ALLOWED_DOMAINS       company email domains, comma separated (default: technosport.in)
 *  ADMIN_EMAILS          extra admins, comma separated (the script owner is always an admin)
 *  ALLOW_UNLISTED_USERS  "false" to block company accounts that are not on the Users tab
 *  SEND_EMAILS           "false" to turn off emails (in-app notifications still work)
 */

// ============================================================================
// Constants & settings
// ============================================================================

/** The approval steps, in order (same as the PRE-PRODUCTION TECHPACK APPROVAL sheet). Each one waits for the previous. */
var DEPARTMENTS = ['Design', 'Quality', 'Pattern', 'Merch', 'Fabric', 'Trims', 'Packing', 'Anirudh'];
var DEPARTMENT_LABELS = {
  Design: 'Design Dep', Quality: 'Quality', Pattern: 'Pattern', Merch: 'Merch', Fabric: 'BOM - Fabric', Trims: 'BOM - Trims',
  Packing: 'BOM - Packing', Anirudh: 'Approval - Anirudh',
};
var FINAL_DEPARTMENT = 'Anirudh';
var ROLES = ['Planner', 'Designer', 'Department Head', 'Team Member'];
var UPLOAD_FOLDER_NAME = 'Approval Process Uploads';
var MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

var PREVIEW_IMAGES = [
  '/src/assets/images/techpack_hoodie_cad_1796880318728.jpg',
  '/src/assets/images/techpack_overshirt_cad_1796880319024.jpg',
  '/src/assets/images/techpack_activewear_cad_1796880320702.jpg',
];

/** Sheet tabs and their columns. Type: s = text, b = TRUE/FALSE, n = number, l = comma list, j = JSON. */
var TABLES = {
  Users: {
    key: 'Email',
    cols: [['Email', 's'], ['Name', 's'], ['Role', 's'], ['Department', 's'], ['Title', 's'], ['Is_Admin', 'b'], ['Active', 'b']],
  },
  DepartmentRoles: {
    key: 'Department_Name',
    cols: [['Department_Name', 's'], ['Head_Approver_Email', 's'], ['Team_Member_Emails', 'l'], ['SLA_Target_Days', 'n']],
  },
  Styles: {
    key: 'Style_ID',
    cols: [
      ['Style_ID', 's'], ['Sample_No', 's'], ['Style_Description', 's'], ['Designer_Name', 's'], ['Bar', 's'], ['Production_Type', 's'],
      ['Lot_No', 's'], ['Season', 's'], ['Monthly_Plan', 's'], ['Created_Date', 's'], ['Target_Deadline', 's'],
      ['Assigned_Designer', 's'], ['Colorways', 's'], ['Techpack_URL', 's'], ['Techpack_Version', 's'], ['Overall_Status', 's'],
      ['Current_Bottleneck', 's'], ['Preview_Image', 's'],
    ].concat(DEPARTMENTS.reduce(function (acc, d) { return acc.concat([[d + '_Status', 's'], [d + '_Remarks', 's']]); }, []))
      .concat([['Last_Updated', 's'], ['Created_By', 's']]),
  },
  AuditLog: {
    key: 'Log_ID',
    cols: [
      ['Log_ID', 's'], ['Timestamp', 's'], ['Style_ID', 's'], ['Lot_No', 's'], ['Department', 's'], ['Action_Taken', 's'],
      ['Remarks', 's'], ['Techpack_Version', 's'], ['Updated_By', 's'], ['Attachment_URL', 's'],
    ],
  },
  Comments: {
    key: 'Comment_ID',
    cols: [
      ['Comment_ID', 's'], ['Style_ID', 's'], ['Author_Email', 's'], ['Author_Name', 's'], ['Author_Role', 's'], ['Body', 's'],
      ['Mentions', 'j'], ['Attachments', 'j'], ['Created_At', 's'],
    ],
  },
  Colors: {
    key: 'Color_Name',
    cols: [['Color_Name', 's'], ['Hex', 's']],
  },
  Notifications: {
    key: 'Notification_ID',
    cols: [
      ['Notification_ID', 's'], ['Recipient_Email', 's'], ['Recipient_Department', 's'], ['Style_ID', 's'], ['Type', 's'],
      ['Title', 's'], ['Message', 's'], ['Email_Dispatched_To', 's'], ['Is_Read', 'b'], ['Created_At', 's'],
    ],
  },
};

function settings_() {
  var p = PropertiesService.getScriptProperties();
  var list = function (v) {
    return String(v || '').split(/[,;\s]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
  };
  var domains = list(p.getProperty('ALLOWED_DOMAINS'));
  return {
    allowedDomains: domains.length ? domains : ['technosport.in'],
    adminEmails: list(p.getProperty('ADMIN_EMAILS')),
    allowUnlisted: String(p.getProperty('ALLOW_UNLISTED_USERS') || 'true').toLowerCase() !== 'false',
    sendEmails: String(p.getProperty('SEND_EMAILS') || 'true').toLowerCase() !== 'false',
  };
}

function ownerEmail_() {
  try {
    return String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  } catch (e) {
    return '';
  }
}

function isAllowedEmail_(email, cfg) {
  var domain = String(email).split('@')[1] || '';
  return cfg.allowedDomains.indexOf(domain.toLowerCase()) !== -1;
}

// ============================================================================
// Web app entry points
// ============================================================================

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Techpack Approval Process')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/** Called by the page through google.script.run.api(JSON). Returns JSON {status, data}. */
function api(requestJson) {
  var req;
  try {
    req = JSON.parse(requestJson);
  } catch (e) {
    return JSON.stringify({ status: 400, data: { error: 'Bad request.' } });
  }
  var method = String(req.method || 'GET').toUpperCase();
  var lock = null;
  var outbox = [];
  try {
    if (method !== 'GET') {
      lock = LockService.getScriptLock();
      lock.waitLock(30000);
      lockHeld_ = true;
    }
    var data = route_(method, String(req.path || ''), req.query || {}, req.body || {}, new Db_(), outbox);
    if (lock) {
      SpreadsheetApp.flush();
      lock.releaseLock();
      lock = null;
      lockHeld_ = false;
    }
    sendMails_(outbox);
    return JSON.stringify({ status: data && data.__status ? data.__status : 200, data: data && data.__status ? data.body : data });
  } catch (err) {
    if (err && err.httpStatus) {
      return JSON.stringify({ status: err.httpStatus, data: { error: err.message } });
    }
    console.error(err && err.stack ? err.stack : err);
    return JSON.stringify({ status: 500, data: { error: 'Something went wrong. Please try again.' } });
  } finally {
    if (lock) lock.releaseLock();
    lockHeld_ = false;
  }
}

function httpError_(status, message) {
  var e = new Error(message);
  e.httpStatus = status;
  return e;
}

function created_(body) {
  return { __status: 201, body: body };
}

// ============================================================================
// Sheet storage
// ============================================================================

function spreadsheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss) return ss;
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('Attach this script to a Google Sheet (Extensions → Apps Script) or set SPREADSHEET_ID.');
  return SpreadsheetApp.openById(id);
}

var sheetChecked_ = {};
var lockHeld_ = false; // true while this execution holds the script lock

function ensureSize_(sh, rows, cols) {
  if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
  if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows() + 200);
}

function writeHeader_(sh, t) {
  sh.getRange(1, 1, 1, t.cols.length)
    .setValues([t.cols.map(function (c) { return c[0]; })])
    .setFontWeight('bold')
    .setBackground('#f1f5f9');
  sh.setFrozenRows(1);
}

/** Returns the tab for a table, creating it, or moving old columns into the current layout when the columns changed. */
function sheetFor_(name) {
  var ss = spreadsheet_();
  var t = TABLES[name];
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    ensureSize_(sh, 1, t.cols.length);
    sh.getRange(1, 1, sh.getMaxRows(), t.cols.length).setNumberFormat('@');
    writeHeader_(sh, t);
    sheetChecked_[name] = true;
    return sh;
  }
  if (sheetChecked_[name]) return sh;
  var wanted = t.cols.map(function (c) { return c[0]; });
  if (headerOk_(readHeader_(sh), wanted)) {
    sheetChecked_[name] = true;
    return sh;
  }
  // Columns changed: only one execution may rewrite the tab. The page sends several requests at once,
  // so the others wait here and then see the new header.
  var lock = LockService.getScriptLock();
  var mine = !lockHeld_;
  if (mine && !lock.tryLock(120000)) throw httpError_(503, 'The portal is updating its sheet. Please reload in a minute.');
  try {
    SpreadsheetApp.flush();
    var header = readHeader_(sh);
    if (!headerOk_(header, wanted)) {
      if (header.indexOf(wanted[0]) === -1 && sh.getLastRow() > 1) {
        throw httpError_(500, 'The ' + name + ' tab header row looks wrong (no ' + wanted[0] + ' column). Not changing it; restore the header row or the sheet version.');
      }
      migrateSheet_(sh, t, header);
      SpreadsheetApp.flush();
    }
  } finally {
    if (mine) lock.releaseLock();
  }
  sheetChecked_[name] = true;
  return sh;
}

function readHeader_(sh) {
  var width = Math.max(sh.getLastColumn(), 1);
  return sh.getRange(1, 1, 1, width).getValues()[0].map(function (h) { return String(h).trim(); });
}

function headerOk_(header, wanted) {
  return header.slice(0, wanted.length).join('|') === wanted.join('|') && header.length <= wanted.length;
}

function migrateSheet_(sh, t, header) {
  var last = sh.getLastRow();
  var old = last > 1 ? sh.getRange(2, 1, last - 1, header.length).getValues() : [];
  var pos = {};
  header.forEach(function (h, i) { if (h) pos[h] = i; });
  var rows = old.filter(function (r) { return String(r[0]) !== ''; }).map(function (r) {
    var obj = {};
    t.cols.forEach(function (c) { obj[c[0]] = pos[c[0]] === undefined ? '' : r[pos[c[0]]]; });
    return obj;
  });
  if (t === TABLES.Styles) rows.forEach(normalizeOldStyle_);
  var width = Math.max(header.length, t.cols.length);
  ensureSize_(sh, rows.length + 1, width);
  sh.getRange(1, 1, Math.max(last, 1), width).clearContent();
  sh.getRange(1, 1, Math.max(rows.length + 1, last, 1), t.cols.length).setNumberFormat('@');
  writeHeader_(sh, t);
  if (rows.length) {
    sh.getRange(2, 1, rows.length, t.cols.length).setValues(rows.map(function (o) {
      return t.cols.map(function (c) { return o[c[0]] === null || o[c[0]] === undefined ? '' : String(o[c[0]]); });
    }));
  }
  console.log('Updated the columns of the ' + sh.getName() + ' tab (' + rows.length + ' rows kept).');
}

/** A style saved with the old department list: fill the new steps and point it at a step that still exists. */
function normalizeOldStyle_(s) {
  var ready = s.Overall_Status === 'Ready for Production';
  DEPARTMENTS.forEach(function (d) {
    if (!s[statusCol_(d)]) s[statusCol_(d)] = ready ? 'Approved' : 'Pending';
  });
  // A step that was removed (the old Final step): once every remaining step approved, the style is done.
  if (!ready && s.Overall_Status !== 'Not Started' && DEPARTMENTS.every(function (d) { return s[statusCol_(d)] === 'Approved'; })) {
    ready = true;
    s.Overall_Status = 'Ready for Production';
  }
  if (!s.Bar) s.Bar = 'A';
  if (!s.Sample_No) s.Sample_No = s.Lot_No || '';
  var b = String(s.Current_Bottleneck || '');
  var fix = b.match(/^Designer \(Fix (.+)\)$/);
  if (ready) s.Current_Bottleneck = 'Completed';
  else if (fix && DEPARTMENTS.indexOf(fix[1]) === -1) s.Current_Bottleneck = 'Designer (Fix ' + firstNotApproved_(s) + ')';
  else if (!fix && DEPARTMENTS.indexOf(b) === -1) s.Current_Bottleneck = firstNotApproved_(s);
}

function firstNotApproved_(s) {
  return DEPARTMENTS.filter(function (d) { return s[statusCol_(d)] !== 'Approved'; })[0] || 'Design';
}

function decode_(type, v) {
  var s = v === null || v === undefined ? '' : String(v);
  if (type === 'b') return s.toUpperCase() === 'TRUE';
  if (type === 'n') return s === '' ? 0 : Number(s);
  if (type === 'l') return s.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  if (type === 'j') {
    try { return s ? JSON.parse(s) : []; } catch (e) { return []; }
  }
  return s;
}

function encode_(type, v) {
  if (type === 'b') return v ? 'TRUE' : 'FALSE';
  if (type === 'n') return v === null || v === undefined ? '' : String(v);
  if (type === 'l') return (v || []).join(', ');
  if (type === 'j') return JSON.stringify(v || []);
  return v === null || v === undefined ? '' : String(v);
}

/** Reads each tab at most once per request; writes go straight to the sheet and the cache. */
function Db_() {
  this.cache = {};
}

Db_.prototype.load_ = function (name) {
  if (this.cache[name]) return this.cache[name];
  var t = TABLES[name];
  var sh = sheetFor_(name);
  var last = sh.getLastRow();
  var rows = [];
  var index = {};
  if (last > 1) {
    var values = sh.getRange(2, 1, last - 1, t.cols.length).getValues();
    for (var i = 0; i < values.length; i++) {
      var r = values[i];
      if (String(r[0]) === '') continue;
      var obj = {};
      for (var c = 0; c < t.cols.length; c++) obj[t.cols[c][0]] = decode_(t.cols[c][1], r[c]);
      index[String(obj[t.key])] = { row: i + 2, pos: rows.length };
      rows.push(obj);
    }
  }
  this.cache[name] = { sheet: sh, rows: rows, index: index };
  return this.cache[name];
};

Db_.prototype.all = function (name) {
  return this.load_(name).rows.map(function (r) { return Object.assign({}, r); });
};

Db_.prototype.get = function (name, key) {
  var c = this.load_(name);
  var hit = c.index[String(key)];
  return hit ? Object.assign({}, c.rows[hit.pos]) : null;
};

Db_.prototype.put = function (name, obj) {
  var t = TABLES[name];
  var c = this.load_(name);
  var key = String(obj[t.key]);
  var clean = {};
  var rowValues = t.cols.map(function (col) {
    clean[col[0]] = obj[col[0]] === undefined ? decode_(col[1], '') : obj[col[0]];
    return encode_(col[1], obj[col[0]]);
  });
  var hit = c.index[key];
  var rowNum;
  if (hit) {
    rowNum = hit.row;
    c.rows[hit.pos] = clean;
  } else {
    rowNum = Math.max(c.sheet.getLastRow(), 1) + 1;
    ensureSize_(c.sheet, rowNum, t.cols.length);
    c.index[key] = { row: rowNum, pos: c.rows.length };
    c.rows.push(clean);
  }
  // Plain-text format first, so Sheets never turns dates or IDs into something else.
  c.sheet.getRange(rowNum, 1, 1, t.cols.length).setNumberFormat('@').setValues([rowValues]);
};

/** Writes many rows at once (new rows appended, existing rows updated): one sheet call instead of one per row. */
Db_.prototype.putMany = function (name, objs) {
  if (!objs.length) return;
  var t = TABLES[name];
  var c = this.load_(name);
  var updates = [];
  var appends = [];
  objs.forEach(function (obj) {
    var clean = {};
    var values = t.cols.map(function (col) {
      clean[col[0]] = obj[col[0]] === undefined ? decode_(col[1], '') : obj[col[0]];
      return encode_(col[1], obj[col[0]]);
    });
    var key = String(obj[t.key]);
    var hit = c.index[key];
    if (hit) {
      c.rows[hit.pos] = clean;
      updates.push({ row: hit.row, values: values });
    } else {
      appends.push(values);
      c.index[key] = { row: 0, pos: c.rows.length };
      c.rows.push(clean);
    }
  });
  if (appends.length) {
    var start = Math.max(c.sheet.getLastRow(), 1) + 1;
    ensureSize_(c.sheet, start + appends.length - 1, t.cols.length);
    c.sheet.getRange(start, 1, appends.length, t.cols.length).setNumberFormat('@').setValues(appends);
    for (var i = 0; i < appends.length; i++) c.index[String(appends[i][0])].row = start + i;
  }
  if (updates.length) {
    // Rewrite the block between the first and last changed row in one go.
    updates.sort(function (a, b) { return a.row - b.row; });
    var first = updates[0].row;
    var lastRow = updates[updates.length - 1].row;
    var block = c.sheet.getRange(first, 1, lastRow - first + 1, t.cols.length).getValues().map(function (r) {
      return r.map(function (v) { return v === null || v === undefined ? '' : String(v); });
    });
    updates.forEach(function (u) { block[u.row - first] = u.values; });
    c.sheet.getRange(first, 1, block.length, t.cols.length).setNumberFormat('@').setValues(block);
  }
};

var idSeq_ = 0;
var idLast_ = 0;
/** Sortable unique id: time, then a per-run sequence, then randomness. */
function newId_() {
  var now = Date.now();
  if (now === idLast_) idSeq_++;
  else { idLast_ = now; idSeq_ = 0; }
  var rand = Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  return pad_(now.toString(36), 9) + pad_(idSeq_.toString(36), 3) + rand;
}

function pad_(s, n) {
  while (s.length < n) s = '0' + s;
  return s;
}

function nowIso_() {
  return new Date().toISOString();
}

// ============================================================================
// Users & sessions
// ============================================================================

function currentUser_(db) {
  var cfg = settings_();
  var email = '';
  try {
    email = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  } catch (e) {
    email = '';
  }
  if (!email) {
    throw httpError_(401, 'Please open this portal while signed in to your ' +
      cfg.allowedDomains.map(function (d) { return '@' + d; }).join(' / ') + ' Google account.');
  }
  var isOwner = email === ownerEmail_();
  if (!isAllowedEmail_(email, cfg) && !isOwner) {
    throw httpError_(403, 'Only ' + cfg.allowedDomains.map(function (d) { return '@' + d; }).join(', ') + ' accounts can use this portal.');
  }
  var envAdmin = isOwner || cfg.adminEmails.indexOf(email) !== -1;
  var row = db.get('Users', email);
  if (row && row.Active === false && !envAdmin) throw httpError_(403, 'Your access to this portal has been turned off. Contact an admin.');
  if (row && (row.Active !== false || envAdmin)) {
    return {
      Email: email, Name: row.Name || email.split('@')[0], Role: row.Role, Department: row.Department || null,
      Title: row.Title || '', Is_Admin: Boolean(row.Is_Admin) || envAdmin, Active: true, Listed: true,
    };
  }
  if (!cfg.allowUnlisted && !envAdmin) {
    throw httpError_(403, 'You are not on the portal Users list yet. Ask an admin to add ' + email + '.');
  }
  return {
    Email: email, Name: email.split('@')[0], Role: 'Team Member', Department: null, Title: 'Viewer',
    Is_Admin: envAdmin, Active: true, Listed: false,
  };
}

function listUsers_(db, includeInactive) {
  return db.all('Users')
    .filter(function (u) { return includeInactive || u.Active !== false; })
    .map(function (u) {
      return {
        Email: u.Email, Name: u.Name, Role: u.Role, Department: u.Department || null, Title: u.Title || '',
        Is_Admin: Boolean(u.Is_Admin), Active: u.Active !== false,
      };
    })
    .sort(function (a, b) { return a.Role.localeCompare(b.Role) || a.Name.localeCompare(b.Name); });
}

function getAllDepartmentRoles_(db) {
  var rows = db.all('DepartmentRoles');
  return DEPARTMENTS.map(function (d) {
    var r = rows.filter(function (x) { return x.Department_Name === d; })[0];
    return {
      Department_Name: d,
      Head_Approver_Email: String((r && r.Head_Approver_Email) || '').toLowerCase(),
      Team_Member_Emails: r ? (r.Team_Member_Emails || []).map(function (e) { return String(e).toLowerCase(); }) : [],
      SLA_Target_Days: Number(r && r.SLA_Target_Days) || 2,
    };
  });
}

function canManageRouting_(u) {
  return u.Is_Admin || u.Role === 'Planner' || (u.Role === 'Department Head' && u.Department === FINAL_DEPARTMENT);
}

// ============================================================================
// Workflow helpers
// ============================================================================

function statusCol_(d) { return d + '_Status'; }
function remarksCol_(d) { return d + '_Remarks'; }

function isSafeUrl_(url) {
  if (!String(url).trim()) return true;
  return /^https?:\/\/[^\s]+$/i.test(url);
}

function enrichStyle_(style, deptMap) {
  var now = new Date();
  var last = Date.parse(style.Last_Updated);
  var days = isNaN(last) ? 0 : Math.max(0, Math.floor((now.getTime() - last) / 86400000));
  var deadline = new Date(style.Target_Deadline + 'T23:59:59Z');
  var open = style.Overall_Status !== 'Ready for Production';
  var overdue = open && !isNaN(deadline.getTime()) && now > deadline;
  var breached = overdue;
  if (open && DEPARTMENTS.indexOf(style.Current_Bottleneck) !== -1) {
    var cfg = deptMap[style.Current_Bottleneck];
    if (cfg && days > cfg.SLA_Target_Days) breached = true;
  }
  var out = Object.assign({}, style);
  out.Is_Overdue = overdue;
  out.Days_Since_Update = days;
  out.SLA_Breached = breached;
  return out;
}

function deptMap_(roles) {
  var m = {};
  roles.forEach(function (r) { m[r.Department_Name] = r; });
  return m;
}

function notify_(db, outbox, p) {
  var to = String(p.to || '').trim().toLowerCase();
  if (to.indexOf('@') === -1) return;
  var cfg = settings_();
  var id = newId_();
  db.put('Notifications', {
    Notification_ID: id, Recipient_Email: to, Recipient_Department: p.dept || '', Style_ID: p.styleId, Type: p.type,
    Title: p.title, Message: p.message, Email_Dispatched_To: cfg.sendEmails ? to : '', Is_Read: false, Created_At: nowIso_(),
  });
  outbox.push({ to: to, subject: p.title, text: p.message, styleId: p.styleId });
}

function audit_(db, p) {
  db.put('AuditLog', {
    Log_ID: newId_(), Timestamp: nowIso_(), Style_ID: p.styleId, Lot_No: p.lotNo, Department: p.department,
    Action_Taken: p.action, Remarks: p.remarks, Techpack_Version: p.version, Updated_By: p.by, Attachment_URL: p.attachment || '',
  });
}

function notificationJson_(n) {
  var out = Object.assign({}, n);
  out.Recipient_Department = n.Recipient_Department || null;
  return out;
}

// ============================================================================
// Email
// ============================================================================

function appUrl_() {
  try {
    return ScriptApp.getService().getUrl() || '';
  } catch (e) {
    return '';
  }
}

function escapeHtml_(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function sendMails_(mails) {
  if (!mails.length || !settings_().sendEmails) return;
  var base = appUrl_();
  mails.forEach(function (m) {
    try {
      var link = base && m.styleId ? base + '?style=' + encodeURIComponent(m.styleId) : base;
      var html =
        '<div style="font-family:Arial,sans-serif;font-size:14px;color:#0f172a;max-width:560px">' +
        '<p style="white-space:pre-line">' + escapeHtml_(m.text) + '</p>' +
        (link ? '<p><a href="' + escapeHtml_(link) + '" style="display:inline-block;background:#0f172a;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">' +
          (m.styleId ? 'Open style' : 'Open portal') + '</a></p>' : '') +
        '<p style="color:#64748b;font-size:12px">Approval Process portal: automatic message.</p></div>';
      MailApp.sendEmail({
        to: m.to,
        subject: '[Techpack] ' + m.subject,
        body: m.text + (link ? '\n\nOpen: ' + link : ''),
        htmlBody: html,
        name: 'Techpack Portal',
      });
    } catch (e) {
      console.error('Email to ' + m.to + ' failed: ' + e);
    }
  });
}

// ============================================================================
// Files (Drive)
// ============================================================================

function uploadFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('UPLOAD_FOLDER_ID');
  if (id) {
    try {
      return DriveApp.getFolderById(id);
    } catch (e) {
      /* folder was deleted: make a new one */
    }
  }
  var folder = DriveApp.createFolder(UPLOAD_FOLDER_NAME);
  props.setProperty('UPLOAD_FOLDER_ID', folder.getId());
  return folder;
}

function handleUpload_(user, body, kind) {
  var filename = String(body.filename || '');
  var content = String(body.contentBase64 || '');
  if (!filename || !content) throw httpError_(400, 'Filename and file content are required.');
  var m = filename.toLowerCase().match(/\.[a-z0-9]+$/);
  var ext = m ? m[0] : '';
  var allowed = kind === 'techpack' ? ['.pdf', '.png', '.jpg', '.jpeg'] : ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
  if (allowed.indexOf(ext) === -1) throw httpError_(400, 'Allowed file types: ' + allowed.join(', '));
  var b64 = content.indexOf(',') !== -1 ? content.split(',')[1] : content;
  var bytes;
  try {
    bytes = Utilities.base64Decode(b64);
  } catch (e) {
    throw httpError_(400, 'The file could not be read.');
  }
  if (bytes.length === 0 || bytes.length > MAX_UPLOAD_BYTES) throw httpError_(400, 'File must be between 1 byte and 5 MB.');
  var types = { '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
  var safeBase = filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_. -]+/g, '_').slice(0, 80);
  var name = kind + '_' + Date.now() + '_' + safeBase + ext;
  var file = uploadFolder_().createFile(Utilities.newBlob(bytes, types[ext], name));
  file.setDescription('Uploaded by ' + user.Email);
  // Let colleagues open the techpack link. Some Workspace policies forbid link sharing: then it stays private.
  try {
    file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    console.warn('Could not share ' + name + ' with the domain: ' + e);
  }
  return created_({ url: 'https://drive.google.com/file/d/' + file.getId() + '/view', filename: name });
}

/** Image previews: only files inside the portal's upload folder, never anything else in the owner's Drive. */
function fileContent_(fileId) {
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(fileId)) throw httpError_(404, 'File not found.');
  var file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (e) {
    throw httpError_(404, 'File not found.');
  }
  var folderId = uploadFolder_().getId();
  var parents = file.getParents();
  var inFolder = false;
  while (parents.hasNext()) {
    if (parents.next().getId() === folderId) inFolder = true;
  }
  if (!inFolder || file.isTrashed()) throw httpError_(404, 'File not found.');
  if (file.getSize() > MAX_UPLOAD_BYTES) throw httpError_(400, 'File is too large to preview.');
  var blob = file.getBlob();
  return { mimeType: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) };
}

// ============================================================================
// Styles & analytics
// ============================================================================

function filterStyles_(styles, timeframe, refDateStr, plan) {
  if (plan && plan !== 'ALL') {
    var plans = {};
    String(plan).split(',').forEach(function (p) { p = p.trim().toLowerCase(); if (p) plans[p] = true; });
    styles = styles.filter(function (s) { return plans[String(s.Monthly_Plan || '').trim().toLowerCase()] === true; });
  }
  if (!timeframe || timeframe === 'all') return styles;
  var ref = refDateStr && !isNaN(Date.parse(refDateStr)) ? new Date(refDateStr) : new Date();
  var y = ref.getUTCFullYear(), mo = ref.getUTCMonth(), day = ref.getUTCDate();
  return styles.filter(function (s) {
    var d = new Date(s.Created_Date);
    if (isNaN(d.getTime())) return true;
    if (timeframe === 'day') return d.getUTCFullYear() === y && d.getUTCMonth() === mo && d.getUTCDate() === day;
    if (timeframe === 'week') return Math.abs(ref.getTime() - d.getTime()) / 86400000 <= 7;
    if (timeframe === 'month') {
      var target = MONTHS[mo] + ' ' + y;
      return s.Monthly_Plan.toLowerCase() === target.toLowerCase() || (d.getUTCFullYear() === y && d.getUTCMonth() === mo);
    }
    if (timeframe === 'year') return d.getUTCFullYear() === y || String(s.Monthly_Plan).slice(-4) === String(y);
    return true;
  });
}

function loadStyles_(db, query) {
  var roles = getAllDepartmentRoles_(db);
  var map = deptMap_(roles);
  var styles = db.all('Styles')
    .map(function (s) { return enrichStyle_(s, map); })
    .sort(function (a, b) { return b.Last_Updated.localeCompare(a.Last_Updated); });
  return { styles: filterStyles_(styles, query.timeframe, query.refDate, query.monthlyPlan), roles: roles, map: map };
}

function analytics_(db, query) {
  var loaded = loadStyles_(db, query);
  var styles = loaded.styles;
  var ids = {};
  styles.forEach(function (s) { ids[s.Style_ID] = true; });
  var corrections = {};
  db.all('AuditLog').forEach(function (a) {
    if (a.Action_Taken === 'Correction Needed' && ids[a.Style_ID]) corrections[a.Department] = (corrections[a.Department] || 0) + 1;
  });
  var matrix = DEPARTMENTS.map(function (dept) {
    var cfg = loaded.map[dept];
    var pending = 0, bottleneck = 0, approved = 0, breach = 0, overdue = [];
    styles.forEach(function (s) {
      var st = s[statusCol_(dept)];
      if (st === 'Pending') pending++;
      if (st === 'Approved') approved++;
      if (s.Overall_Status === 'Not Started') return; // the designer has not sent techpack V1 yet
      if (s.Current_Bottleneck === dept) bottleneck++;
      var active = s.Current_Bottleneck === dept || s.Current_Bottleneck === 'Designer (Fix ' + dept + ')';
      if (active && s.SLA_Breached) { breach++; overdue.push(s.Style_ID); }
    });
    return {
      department: dept,
      label: DEPARTMENT_LABELS[dept],
      headEmail: cfg.Head_Approver_Email, slaTargetDays: cfg.SLA_Target_Days,
      pendingCount: pending, bottleneckCount: bottleneck, approvedCount: approved,
      correctionsRaisedCount: corrections[dept] || 0, slaBreachCount: breach, overdueStyles: overdue,
    };
  });
  var count = function (fn) { return styles.filter(fn).length; };
  return {
    totalPlanned: styles.length,
    readyForProduction: count(function (s) { return s.Overall_Status === 'Ready for Production'; }),
    inProgressOrPending: count(function (s) { return s.Overall_Status === 'Pending Approval' || s.Overall_Status === 'In Progress'; }),
    correctionNeeded: count(function (s) { return s.Overall_Status === 'Correction Needed'; }),
    notStarted: count(function (s) { return s.Overall_Status === 'Not Started'; }),
    slaBreachTotal: count(function (s) { return s.SLA_Breached; }),
    departmentMatrix: matrix,
  };
}

var STYLE_ID_RE = /^[A-Z0-9][A-Z0-9\/_.-]{1,29}$/;

function createStyle_(db, outbox, user, b) {
  if (user.Role !== 'Planner' && user.Role !== 'Designer' && !user.Is_Admin) throw httpError_(403, 'Only a Planner, a Designer or an admin can add a new style.');
  var text = function (k) { return String(b[k] === undefined || b[k] === null ? '' : b[k]).trim(); };
  var styleId = text('Style_ID').toUpperCase();
  var description = text('Style_Description').toUpperCase();
  var plan = text('Monthly_Plan');
  var deadline = text('Target_Deadline');
  // A designer (who is not also an admin or Planner) always adds the style for themselves.
  var designerEmail = user.Role === 'Designer' && !user.Is_Admin ? user.Email : text('Assigned_Designer').toLowerCase();
  var productionType = text('Production_Type').toUpperCase();
  if (!STYLE_ID_RE.test(styleId)) throw httpError_(400, 'Style No must be 2–30 letters, numbers or / - _ . (e.g., OR51/137).');
  if (!description || !plan || !designerEmail) throw httpError_(400, 'Style No, Style Description, Monthly Plan and Designer are required.');
  if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw httpError_(400, 'Target Deadline must be a date (YYYY-MM-DD).');
  if (productionType && productionType !== 'INHOUSE' && productionType !== 'FOB') throw httpError_(400, 'Inhouse / FOB must be INHOUSE or FOB.');
  var designer = db.get('Users', designerEmail);
  if (!designer || designer.Role !== 'Designer' || designer.Active === false) {
    throw httpError_(400, 'Assigned Designer must be an active Designer in the Users list.');
  }
  if (db.get('Styles', styleId)) throw httpError_(409, 'Style ' + styleId + ' already exists in Master Style Tracker.');
  var preview = PREVIEW_IMAGES.indexOf(b.Preview_Image) !== -1 ? b.Preview_Image : PREVIEW_IMAGES[0];
  var now = nowIso_();
  var style = {
    Style_ID: styleId, Sample_No: text('Sample_No').toUpperCase() || 'NILL', Style_Description: description,
    Designer_Name: designer.Name, Bar: 'A', Production_Type: productionType,
    Lot_No: text('Lot_No'), Season: text('Season').toUpperCase(), Monthly_Plan: plan, Created_Date: now, Target_Deadline: deadline,
    Assigned_Designer: designerEmail, Colorways: text('Colorways'), Techpack_URL: '', Techpack_Version: 'V0',
    Overall_Status: 'Not Started', Current_Bottleneck: 'Design', Preview_Image: preview, Last_Updated: now, Created_By: user.Email,
  };
  DEPARTMENTS.forEach(function (d) { style[statusCol_(d)] = 'Pending'; style[remarksCol_(d)] = ''; });
  db.put('Styles', style);
  audit_(db, {
    styleId: styleId, lotNo: style.Sample_No, department: 'Planning', action: 'Style Intake Created', version: 'V0', by: user.Email,
    remarks: description + ' planned for ' + plan + (deadline ? ', target deadline ' + deadline : '') + '. Assigned to ' + designer.Name + '.',
  });
  notify_(db, outbox, {
    to: designerEmail, dept: 'Design', styleId: styleId, type: 'ASSIGNMENT',
    title: 'New Style Assigned: ' + styleId + ' (' + description + ')',
    message: user.Name + ' assigned ' + styleId + ' (' + description + ')' + (deadline ? ' with deadline ' + deadline : '') +
      '. Open the style to add colorways and submit the V1 techpack.',
  });
  return created_(style);
}

function notifyDept_(db, outbox, role, p) {
  if (!role) return;
  [role.Head_Approver_Email].concat(role.Team_Member_Emails || []).forEach(function (to) {
    if (to) notify_(db, outbox, Object.assign({ to: to }, p));
  });
}

function submitTechpack_(db, outbox, user, styleId, b) {
  if (user.Role !== 'Designer') throw httpError_(403, 'Only a Designer can enter colorways and submit Techpack versions.');
  var colorways = String(b.Colorways || '').trim();
  var url = String(b.Techpack_URL || '').trim();
  var notes = String(b.Revision_Notes || '').trim();
  if (!colorways) throw httpError_(400, 'Colorway details are required before submitting a Techpack.');
  if (!url || !isSafeUrl_(url)) throw httpError_(400, 'A valid Techpack PDF upload or http(s) URL is required.');
  var style = db.get('Styles', styleId);
  if (!style) throw httpError_(404, 'Style not found.');
  if (!style.Assigned_Designer) {
    throw httpError_(403, 'Designer ' + (style.Designer_Name || '') + ' is not linked to a login yet: an admin adds them on the Users page.');
  }
  if (style.Assigned_Designer.toLowerCase() !== user.Email) {
    throw httpError_(403, 'Only the assigned designer (' + style.Assigned_Designer + ') can submit Techpack revisions for ' + styleId + '.');
  }
  if (style.Overall_Status === 'Ready for Production') throw httpError_(400, 'Style is already Ready for Production and locked.');
  if (style.Overall_Status === 'Pending Approval') {
    throw httpError_(400, 'Techpack ' + style.Techpack_Version + ' is under department review. A revision can be uploaded when a correction is requested.');
  }
  var currentVer = parseInt(String(style.Techpack_Version).replace(/^V/i, ''), 10) || 0;
  var nextVersion = 'V' + (currentVer + 1);
  var isRevision = currentVer >= 1;
  var reset = [];
  DEPARTMENTS.forEach(function (d) {
    if (style[statusCol_(d)] === 'Correction Needed') { style[statusCol_(d)] = 'Pending'; reset.push(d); }
  });
  var nextDept = DEPARTMENTS.filter(function (d) { return style[statusCol_(d)] !== 'Approved'; })[0] || 'Design';
  Object.assign(style, {
    Colorways: colorways, Techpack_URL: url, Techpack_Version: nextVersion,
    Overall_Status: 'Pending Approval', Current_Bottleneck: nextDept, Last_Updated: nowIso_(),
  });
  db.put('Styles', style);
  audit_(db, {
    styleId: styleId, lotNo: style.Lot_No, department: 'Design', version: nextVersion, by: user.Email, attachment: url,
    action: isRevision ? 'Revised Techpack Submitted' : 'Techpack Submitted',
    remarks: notes || (isRevision
      ? 'Uploaded revised Techpack ' + nextVersion + '; ' + (reset.join(', ') || 'Correction Needed') + ' reset to Pending.'
      : 'Finalized colorways (' + colorways + ') and submitted initial Techpack ' + nextVersion + '.'),
  });
  var role = getAllDepartmentRoles_(db).filter(function (d) { return d.Department_Name === nextDept; })[0];
  notifyDept_(db, outbox, role, {
    dept: nextDept, styleId: styleId, type: 'APPROVAL_NEEDED',
    title: styleId + ' (' + nextVersion + ') Ready for ' + nextDept + ' Review',
    message: user.Name + ' submitted ' + nextVersion + ' for ' + styleId + (notes ? ' — "' + notes + '"' : '') +
      '. The pipeline is now waiting on ' + nextDept + '.',
  });
  return enrichStyle_(style, deptMap_(getAllDepartmentRoles_(db)));
}

function decide_(db, outbox, user, styleId, dept, b) {
  if (DEPARTMENTS.indexOf(dept) === -1) throw httpError_(400, 'Invalid department.');
  var roles = getAllDepartmentRoles_(db);
  var role = roles.filter(function (d) { return d.Department_Name === dept; })[0];
  var authorized = user.Listed && user.Role === 'Department Head' &&
    ((role.Head_Approver_Email !== '' && user.Email === role.Head_Approver_Email) || user.Department === dept);
  if (!authorized) {
    throw httpError_(403, 'Approval locked: only the ' + dept + ' Department Head' +
      (role.Head_Approver_Email ? ' (' + role.Head_Approver_Email + ')' : '') + ' can record a decision for ' + dept + '.');
  }
  var decision = b.decision;
  if (decision !== 'Approved' && decision !== 'Correction Needed') throw httpError_(400, "Decision must be 'Approved' or 'Correction Needed'.");
  var remarks = String(b.remarks || '').trim();
  if (decision === 'Correction Needed' && !remarks) {
    throw httpError_(400, 'Official remarks explaining the required fix are mandatory when raising a correction.');
  }
  var style = db.get('Styles', styleId);
  if (!style) throw httpError_(404, 'Style not found.');
  if (style.Overall_Status === 'Not Started' || style.Overall_Status === 'In Progress') throw httpError_(400, 'Designer must submit Techpack V1 before department reviews can begin.');
  if (style.Overall_Status === 'Correction Needed') throw httpError_(400, 'Style is awaiting a revised Techpack from the Assigned Designer.');
  if (style.Overall_Status === 'Ready for Production') throw httpError_(400, 'Style has completed all approvals and is Ready for Production.');
  if (style.Current_Bottleneck !== dept) throw httpError_(400, 'Sequential pipeline gate: currently awaiting ' + style.Current_Bottleneck + ', not ' + dept + '.');

  var now = nowIso_();
  if (decision === 'Approved') {
    style[statusCol_(dept)] = 'Approved';
    style[remarksCol_(dept)] = remarks || 'Approved';
    var nextDept = DEPARTMENTS.slice(DEPARTMENTS.indexOf(dept) + 1).filter(function (d) { return style[statusCol_(d)] !== 'Approved'; })[0] || null;
    Object.assign(style, {
      Overall_Status: nextDept ? 'Pending Approval' : 'Ready for Production',
      Current_Bottleneck: nextDept || 'Completed',
      Last_Updated: now,
    });
    db.put('Styles', style);
    audit_(db, { styleId: styleId, lotNo: style.Lot_No, department: dept, action: 'Approved', remarks: remarks || dept + ' sign-off recorded.', version: style.Techpack_Version, by: user.Email });
    if (nextDept) {
      notifyDept_(db, outbox, roles.filter(function (d) { return d.Department_Name === nextDept; })[0], {
        dept: nextDept, styleId: styleId, type: 'APPROVAL_NEEDED',
        title: styleId + ' Advanced to ' + nextDept,
        message: dept + ' approved ' + styleId + ' (' + style.Techpack_Version + '). Please review and sign off.',
      });
    } else {
      audit_(db, { styleId: styleId, lotNo: style.Lot_No, department: 'System', action: 'Ready for Production', remarks: 'All ' + DEPARTMENTS.length + ' approval steps approved ' + style.Techpack_Version + '.', version: style.Techpack_Version, by: user.Email });
      var prod = roles.filter(function (d) { return d.Department_Name === 'Merch'; })[0];
      var seen = {};
      [style.Assigned_Designer, style.Created_By, prod.Head_Approver_Email].concat(prod.Team_Member_Emails).forEach(function (to) {
        to = String(to || '').toLowerCase();
        if (!to || seen[to]) return;
        seen[to] = true;
        notify_(db, outbox, {
          to: to, dept: 'Merch', styleId: styleId, type: 'READY_FOR_PRODUCTION',
          title: styleId + ' Ready for Production',
          message: 'All ' + DEPARTMENTS.length + ' approval steps including the final approval have signed off on ' + styleId +
            ' (' + (style.Style_Description || style.Lot_No) + ', ' + style.Techpack_Version + ').',
        });
      });
    }
  } else {
    style[statusCol_(dept)] = 'Correction Needed';
    style[remarksCol_(dept)] = remarks;
    Object.assign(style, { Overall_Status: 'Correction Needed', Current_Bottleneck: 'Designer (Fix ' + dept + ')', Last_Updated: now });
    db.put('Styles', style);
    audit_(db, { styleId: styleId, lotNo: style.Lot_No, department: dept, action: 'Correction Needed', remarks: remarks, version: style.Techpack_Version, by: user.Email });
    notify_(db, outbox, {
      to: style.Assigned_Designer, dept: 'Design', styleId: styleId, type: 'CORRECTION_NEEDED',
      title: 'Correction Needed: ' + styleId + ' (' + dept + ')',
      message: dept + ' Head (' + user.Name + ') requested changes: "' + remarks + '". Upload a revised techpack to continue.',
    });
  }
  return enrichStyle_(style, deptMap_(roles));
}

function listColors_(db) {
  return db.all('Colors').map(function (c) { return { Name: c.Color_Name, Hex: c.Hex || '' }; });
}

/** Replaces the whole color list (admins can also edit the Colors tab in the Sheet directly). */
function saveColors_(db, input) {
  if (!Array.isArray(input)) throw httpError_(400, 'colors must be a list.');
  if (input.length > 3000) throw httpError_(400, 'At most 3000 colors.');
  var seen = {};
  var rows = [];
  input.forEach(function (raw) {
    var name = String((raw && raw.Name) || '').replace(/[,\t|]+/g, ' ').replace(/\s+/g, ' ').trim();
    var hex = String((raw && raw.Hex) || '').trim().toUpperCase();
    if (!name) return;
    if (name.length > 60) throw httpError_(400, 'Color name is too long: ' + name.slice(0, 20) + '…');
    if (hex && hex.charAt(0) !== '#') hex = '#' + hex;
    if (hex && !/^#[0-9A-F]{6}$/.test(hex)) throw httpError_(400, 'Color code for ' + name + ' must look like #1F2A44.');
    if (seen[name.toUpperCase()]) return;
    seen[name.toUpperCase()] = true;
    rows.push([name, hex]);
  });
  var sh = sheetFor_('Colors');
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, 2).clearContent();
  if (rows.length) {
    ensureSize_(sh, rows.length + 1, 2);
    sh.getRange(2, 1, rows.length, 2).setNumberFormat('@').setValues(rows);
  }
  delete db.cache.Colors;
  return listColors_(db);
}

/** Imported styles only carry the designer's name: give them to the Designer login with the same name. */
function designerKey_(name) {
  return String(name || '').trim().toUpperCase().replace(/[^A-Z ]+/g, '').replace(/\s+/g, ' ');
}

function sameDesigner_(excelName, userName) {
  var a = designerKey_(excelName);
  var b = designerKey_(userName);
  if (!a || !b) return false;
  if (a === b || b.split(' ')[0] === a || a.split(' ')[0] === b) return true;
  var alias = { SHASTI: 'SHASHTI', SHASHTI: 'SHASTI' };
  return alias[a] === b.split(' ')[0] || alias[b.split(' ')[0]] === a;
}

function linkDesignerStyles_(db, email, name) {
  var changed = db.all('Styles').filter(function (s) {
    return !s.Assigned_Designer && sameDesigner_(s.Designer_Name, name);
  });
  changed.forEach(function (s) { s.Assigned_Designer = email; });
  db.putMany('Styles', changed);
  return changed.length;
}

// ============================================================================
// Comments & notifications
// ============================================================================

function commentsFor_(db, styleId) {
  return db.all('Comments')
    .filter(function (c) { return c.Style_ID === styleId; })
    .sort(function (a, b) { return a.Created_At.localeCompare(b.Created_At) || a.Comment_ID.localeCompare(b.Comment_ID); });
}

function postComment_(db, outbox, user, styleId, b) {
  var text = String(b.body || '').trim();
  var attachments = (Array.isArray(b.attachments) ? b.attachments : [])
    .map(function (u) { return String(u).trim(); })
    .filter(function (u) { return /^https:\/\/drive\.google\.com\/file\/d\/[a-zA-Z0-9_-]+\/view(?:\?.*)?$/i.test(u); })
    .slice(0, 6);
  if (text.length > 2000) throw httpError_(400, 'Comment text must be 2000 characters or fewer.');
  if (!text && attachments.length === 0) throw httpError_(400, 'Please enter a comment or attach at least one image.');
  if (!db.get('Styles', styleId)) throw httpError_(404, 'Style not found.');

  var seenM = {};
  var mentions = (text.match(/@([a-zA-Z0-9._@-]+)/g) || [])
    .map(function (m) { return m.slice(1).replace(/[.\-]+$/, ''); })
    .filter(function (m) { if (seenM[m]) return false; seenM[m] = true; return true; });
  var roles = getAllDepartmentRoles_(db);
  var users = listUsers_(db, false);
  var message = user.Name + ' on ' + styleId + ': ' + (text ? '"' + text + '"' : 'shared ' + attachments.length + ' image attachment(s).');
  var aliases = { qa: 'Quality', bom: 'Fabric', designdep: 'Design' };

  db.put('Comments', {
    Comment_ID: newId_(), Style_ID: styleId, Author_Email: user.Email, Author_Name: user.Name,
    Author_Role: user.Department ? user.Role + ' (' + user.Department + ')' : user.Role,
    Body: text, Mentions: mentions, Attachments: attachments, Created_At: nowIso_(),
  });
  var notified = {};
  notified[user.Email] = true;
  mentions.forEach(function (token) {
    var lower = token.toLowerCase();
    var deptName = DEPARTMENTS.filter(function (d) { return d.toLowerCase() === lower; })[0] || aliases[lower];
    if (deptName) {
      var d = roles.filter(function (r) { return r.Department_Name === deptName; })[0];
      [d.Head_Approver_Email].concat(d.Team_Member_Emails).forEach(function (to) {
        if (to && !notified[to]) {
          notified[to] = true;
          notify_(db, outbox, { to: to, dept: deptName, styleId: styleId, type: 'MENTION', title: user.Name + ' mentioned @' + deptName + ' on ' + styleId, message: message });
        }
      });
      return;
    }
    var u = users.filter(function (x) {
      return x.Email === lower || x.Email.split('@')[0] === lower || x.Name.replace(/\s+/g, '').toLowerCase() === lower;
    })[0];
    if (u && !notified[u.Email]) {
      notified[u.Email] = true;
      notify_(db, outbox, { to: u.Email, dept: u.Department, styleId: styleId, type: 'MENTION', title: user.Name + ' tagged you on ' + styleId, message: message });
    }
  });
  return created_(commentsFor_(db, styleId));
}

function notificationsFor_(db, user, scope) {
  var all = scope === 'all' && user.Is_Admin;
  var rows = db.all('Notifications');
  if (!all) rows = rows.filter(function (n) { return n.Recipient_Email === user.Email; });
  rows.sort(function (a, b) { return b.Created_At.localeCompare(a.Created_At) || b.Notification_ID.localeCompare(a.Notification_ID); });
  return rows.slice(0, all ? 100 : 60).map(notificationJson_);
}

// ============================================================================
// Router
// ============================================================================

/** Matches the API path and decodes each captured part (a Style No can contain "/", sent as %2F). */
function matchPath_(path, re) {
  var m = path.match(re);
  if (!m) return null;
  try {
    return m.map(function (part, i) { return i === 0 || part === undefined ? part : decodeURIComponent(part); });
  } catch (e) {
    throw httpError_(400, 'Bad address.');
  }
}

function route_(method, path, query, body, db, outbox) {
  var m;
  var cfg = settings_();

  if (method === 'GET' && path === '/api/session') {
    var me = null;
    try {
      me = currentUser_(db);
    } catch (e) {
      if (!e.httpStatus) throw e;
      if (e.httpStatus === 403) throw e;
    }
    return { user: me, devLogin: false, allowedDomains: cfg.allowedDomains };
  }
  if (method === 'POST' && path === '/api/logout') return { ok: true };

  var user = currentUser_(db);

  // ---------------- Users
  if (method === 'GET' && path === '/api/users') {
    return { currentUser: user, users: listUsers_(db, user.Is_Admin) };
  }
  if (method === 'PUT' && (m = matchPath_(path, /^\/api\/users\/([^/]+)$/))) {
    if (!user.Is_Admin) throw httpError_(403, 'Only an admin can do this.');
    var email = String(m[1]).trim().toLowerCase();
    if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(email)) throw httpError_(400, 'Enter a valid email address.');
    if (!isAllowedEmail_(email, cfg)) throw httpError_(400, 'Only ' + cfg.allowedDomains.map(function (d) { return '@' + d; }).join(', ') + ' accounts can be added.');
    var name = String(body.Name || '').trim();
    var role = body.Role;
    var department = body.Department || null;
    if (!name) throw httpError_(400, 'Name is required.');
    if (ROLES.indexOf(role) === -1) throw httpError_(400, 'Choose a valid role.');
    if (department && DEPARTMENTS.indexOf(department) === -1) throw httpError_(400, 'Invalid department.');
    if (role === 'Department Head' && !department) throw httpError_(400, 'A Department Head needs a department.');
    var active = body.Active !== false;
    var isAdmin = Boolean(body.Is_Admin);
    if (email === user.Email && (!active || !isAdmin)) throw httpError_(400, 'You cannot remove your own admin access or deactivate yourself.');
    db.put('Users', { Email: email, Name: name, Role: role, Department: department || '', Title: String(body.Title || '').trim(), Is_Admin: isAdmin, Active: active });
    if (role === 'Designer' && active) linkDesignerStyles_(db, email, name);
    return { users: listUsers_(db, true) };
  }

  // ---------------- Color list
  if (method === 'GET' && path === '/api/colors') return listColors_(db);
  if (method === 'PUT' && path === '/api/colors') {
    if (!user.Is_Admin) throw httpError_(403, 'Only an admin can do this.');
    return saveColors_(db, body.colors);
  }

  // ---------------- Department routing
  if (method === 'GET' && path === '/api/department-roles') return getAllDepartmentRoles_(db);
  if (method === 'PUT' && (m = matchPath_(path, /^\/api\/department-roles\/([^/]+)$/))) {
    var dept = m[1];
    if (DEPARTMENTS.indexOf(dept) === -1) throw httpError_(400, 'Invalid department name.');
    if (!canManageRouting_(user)) throw httpError_(403, 'Only admins, Planners or the final approver can update department routing and SLA targets.');
    var head = String(body.Head_Approver_Email || '').trim().toLowerCase();
    if (head.indexOf('@') === -1) throw httpError_(400, 'Valid Head_Approver_Email is required.');
    var sla = Number(body.SLA_Target_Days);
    if (!(sla % 1 === 0) || sla < 1 || sla > 30) throw httpError_(400, 'SLA_Target_Days must be an integer between 1 and 30.');
    var members = Array.isArray(body.Team_Member_Emails)
      ? body.Team_Member_Emails.map(function (e) { return String(e).trim().toLowerCase(); }).filter(function (e) { return e.indexOf('@') !== -1; }).slice(0, 30)
      : [];
    db.put('DepartmentRoles', { Department_Name: dept, Head_Approver_Email: head, Team_Member_Emails: members, SLA_Target_Days: sla });
    return getAllDepartmentRoles_(db);
  }

  // ---------------- Styles
  if (method === 'GET' && path === '/api/styles') return loadStyles_(db, query).styles;
  if (method === 'GET' && path === '/api/analytics') return analytics_(db, query);
  if (method === 'POST' && path === '/api/styles') return createStyle_(db, outbox, user, body);
  if (method === 'POST' && (m = matchPath_(path, /^\/api\/styles\/([^/]+)\/techpack$/))) return submitTechpack_(db, outbox, user, m[1], body);
  if (method === 'POST' && (m = matchPath_(path, /^\/api\/styles\/([^/]+)\/departments\/([^/]+)\/decision$/))) return decide_(db, outbox, user, m[1], m[2], body);

  // ---------------- Files
  if (method === 'POST' && path === '/api/uploads') {
    if (user.Role !== 'Designer') throw httpError_(403, 'Only Designers can upload Techpack files.');
    return handleUpload_(user, body, 'techpack');
  }
  if (method === 'POST' && path === '/api/comment-uploads') return handleUpload_(user, body, 'comment');
  if (method === 'GET' && (m = matchPath_(path, /^\/api\/files\/([^/]+)$/))) return fileContent_(m[1]);

  // ---------------- Audit log
  if (method === 'GET' && path === '/api/audit-logs') {
    var logs = db.all('AuditLog');
    if (query.styleId) logs = logs.filter(function (a) { return a.Style_ID === query.styleId; });
    logs.sort(function (a, b) { return b.Timestamp.localeCompare(a.Timestamp) || b.Log_ID.localeCompare(a.Log_ID); });
    return logs.slice(0, query.styleId ? 200 : 250);
  }

  // ---------------- Comments
  if ((m = matchPath_(path, /^\/api\/styles\/([^/]+)\/comments$/))) {
    if (method === 'GET') return commentsFor_(db, m[1]);
    if (method === 'POST') return postComment_(db, outbox, user, m[1], body);
  }

  // ---------------- Notifications
  if (method === 'GET' && path === '/api/notifications') return notificationsFor_(db, user, query.scope);
  if (method === 'POST' && path === '/api/notifications/mark-all-read') {
    db.all('Notifications').forEach(function (n) {
      if (n.Recipient_Email === user.Email && !n.Is_Read) { n.Is_Read = true; db.put('Notifications', n); }
    });
    return { ok: true };
  }
  if (method === 'POST' && (m = matchPath_(path, /^\/api\/notifications\/([^/]+)\/read$/))) {
    var n = db.get('Notifications', m[1]);
    if (!n || n.Recipient_Email !== user.Email) throw httpError_(404, 'Notification not found.');
    n.Is_Read = true;
    db.put('Notifications', n);
    return { ok: true };
  }

  throw httpError_(404, 'Not found.');
}

// ============================================================================
// Setup & daily digest (run these from the Apps Script editor)
// ============================================================================

/** Run once after pasting the code: creates the tabs and one row per approval step. */
function setup() {
  var db = new Db_();
  Object.keys(TABLES).forEach(function (name) { sheetFor_(name); });
  var existing = db.all('DepartmentRoles').map(function (r) { return r.Department_Name; });
  DEPARTMENTS.forEach(function (d) {
    if (existing.indexOf(d) === -1) {
      db.put('DepartmentRoles', { Department_Name: d, Head_Approver_Email: '', Team_Member_Emails: [], SLA_Target_Days: 2 });
    }
  });
  var blank = spreadsheet_().getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && spreadsheet_().getSheets().length > 1) spreadsheet_().deleteSheet(blank);
  uploadFolder_();
  console.log('Setup done. Owner (admin): ' + ownerEmail_());
}

// ============================================================================
// Import from the PRE-PRODUCTION TECHPACK APPROVAL Excel (run from the editor)
// ============================================================================

/**
 * Copies the year's styles from the "APPROVAL" and "RE APPROVAL" tabs into the portal.
 *
 * 1. Open the Excel in Google Sheets, right-click each of the two tabs → Copy to → Existing spreadsheet → this portal sheet.
 * 2. Run importFromExcelTabs here. Only Style Nos that are not in the portal yet are added, so running it again is safe.
 * The year comes from the IMPORT_YEAR script property (default ALL = every year; or a year like 2026).
 */
function importFromExcelTabs() {
  var ss = spreadsheet_();
  var tz = ss.getSpreadsheetTimeZone ? ss.getSpreadsheetTimeZone() : Session.getScriptTimeZone();
  var yearProp = String(PropertiesService.getScriptProperties().getProperty('IMPORT_YEAR') || 'ALL').trim().toUpperCase();
  var year = yearProp === 'ALL' ? null : Number(yearProp);
  var tabs = [];
  ss.getSheets().forEach(function (sh) {
    var n = String(sh.getName()).toUpperCase().replace(/^COPY OF\s+/, '').replace(/\s+/g, ' ').trim();
    if (n === 'APPROVAL') tabs.push({ sheet: sh, order: 0, label: 'APPROVAL' });
    if (n === 'RE APPROVAL' || n === 'RE-APPROVAL' || n === 'REAPPROVAL') tabs.push({ sheet: sh, order: 1, label: 'RE APPROVAL' });
  });
  if (!tabs.length) throw new Error('No "APPROVAL" or "RE APPROVAL" tab found. Copy the tabs from the Excel into this spreadsheet first.');

  var rows = [];
  var skipped = { year: 0, badStyle: 0 };
  tabs.forEach(function (tab) {
    var r = readApprovalTab_(tab, tz, year, skipped);
    rows = rows.concat(r);
  });
  var result = importApprovalRows_(rows);
  var msg = 'Imported ' + result.styles + ' new styles (' + result.rows + ' sheet rows) from ' +
    tabs.map(function (t) { return t.sheet.getName(); }).join(' + ') + '. Already in the portal: ' + result.existing +
    '. Rows from other years: ' + skipped.year + '. Rows without a valid Style No: ' + skipped.badStyle +
    '. Linked to designer logins: ' + result.linked + '.';
  console.log(msg);
  return msg;
}

function readApprovalTab_(tab, tz, year, skipped) {
  var sh = tab.sheet;
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 4) return [];
  var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var headerRow = -1;
  for (var i = 0; i < Math.min(values.length, 10) && headerRow === -1; i++) {
    if (values[i].some(function (h) { return /^STYLE NO/.test(String(h).toUpperCase().trim()); })) headerRow = i;
  }
  if (headerRow === -1) throw new Error('Could not find the STYLE NO header row in ' + sh.getName() + '.');
  var head = values[headerRow].map(function (h) { return String(h).toUpperCase().replace(/\s+/g, ' ').trim(); });
  var find = function (test) {
    for (var c = 0; c < head.length; c++) if (test(head[c])) return c;
    return -1;
  };
  var col = {
    date: find(function (h) { return h === 'DATE' || h === 'F'; }),
    sno: find(function (h) { return h === 'S.NO' || h === 'S NO' || h === 'SNO'; }),
    bar: find(function (h) { return h === 'BAR'; }),
    style: find(function (h) { return /^STYLE NO/.test(h); }),
    sample: find(function (h) { return /^SAMPLE NO/.test(h); }),
    desc: find(function (h) { return h === 'STYLE DESCRIPTION'; }),
    designer: find(function (h) { return /^DESIGNER/.test(h); }),
    type: find(function (h) { return /INHOUSE|FOB/.test(h); }),
  };
  if (col.date === -1) col.date = 0;
  if (col.designer === -1 && col.desc !== -1 && head[col.desc + 1] === '') col.designer = col.desc + 1;
  var deptCol = {
    Design: find(function (h) { return h === 'DESIGN DEP' || h === 'DESIGN'; }),
    Quality: find(function (h) { return h === 'QUALITY'; }),
    Pattern: find(function (h) { return h === 'PATTERN'; }),
    Merch: find(function (h) { return h === 'MERCH'; }),
    Fabric: find(function (h) { return /^BOM ?- ?FABRIC/.test(h); }),
    Trims: find(function (h) { return /^BOM ?- ?(SEWING )?TRIMS/.test(h); }),
    Packing: find(function (h) { return /^BOM ?- ?PACKING/.test(h); }),
    Anirudh: find(function (h) { return /ANIRUDH/.test(h); }),
  };
  // FINAL APPROVAL is no longer a step, but a "Yes" there still means the style was finished.
  var finalCol = find(function (h) { return /^FINAL APPROVAL/.test(h); });
  var out = [];
  var prevDate = null;
  for (var r = headerRow + 1; r < values.length; r++) {
    var row = values[r];
    var styleId = String(row[col.style] === undefined ? '' : row[col.style]).toUpperCase().replace(/\s+/g, '').trim();
    var date = parseSheetDate_(row[col.date], tz) || prevDate;
    if (date) prevDate = date;
    if (!styleId) continue;
    if (!STYLE_ID_RE.test(styleId)) { skipped.badStyle++; continue; }
    if (!date) { skipped.badStyle++; continue; }
    if (year && Number(date.slice(0, 4)) !== year) { skipped.year++; continue; }
    var marks = {};
    DEPARTMENTS.forEach(function (d) {
      marks[d] = deptCol[d] === -1 ? null : String(row[deptCol[d]] === undefined ? '' : row[deptCol[d]]).trim().toUpperCase();
    });
    marks.Final = finalCol === -1 ? '' : String(row[finalCol] === undefined ? '' : row[finalCol]).trim().toUpperCase();
    out.push({
      tab: tab.label, order: tab.order, rowNo: r + 1, date: date,
      sno: col.sno === -1 ? r : Number(row[col.sno]) || r,
      bar: col.bar === -1 ? '' : String(row[col.bar]).toUpperCase().trim(),
      styleId: styleId,
      sample: col.sample === -1 ? '' : cellText_(row[col.sample]).toUpperCase(),
      desc: col.desc === -1 ? '' : cellText_(row[col.desc]).toUpperCase(),
      designer: col.designer === -1 ? '' : titleCase_(cellText_(row[col.designer])),
      type: col.type === -1 ? '' : productionType_(row[col.type]),
      marks: marks,
    });
  }
  return out;
}

function cellText_(v) {
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  return String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim();
}

function titleCase_(s) {
  return String(s).toLowerCase().replace(/(^|[\s.\/-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
}

function productionType_(v) {
  var t = String(v || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (t === 'INHOUSE') return 'INHOUSE';
  if (t === 'FOB') return 'FOB';
  return '';
}

/**
 * The Excel mixes text dates (dd-mm-yyyy) with real date cells whose day and month were swapped when they were typed
 * (4 March is stored as 3 April). Returns yyyy-mm-dd, or null when the cell is not a usable date.
 */
function parseSheetDate_(v, tz) {
  var y, mo, d;
  if (v instanceof Date || (v && typeof v.getTime === 'function' && !isNaN(v.getTime()))) {
    var parts = Utilities.formatDate(v, tz, 'yyyy-M-d').split('-').map(Number);
    y = parts[0]; mo = parts[1]; d = parts[2];
    if (d <= 12) { var t = mo; mo = d; d = t; }
  } else {
    var m = String(v || '').trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);
    if (!m) return null;
    d = Number(m[1]); mo = Number(m[2]); y = Number(m[3]);
  }
  if (!(y >= 2000 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
  return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}

function importApprovalRows_(rows) {
  var db = new Db_();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  lockHeld_ = true;
  try {
    var groups = {};
    rows.forEach(function (r) { (groups[r.styleId] = groups[r.styleId] || []).push(r); });
    var designers = db.all('Users').filter(function (u) { return u.Role === 'Designer' && u.Active !== false; });
    var styles = [];
    var audits = [];
    var existing = 0;
    var linked = 0;
    var count = 0;
    Object.keys(groups).sort().forEach(function (styleId) {
      if (db.get('Styles', styleId)) { existing++; return; }
      var list = groups[styleId].sort(function (a, b) {
        return a.date.localeCompare(b.date) || a.order - b.order || a.sno - b.sno || a.rowNo - b.rowNo;
      });
      var first = list[0];
      var last = list[list.length - 1];
      var pick = function (key) {
        for (var i = list.length - 1; i >= 0; i--) if (list[i][key]) return list[i][key];
        return '';
      };
      var barIdx = last.bar && /^[A-Z]/.test(last.bar) ? last.bar.charCodeAt(0) - 64 : list.length;
      var version = 'V' + Math.max(1, barIdx);
      var style = {
        Style_ID: styleId, Sample_No: pick('sample') || 'NILL', Style_Description: pick('desc'), Designer_Name: pick('designer'),
        Bar: last.bar || 'A', Production_Type: pick('type'), Lot_No: '', Season: '',
        Monthly_Plan: MONTHS[Number(first.date.slice(5, 7)) - 1] + ' ' + first.date.slice(0, 4),
        Created_Date: first.date + 'T00:00:00.000Z', Target_Deadline: '', Assigned_Designer: '', Colorways: '', Techpack_URL: '',
        Techpack_Version: version, Preview_Image: '', Last_Updated: last.date + 'T00:00:00.000Z', Created_By: 'Excel import',
      };
      var finalYes = last.marks.Final === 'YES';
      var firstNo = null;
      var firstPending = null;
      DEPARTMENTS.forEach(function (d) {
        var mark = last.marks[d];
        if (mark === null) {
          // RE APPROVAL has no BOM-Packing column: keep what the APPROVAL sheet said, else treat it as done.
          for (var i = list.length - 2; i >= 0 && mark === null; i--) mark = list[i].marks[d];
          if (mark === null || mark === '') mark = 'YES';
        }
        var status = finalYes || mark === 'YES' ? 'Approved' : mark === 'NO' ? 'Correction Needed' : 'Pending';
        style[statusCol_(d)] = status;
        style[remarksCol_(d)] = status === 'Correction Needed' ? 'Marked "No" in the ' + last.tab + ' sheet on ' + last.date + '.' : '';
        if (status === 'Correction Needed' && !firstNo) firstNo = d;
        if (status === 'Pending' && !firstPending) firstPending = d;
      });
      if (finalYes || (!firstNo && !firstPending)) { style.Overall_Status = 'Ready for Production'; style.Current_Bottleneck = 'Completed'; }
      else if (firstNo) { style.Overall_Status = 'Correction Needed'; style.Current_Bottleneck = 'Designer (Fix ' + firstNo + ')'; }
      else { style.Overall_Status = 'Pending Approval'; style.Current_Bottleneck = firstPending || FINAL_DEPARTMENT; }
      var who = designers.filter(function (u) { return sameDesigner_(style.Designer_Name, u.Name); })[0];
      if (who) { style.Assigned_Designer = who.Email; linked++; }
      styles.push(style);
      count += list.length;
      list.forEach(function (r) {
        var summary = DEPARTMENTS.map(function (d) {
          var mark = r.marks[d];
          return mark === null ? null : DEPARTMENT_LABELS[d] + ': ' + (mark === 'YES' ? 'Yes' : mark === 'NO' ? 'No' : '-');
        }).filter(Boolean).join(', ');
        audits.push({
          Log_ID: newId_(), Timestamp: r.date + 'T00:00:00.000Z', Style_ID: styleId, Lot_No: style.Sample_No, Department: 'Excel Import',
          Action_Taken: 'Imported from Excel', Remarks: r.tab + ' sheet row ' + r.rowNo + ' (S.No ' + r.sno + ', BAR ' + (r.bar || '-') + '). ' + summary,
          Techpack_Version: 'V' + Math.max(1, r.bar && /^[A-Z]/.test(r.bar) ? r.bar.charCodeAt(0) - 64 : 1), Updated_By: 'Excel import', Attachment_URL: '',
        });
      });
    });
    db.putMany('Styles', styles);
    db.putMany('AuditLog', audits);
    SpreadsheetApp.flush();
    return { styles: styles.length, rows: count, existing: existing, linked: linked };
  } finally {
    lock.releaseLock();
    lockHeld_ = false;
  }
}

/** Run once to send the SLA / overdue email every morning (Monday–Saturday, around 9 AM). */
function installDailyDigest() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'slaDigest') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('slaDigest').timeBased().everyDays(1).atHour(9).create();
  console.log('Daily digest scheduled for about 9 AM (' + Session.getScriptTimeZone() + ').');
}

function slaDigest() {
  if (new Date().getDay() === 0) return; // Sunday
  var db = new Db_();
  var roles = getAllDepartmentRoles_(db);
  var map = deptMap_(roles);
  var styles = db.all('Styles').map(function (s) { return enrichStyle_(s, map); });
  var byDept = {};
  var byDesigner = {};
  styles.forEach(function (s) {
    var d = s.Current_Bottleneck;
    if (s.Overall_Status === 'Pending Approval' && map[d] && s.Days_Since_Update > map[d].SLA_Target_Days) {
      (byDept[d] = byDept[d] || []).push(s.Style_ID + ' (' + s.Days_Since_Update + ' days waiting, SLA ' + map[d].SLA_Target_Days + ' days)');
    }
    if (s.Is_Overdue) {
      var k = String(s.Assigned_Designer || '').toLowerCase();
      if (!k) return;
      (byDesigner[k] = byDesigner[k] || []).push(s.Style_ID + ' (deadline ' + s.Target_Deadline + ', ' + s.Overall_Status + ', now with ' + s.Current_Bottleneck + ')');
    }
  });
  var mails = [];
  var list = function (items) {
    var shown = items.slice(0, 40).join('\n- ');
    return '- ' + shown + (items.length > 40 ? '\n…and ' + (items.length - 40) + ' more. Open the portal (Style Tracker) for the full list.' : '');
  };
  Object.keys(byDept).forEach(function (d) {
    var items = byDept[d];
    [map[d].Head_Approver_Email].concat(map[d].Team_Member_Emails).filter(Boolean).forEach(function (to) {
      mails.push({ to: to, subject: 'SLA breach: ' + items.length + ' style(s) waiting on ' + d, text: 'These styles have been waiting on ' + (DEPARTMENT_LABELS[d] || d) + ' longer than the SLA:\n' + list(items) });
    });
  });
  Object.keys(byDesigner).forEach(function (to) {
    var items = byDesigner[to];
    mails.push({ to: to, subject: 'Overdue: ' + items.length + ' style(s) past techpack deadline', text: 'These styles are past their techpack release deadline:\n' + list(items) });
  });
  sendMails_(mails);
  return mails.length;
}
