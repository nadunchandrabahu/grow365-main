/**
 * Grow365 content pipeline (SPEC R11, task 2.3).
 *
 * Runs in the ministry's Google account, bound to the Form's response Sheet. Each row is sent to
 * the Supabase Edge Function `ingest-study`, signed with HMAC-SHA256 over `timestamp + "." + body`.
 * Results go back into the row: Sync status (OK / ERROR), Synced at, Error (plain words).
 *
 * Script Properties (Project Settings → Script Properties), never in code:
 *   INGEST_URL          https://<project>.supabase.co/functions/v1/ingest-study
 *   INGEST_HMAC_SECRET  the shared secret (same value as the function's INGEST_HMAC_SECRET)
 *
 * The pure helpers at the top are tested on the developer's PC
 * (src/__tests__/apps-script.test.ts), including the shared signing test vector.
 */

/* ---------- Settings ---------- */

var HEADERS = {
  date: 'Study date',
  title: 'Study name',
  link: 'Adobe Express link',
  cover: 'Cover image',
  scripture: 'Scripture reference',
  summary: 'Short summary',
  // 6.1g: "No" (or blank, or no such question) is a daily study; anything else makes a special.
  special: 'Special',
  status: 'Status',
  syncStatus: 'Sync status',
  syncedAt: 'Synced at',
  error: 'Error',
};
var ADDED_HEADERS = [HEADERS.status, HEADERS.syncStatus, HEADERS.syncedAt, HEADERS.error];
var MAX_COVER_BYTES = 5 * 1024 * 1024; // same as the server and the study-covers bucket
var COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
var SYNC_ALL_BUDGET_MS = 5 * 60 * 1000; // stop before Apps Script's 6-minute limit
var PAUSE_BETWEEN_ROWS_MS = 300;
var RESUME_KEY = 'GROW365_SYNC_ALL_NEXT_ROW';

/* ---------- Pure helpers (tested on the PC) ---------- */

/** Signed bytes from Utilities → lower-case hex. */
function bytesToHex(bytes) {
  return bytes
    .map(function (b) {
      var v = (b + 256) % 256;
      return (v < 16 ? '0' : '') + v.toString(16);
    })
    .join('');
}

/** Hex HMAC-SHA256 of timestamp + "." + body, UTF-8 (matches ingest-study's signature.ts). */
function signBody(secret, timestamp, body) {
  var bytes = Utilities.computeHmacSha256Signature(
    timestamp + '.' + body,
    secret,
    Utilities.Charset.UTF_8,
  );
  return bytesToHex(bytes);
}

/** A Form date cell (Date object or text) → 'YYYY-MM-DD', or '' if it isn't a date. */
function toIsoDate(value, timeZone) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, timeZone, 'yyyy-MM-dd');
  }
  var text = String(value == null ? '' : value).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}

/** First Google Drive file id in a Form upload cell ("https://drive.google.com/open?id=…"). */
function driveFileId(cell) {
  var text = String(cell == null ? '' : cell);
  var match = /[?&]id=([-\w]{20,})/.exec(text) || /\/d\/([-\w]{20,})/.exec(text);
  return match ? match[1] : '';
}

/** A header title for matching: lower case, single spaces, no trailing "*" or ":". */
function normaliseTitle(title) {
  return String(title == null ? '' : title)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[\s*:]+$/, '')
    .trim();
}

var FORM_QUESTION_KEYS = ['date', 'title', 'link', 'cover', 'scripture', 'summary', 'special'];
var OPTIONAL_KEYS = ['cover', 'scripture', 'summary', 'special'];

/**
 * Column positions (0-based) by header title, ignoring case, extra spaces and a trailing * or :.
 * Throws a message naming the missing title and the titles it found.
 */
function columnIndex(headerRow) {
  var titles = headerRow.map(normaliseTitle);
  var index = {};
  for (var key in HEADERS) {
    var position = titles.indexOf(normaliseTitle(HEADERS[key]));
    if (position === -1 && OPTIONAL_KEYS.indexOf(key) === -1) {
      var fix =
        FORM_QUESTION_KEYS.indexOf(key) >= 0
          ? 'Rename the Form question to exactly "' + HEADERS[key] + '".'
          : 'Run Grow365 → Set up.';
      var found = headerRow
        .map(function (h) {
          return String(h).trim();
        })
        .filter(function (h) {
          return h !== '';
        })
        .join(', ');
      throw new Error(
        'The Sheet has no "' + HEADERS[key] + '" column. ' + fix + ' Columns found: ' + found + '.',
      );
    }
    index[key] = position;
  }
  return index;
}

/** One Sheet row → the ingest-study upsert body (without the cover decision). */
function buildPayload(row, index, rowNumber, timeZone) {
  var cell = function (key) {
    return index[key] >= 0 ? row[index[key]] : '';
  };
  var text = function (key) {
    return String(cell(key) == null ? '' : cell(key)).trim();
  };
  var status = text('status').toLowerCase();
  return {
    action: 'upsert',
    study_date: toIsoDate(cell('date'), timeZone),
    title: text('title'),
    express_url: text('link'),
    scripture_ref: text('scripture'),
    summary: text('summary'),
    special: text('special'),
    is_published: status !== 'unpublished',
    source_row: rowNumber,
    cover: 'none',
  };
}

/** The words written to the Error column for a response (error or warnings), '' when clean. */
function describeResult(response) {
  if (response.error) return response.error.message || 'The study could not be saved.';
  var warnings = response.warnings || [];
  return warnings
    .map(function (w) {
      return w.message;
    })
    .join(' ');
}

/* ---------- Network ---------- */

function settings() {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('INGEST_URL');
  var secret = props.getProperty('INGEST_HMAC_SECRET');
  if (!url || !secret) {
    throw new Error('Script Properties INGEST_URL and INGEST_HMAC_SECRET must be set.');
  }
  return { url: url, secret: secret };
}

/** POSTs a signed JSON body; returns the parsed JSON (errors come back as { error }). */
function callIngest(body) {
  var s = settings();
  var json = JSON.stringify(body);
  var timestamp = String(Math.floor(Date.now() / 1000));
  var response = UrlFetchApp.fetch(s.url, {
    method: 'post',
    contentType: 'application/json',
    payload: json,
    headers: {
      'X-Grow365-Timestamp': timestamp,
      'X-Grow365-Signature': signBody(s.secret, timestamp, json),
    },
    muteHttpExceptions: true,
  });
  try {
    return JSON.parse(response.getContentText());
  } catch (e) {
    return {
      error: {
        message: 'Unexpected answer from Grow365 (HTTP ' + response.getResponseCode() + ').',
      },
    };
  }
}

/* ---------- Syncing ---------- */

function sheetAndIndex() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  var header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  return { sheet: sheet, index: columnIndex(header) };
}

function writeResult(sheet, index, rowNumber, ok, message) {
  sheet.getRange(rowNumber, index.syncStatus + 1).setValue(ok ? 'OK' : 'ERROR');
  sheet.getRange(rowNumber, index.syncedAt + 1).setValue(new Date());
  sheet.getRange(rowNumber, index.error + 1).setValue(message);
}

/** Sends one row; uploads its cover file when there is one. Returns true on success. */
function syncRow(sheet, index, rowNumber) {
  var row = sheet.getRange(rowNumber, 1, 1, sheet.getLastColumn()).getValues()[0];
  var timeZone = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  var body = buildPayload(row, index, rowNumber, timeZone);
  try {
    var blob = null;
    var fileId = index.cover >= 0 ? driveFileId(row[index.cover]) : '';
    if (fileId) {
      blob = DriveApp.getFileById(fileId).getBlob();
      var type = blob.getContentType();
      if (COVER_TYPES.indexOf(type) === -1) {
        writeResult(
          sheet,
          index,
          rowNumber,
          false,
          'The cover image must be a JPEG, PNG or WebP file.',
        );
        return false;
      }
      if (blob.getBytes().length > MAX_COVER_BYTES) {
        writeResult(
          sheet,
          index,
          rowNumber,
          false,
          'The cover image is over 5 MB. Upload a smaller file.',
        );
        return false;
      }
      body.cover = 'upload';
      body.cover_type = type;
    }

    var result = callIngest(body);
    if (result.error) {
      writeResult(sheet, index, rowNumber, false, describeResult(result));
      return false;
    }

    if (result.status === 'awaiting_cover' && blob) {
      var put = UrlFetchApp.fetch(result.upload.signed_url, {
        method: 'put',
        contentType: body.cover_type,
        payload: blob.getBytes(),
        muteHttpExceptions: true,
      });
      if (put.getResponseCode() >= 300) {
        writeResult(
          sheet,
          index,
          rowNumber,
          false,
          "The cover image couldn't be uploaded. Sync the row again.",
        );
        return false;
      }
      result = callIngest({
        action: 'finalise_cover',
        study_date: body.study_date,
        special: body.special,
        cover_type: body.cover_type,
      });
      if (result.error) {
        writeResult(sheet, index, rowNumber, false, describeResult(result));
        return false;
      }
    }

    writeResult(sheet, index, rowNumber, true, describeResult(result));
    return true;
  } catch (e) {
    writeResult(sheet, index, rowNumber, false, 'Sync failed: ' + (e && e.message ? e.message : e));
    return false;
  }
}

/* ---------- Triggers and menu ---------- */

/** Installable "On form submit" trigger (created by Grow365 → Set up). */
function onFormSubmit(e) {
  var target = sheetAndIndex();
  var rowNumber = e && e.range ? e.range.getRow() : target.sheet.getLastRow();
  if (
    target.index.status >= 0 &&
    !target.sheet.getRange(rowNumber, target.index.status + 1).getValue()
  ) {
    target.sheet.getRange(rowNumber, target.index.status + 1).setValue('Published');
  }
  syncRow(target.sheet, target.index, rowNumber);
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Grow365')
    .addItem('Sync selected rows', 'syncSelectedRows')
    .addItem('Sync all rows', 'syncAllRows')
    .addItem('Check links', 'checkLinks')
    .addSeparator()
    .addItem('Set up (columns and form trigger)', 'setUp')
    .addToUi();
}

/** Adds the Status / Sync status / Synced at / Error columns and the form-submit trigger. */
function setUp() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  var header = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  ADDED_HEADERS.forEach(function (name) {
    if (header.map(normaliseTitle).indexOf(normaliseTitle(name)) === -1) {
      sheet.getRange(1, sheet.getLastColumn() + 1).setValue(name);
      header.push(name);
    }
  });
  var statusColumn = header.map(normaliseTitle).indexOf(normaliseTitle(HEADERS.status)) + 1;
  var rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['Published', 'Unpublished'], true)
    .build();
  sheet.getRange(2, statusColumn, Math.max(sheet.getMaxRows() - 1, 1), 1).setDataValidation(rule);

  var exists = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'onFormSubmit';
  });
  if (!exists) {
    ScriptApp.newTrigger('onFormSubmit')
      .forSpreadsheet(SpreadsheetApp.getActiveSpreadsheet())
      .onFormSubmit()
      .create();
  }
  SpreadsheetApp.getUi().alert('Grow365 is set up. New form answers will sync automatically.');
}

function syncSelectedRows() {
  var target = sheetAndIndex();
  var range = target.sheet.getActiveRange();
  var ok = 0;
  var failed = 0;
  for (var r = range.getRow(); r < range.getRow() + range.getNumRows(); r++) {
    if (r < 2) continue;
    if (syncRow(target.sheet, target.index, r)) ok++;
    else failed++;
  }
  SpreadsheetApp.getActiveSpreadsheet().toast(
    ok + ' synced, ' + failed + ' with errors.',
    'Grow365',
  );
}

/** Syncs every row, stopping safely before the time limit; run again to continue. */
function syncAllRows() {
  var target = sheetAndIndex();
  var props = PropertiesService.getDocumentProperties();
  var start = Number(props.getProperty(RESUME_KEY)) || 2;
  var began = Date.now();
  var last = target.sheet.getLastRow();
  for (var r = start; r <= last; r++) {
    if (Date.now() - began > SYNC_ALL_BUDGET_MS) {
      props.setProperty(RESUME_KEY, String(r));
      SpreadsheetApp.getUi().alert(
        'Stopped at row ' +
          r +
          ' to stay within time limits. Run "Sync all rows" again to continue.',
      );
      return;
    }
    syncRow(target.sheet, target.index, r);
    Utilities.sleep(PAUSE_BETWEEN_ROWS_MS);
  }
  props.deleteProperty(RESUME_KEY);
  SpreadsheetApp.getActiveSpreadsheet().toast(
    'All rows synced. Check the Sync status column.',
    'Grow365',
  );
}

/** Opens each Adobe link and lists the ones that don't load. */
function checkLinks() {
  var target = sheetAndIndex();
  var values = target.sheet.getDataRange().getValues();
  var dead = [];
  for (var r = 1; r < values.length; r++) {
    var link = String(values[r][target.index.link] || '').trim();
    if (!link) continue;
    var code;
    try {
      code = UrlFetchApp.fetch(link, {
        method: 'get',
        followRedirects: true,
        muteHttpExceptions: true,
      }).getResponseCode();
    } catch (e) {
      code = 'no answer';
    }
    if (code !== 200) dead.push('Row ' + (r + 1) + ': ' + code + ' ' + link);
  }
  SpreadsheetApp.getUi().alert(
    dead.length ? 'Links that did not load:\n\n' + dead.join('\n') : 'All links load.',
  );
}
