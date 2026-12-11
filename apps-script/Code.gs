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

var DEPARTMENTS = ['Design', 'Fabric', 'CAD', 'Pattern', 'Accessories', 'Production', 'Quality', 'Management'];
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
      ['Style_ID', 's'], ['Lot_No', 's'], ['Season', 's'], ['Monthly_Plan', 's'], ['Created_Date', 's'], ['Target_Deadline', 's'],
      ['Assigned_Designer', 's'], ['Colorways', 's'], ['Techpack_URL', 's'], ['Techpack_Version', 's'], ['Overall_Status', 's'],
      ['Current_Bottleneck', 's'], ['Preview_Image', 's'],
      ['Design_Status', 's'], ['Design_Remarks', 's'], ['Fabric_Status', 's'], ['Fabric_Remarks', 's'],
      ['CAD_Status', 's'], ['CAD_Remarks', 's'], ['Pattern_Status', 's'], ['Pattern_Remarks', 's'],
      ['Accessories_Status', 's'], ['Accessories_Remarks', 's'], ['Production_Status', 's'], ['Production_Remarks', 's'],
      ['Quality_Status', 's'], ['Quality_Remarks', 's'], ['Management_Status', 's'], ['Management_Remarks', 's'],
      ['Last_Updated', 's'], ['Created_By', 's'],
    ],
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
    .setTitle('Approval Process')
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
    }
    var data = route_(method, String(req.path || ''), req.query || {}, req.body || {}, new Db_(), outbox);
    if (lock) {
      SpreadsheetApp.flush();
      lock.releaseLock();
      lock = null;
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

function sheetFor_(name) {
  var ss = spreadsheet_();
  var t = TABLES[name];
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), t.cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, t.cols.length)
      .setValues([t.cols.map(function (c) { return c[0]; })])
      .setFontWeight('bold')
      .setBackground('#f1f5f9');
    sh.setFrozenRows(1);
  }
  return sh;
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
    if (rowNum > c.sheet.getMaxRows()) c.sheet.insertRowsAfter(c.sheet.getMaxRows(), 200);
    c.index[key] = { row: rowNum, pos: c.rows.length };
    c.rows.push(clean);
  }
  // Plain-text format first, so Sheets never turns dates or IDs into something else.
  c.sheet.getRange(rowNum, 1, 1, t.cols.length).setNumberFormat('@').setValues([rowValues]);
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
  return u.Is_Admin || u.Role === 'Planner' || (u.Role === 'Department Head' && u.Department === 'Management');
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
  if (plan && plan !== 'ALL') styles = styles.filter(function (s) { return s.Monthly_Plan === plan; });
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
      if (s.Current_Bottleneck === dept) bottleneck++;
      var active = s.Current_Bottleneck === dept || s.Current_Bottleneck === 'Designer (Fix ' + dept + ')';
      if (active && s.SLA_Breached) { breach++; overdue.push(s.Style_ID); }
    });
    return {
      department: dept,
      label: dept === 'Accessories' ? 'Accessories (Trims)' : dept === 'Quality' ? 'Quality (QA)' : dept,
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

function createStyle_(db, outbox, user, b) {
  if (user.Role !== 'Planner') throw httpError_(403, 'Only a Planner / Merchandiser can create new style intakes.');
  var styleId = String(b.Style_ID || '').trim().toUpperCase();
  var lotNo = String(b.Lot_No || '').trim();
  var season = String(b.Season || '').trim().toUpperCase();
  var plan = String(b.Monthly_Plan || '').trim();
  var deadline = String(b.Target_Deadline || '').trim();
  var designerEmail = String(b.Assigned_Designer || '').trim().toLowerCase();
  var colorways = String(b.Colorways || '').trim();
  if (!/^[A-Z0-9_-]{2,24}$/.test(styleId)) throw httpError_(400, 'Style No must be 2–24 alphanumeric/hyphen characters (e.g., OR-10).');
  if (!lotNo || !season || !plan || !deadline || !designerEmail) {
    throw httpError_(400, 'Style No, Lot No, Season, Monthly Plan, Target Deadline, and Assigned Designer are required.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) throw httpError_(400, 'Target Deadline must be a date (YYYY-MM-DD).');
  var designer = db.get('Users', designerEmail);
  if (!designer || designer.Role !== 'Designer' || designer.Active === false) {
    throw httpError_(400, 'Assigned Designer must be an active Designer in the Users list.');
  }
  if (db.get('Styles', styleId)) throw httpError_(409, 'Style ' + styleId + ' already exists in Master Style Tracker.');
  var preview = PREVIEW_IMAGES.indexOf(b.Preview_Image) !== -1 ? b.Preview_Image : PREVIEW_IMAGES[0];
  var now = nowIso_();
  var style = {
    Style_ID: styleId, Lot_No: lotNo, Season: season, Monthly_Plan: plan, Created_Date: now, Target_Deadline: deadline,
    Assigned_Designer: designerEmail, Colorways: colorways, Techpack_URL: '', Techpack_Version: 'V0',
    Overall_Status: 'Not Started', Current_Bottleneck: 'Design', Preview_Image: preview, Last_Updated: now, Created_By: user.Email,
  };
  DEPARTMENTS.forEach(function (d) { style[statusCol_(d)] = 'Pending'; style[remarksCol_(d)] = ''; });
  db.put('Styles', style);
  audit_(db, {
    styleId: styleId, lotNo: lotNo, department: 'Planning', action: 'Style Intake Created', version: 'V0', by: user.Email,
    remarks: 'Planned for ' + plan + ' (' + season + '). Target deadline ' + deadline + '. Assigned to ' + designer.Name + '.',
  });
  notify_(db, outbox, {
    to: designerEmail, dept: 'Design', styleId: styleId, type: 'ASSIGNMENT',
    title: 'New Style Assigned: ' + styleId + ' (' + season + ')',
    message: user.Name + ' assigned ' + styleId + ' (' + lotNo + ') with deadline ' + deadline +
      '. Open the style workspace to finalize colorways and submit the V1 techpack.',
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
      audit_(db, { styleId: styleId, lotNo: style.Lot_No, department: 'System', action: 'Ready for Production', remarks: 'All 8 departments approved ' + style.Techpack_Version + '.', version: style.Techpack_Version, by: user.Email });
      var prod = roles.filter(function (d) { return d.Department_Name === 'Production'; })[0];
      var seen = {};
      [style.Assigned_Designer, style.Created_By, prod.Head_Approver_Email].concat(prod.Team_Member_Emails).forEach(function (to) {
        to = String(to || '').toLowerCase();
        if (!to || seen[to]) return;
        seen[to] = true;
        notify_(db, outbox, {
          to: to, dept: 'Production', styleId: styleId, type: 'READY_FOR_PRODUCTION',
          title: styleId + ' Ready for Production',
          message: 'All 8 departments including Management have signed off on ' + styleId + ' (' + style.Lot_No + ', ' + style.Techpack_Version + ').',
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
  var aliases = { qa: 'Quality', trims: 'Accessories' };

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
  if (method === 'PUT' && (m = path.match(/^\/api\/users\/([^/]+)$/))) {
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
    return { users: listUsers_(db, true) };
  }

  // ---------------- Department routing
  if (method === 'GET' && path === '/api/department-roles') return getAllDepartmentRoles_(db);
  if (method === 'PUT' && (m = path.match(/^\/api\/department-roles\/([^/]+)$/))) {
    var dept = m[1];
    if (DEPARTMENTS.indexOf(dept) === -1) throw httpError_(400, 'Invalid department name.');
    if (!canManageRouting_(user)) throw httpError_(403, 'Only admins, Planners or the Management Head can update department routing and SLA targets.');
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
  if (method === 'POST' && (m = path.match(/^\/api\/styles\/([^/]+)\/techpack$/))) return submitTechpack_(db, outbox, user, m[1], body);
  if (method === 'POST' && (m = path.match(/^\/api\/styles\/([^/]+)\/departments\/([^/]+)\/decision$/))) return decide_(db, outbox, user, m[1], m[2], body);

  // ---------------- Files
  if (method === 'POST' && path === '/api/uploads') {
    if (user.Role !== 'Designer') throw httpError_(403, 'Only Designers can upload Techpack files.');
    return handleUpload_(user, body, 'techpack');
  }
  if (method === 'POST' && path === '/api/comment-uploads') return handleUpload_(user, body, 'comment');
  if (method === 'GET' && (m = path.match(/^\/api\/files\/([^/]+)$/))) return fileContent_(m[1]);

  // ---------------- Audit log
  if (method === 'GET' && path === '/api/audit-logs') {
    var logs = db.all('AuditLog');
    if (query.styleId) logs = logs.filter(function (a) { return a.Style_ID === query.styleId; });
    logs.sort(function (a, b) { return b.Timestamp.localeCompare(a.Timestamp) || b.Log_ID.localeCompare(a.Log_ID); });
    return logs.slice(0, query.styleId ? 200 : 250);
  }

  // ---------------- Comments
  if ((m = path.match(/^\/api\/styles\/([^/]+)\/comments$/))) {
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
  if (method === 'POST' && (m = path.match(/^\/api\/notifications\/([^/]+)\/read$/))) {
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

/** Run once after pasting the code: creates the tabs and the 8 department rows. */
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
      var k = s.Assigned_Designer.toLowerCase();
      (byDesigner[k] = byDesigner[k] || []).push(s.Style_ID + ' (deadline ' + s.Target_Deadline + ', ' + s.Overall_Status + ', now with ' + s.Current_Bottleneck + ')');
    }
  });
  var mails = [];
  Object.keys(byDept).forEach(function (d) {
    var items = byDept[d];
    [map[d].Head_Approver_Email].concat(map[d].Team_Member_Emails).filter(Boolean).forEach(function (to) {
      mails.push({ to: to, subject: 'SLA breach: ' + items.length + ' style(s) waiting on ' + d, text: 'These styles have been waiting on ' + d + ' longer than the SLA:\n- ' + items.join('\n- ') });
    });
  });
  Object.keys(byDesigner).forEach(function (to) {
    var items = byDesigner[to];
    mails.push({ to: to, subject: 'Overdue: ' + items.length + ' style(s) past techpack deadline', text: 'These styles are past their techpack release deadline:\n- ' + items.join('\n- ') });
  });
  sendMails_(mails);
  return mails.length;
}
