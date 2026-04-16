/**
 * lib/csv.js
 *
 * Minimal RFC 4180 CSV parser and builder. No external dependencies.
 *
 * Parser
 * ──────
 *  parseCSV(input)  → Array of plain objects, one per data row.
 *  The first row is treated as the header.  Header keys are lowercased and
 *  trimmed; values are trimmed but case-preserved.
 *  Handles: quoted fields, embedded commas, doubled quotes ("), CRLF and LF.
 *
 * Builder
 * ───────
 *  buildCSV(rows, columns)  → CSV string (LF line endings).
 *  Values containing commas, double-quotes, or newlines are auto-quoted.
 */

// ─── Internal helpers ─────────────────────────────────────────────────────────

/**
 * Wrap a cell value in double-quotes and escape internal quotes.
 * Only quotes when the value actually needs it.
 */
function escapeCell(value) {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

// ─── Parser ───────────────────────────────────────────────────────────────────

/**
 * Parse a CSV string or Buffer into an array of plain objects.
 *
 * @param {string | Buffer} input
 * @returns {Array<Record<string, string>>}
 */
export function parseCSV(input) {
  const text = Buffer.isBuffer(input) ? input.toString('utf8') : String(input);

  const allRows = []; // raw string[][] before header processing
  let i = 0;
  const n = text.length;

  while (i < n) {
    const row = [];

    // Parse every field in this record
    while (i < n && text[i] !== '\r' && text[i] !== '\n') {
      if (text[i] === '"') {
        // ── Quoted field ────────────────────────────────────────────────────
        i++; // skip opening "
        let val = '';
        while (i < n) {
          if (text[i] === '"') {
            if (i + 1 < n && text[i + 1] === '"') {
              val += '"'; // escaped double-quote
              i += 2;
            } else {
              i++; // skip closing "
              break;
            }
          } else {
            val += text[i++];
          }
        }
        row.push(val);
      } else {
        // ── Unquoted field ──────────────────────────────────────────────────
        const start = i;
        while (i < n && text[i] !== ',' && text[i] !== '\r' && text[i] !== '\n') i++;
        row.push(text.slice(start, i).trim());
      }

      // After a field, consume the comma separator (or stop at line boundary)
      if (i < n && text[i] === ',') i++;
    }

    // Consume CRLF or LF record terminator
    if (i < n && text[i] === '\r') i++;
    if (i < n && text[i] === '\n') i++;

    // Skip blank rows (e.g. trailing newline at EOF)
    if (row.length === 1 && row[0] === '') continue;
    allRows.push(row);
  }

  if (allRows.length === 0) return [];

  // First row is the header
  const headers = allRows[0].map((h) => h.toLowerCase().trim());

  return allRows.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = row[idx] ?? '';
    });
    return obj;
  });
}

// ─── Builder ──────────────────────────────────────────────────────────────────

/**
 * Build a CSV string from an array of objects.
 *
 * @param {Array<Record<string, unknown>>} rows
 * @param {string[]}                       columns  — ordered column names (also the header row)
 * @returns {string}
 */
export function buildCSV(rows, columns) {
  const lines = [columns.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(columns.map((col) => escapeCell(row[col])).join(','));
  }
  return lines.join('\n');
}
