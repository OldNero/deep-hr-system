/**
 * Google Forms -> DeepHR response feed.
 *
 * Install this script in the comprehensive periodic response spreadsheet:
 *   Extensions -> Apps Script
 * Then deploy it as a web app and copy the /exec URL to DeepHR as
 * GOOGLE_FORM_FEED_URL. Set DEEP_HR_FEED_TOKEN in Apps Script Project Settings
 * -> Script properties, and use the same value as GOOGLE_FORM_INGEST_TOKEN in
 * DeepHR. Do not commit the real token to Git.
 */
const RESPONSE_SPREADSHEET_ID = '1P5smLf2EsqrClLuyccFi7TbA3WglwLzGdTyjUEnS6_M';
const RESPONSE_GID = 1420677334;
const MAX_RESPONSES = 500;

function jsonOutput_(payload, status) {
  const output = ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
  return output;
}

function requestToken_(event) {
  // Some Apps Script web-app deployments do not forward custom headers.
  // Accept a query token as a fallback; DeepHR retries with it after an
  // unauthorized header response. Keep the token secret and rotate it if logs
  // or browser history could expose the URL.
  const parameters = event && event.parameter ? event.parameter : {};
  if (parameters.token) return String(parameters.token || '');
  const headers = event && event.headers ? event.headers : {};
  const names = Object.keys(headers);
  for (let i = 0; i < names.length; i += 1) {
    if (names[i].toLowerCase() === 'x-ingest-token') return String(headers[names[i]] || '');
  }
  return '';
}

function feedToken_() {
  return PropertiesService.getScriptProperties().getProperty('DEEP_HR_FEED_TOKEN') || '';
}

function authorized_(event) {
  const supplied = requestToken_(event);
  const expected = feedToken_();
  return Boolean(supplied && expected && supplied === expected);
}

function responseSheet_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet || spreadsheet.getId() !== RESPONSE_SPREADSHEET_ID) {
    throw new Error('This script must be installed in the comprehensive periodic response spreadsheet.');
  }
  const sheets = spreadsheet.getSheets();
  for (let i = 0; i < sheets.length; i += 1) {
    if (String(sheets[i].getSheetId()) === String(RESPONSE_GID)) return sheets[i];
  }
  throw new Error('The comprehensive periodic response tab (gid 1420677334) was not found.');
}

function normalizedValue_(value, header) {
  if (!(value instanceof Date)) return value;
  const title = String(header || '').trim();
  if (/^timestamp$/i.test(title)) return value.toISOString();
  if (/تاريخ|date/i.test(title)) return Utilities.formatDate(value, 'Asia/Riyadh', 'yyyy-MM-dd');
  if (/وقت|time/i.test(title)) return Utilities.formatDate(value, 'Asia/Riyadh', 'HH:mm');
  return value.toISOString();
}

function emptyRow_(row) {
  for (let i = 0; i < row.length; i += 1) {
    if (row[i] !== '' && row[i] !== null && typeof row[i] !== 'undefined') return false;
  }
  return true;
}

function doGet(event) {
  if (!authorized_(event)) {
    return jsonOutput_({ error: 'Unauthorized / غير مصرح' });
  }
  try {
    const sheet = responseSheet_();
    const data = sheet.getDataRange().getValues();
    if (data.length < 2) return jsonOutput_({ responses: [] });
    const headers = data[0].map(header => String(header || '').trim());
    const firstRow = Math.max(1, data.length - MAX_RESPONSES);
    const responses = [];
    for (let rowIndex = firstRow; rowIndex < data.length; rowIndex += 1) {
      const row = data[rowIndex];
      if (emptyRow_(row)) continue;
      const values = row.map((value, index) => normalizedValue_(value, headers[index]));
      const timestampIndex = headers.findIndex(header => /^timestamp$/i.test(header.trim()));
      const emailIndex = headers.findIndex(header => /^(email address|البريد الإلكتروني)$/i.test(header.trim()));
      const timestamp = timestampIndex >= 0 && values[timestampIndex] instanceof Date
        ? values[timestampIndex].toISOString()
        : timestampIndex >= 0 ? String(values[timestampIndex] || '') : '';
      responses.push({
        submissionId: [SpreadsheetApp.getActiveSpreadsheet().getId(), sheet.getSheetId(), rowIndex + 1].join(':'),
        spreadsheetId: SpreadsheetApp.getActiveSpreadsheet().getId(),
        sheetId: sheet.getSheetId(),
        rowNumber: rowIndex + 1,
        timestamp,
        email: emailIndex >= 0 ? String(values[emailIndex] || '') : '',
        headers,
        values,
      });
    }
    return jsonOutput_({ responses });
  } catch (error) {
    return jsonOutput_({ error: String(error.message || error) });
  }
}
