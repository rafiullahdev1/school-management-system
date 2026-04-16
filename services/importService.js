/**
 * services/importService.js
 *
 * Bulk import service — currently supports Student CSV import.
 *
 * importStudents({ schoolId, rows, createdBy })
 * ─────────────────────────────────────────────
 *  Accepts the parsed output of lib/csv.parseCSV().
 *
 *  Column resolution
 *  ─────────────────
 *   Header names are normalised (lowercased, spaces/underscores stripped) so
 *   "Full Name", "full_name", and "fullname" all map to the same field.
 *
 *  Required columns (after normalisation)
 *  ─────────────────────────────────────
 *   admissionno | fullname | dob | gender | academicyear | class | section
 *
 *  Optional columns
 *  ─────────────────
 *   address | city | status | guardianname | guardianphone | guardianrelation
 *   guardian1name | guardian1phone | guardian1relation
 *   guardian2name | guardian2phone | guardian2relation
 *
 *  FK resolution
 *  ─────────────
 *   AcademicYear, Class, and Section are looked up by NAME (not ObjectId)
 *   to keep the CSV human-readable.  All lookups are batched (3 queries total,
 *   not one per row) using the unique name values present in the file.
 *
 *   Section lookup key: "<classId>:<sectionName>" — handles the common case
 *   where the same section letter (A, B) appears in multiple classes.
 *
 *  Returns
 *  ───────
 *   { total, created, skipped, errors: [{ row, message }] }
 *
 *   - skipped: duplicate admissionNo in the same school (MongoDB 11000)
 *   - errors:  per-row validation failures or unresolved FK references
 *   Both skipped and error rows are counted in `total`.
 */

import Student from '@/models/Student';
import AcademicYear from '@/models/AcademicYear';
import Class from '@/models/Class';
import Section from '@/models/Section';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Normalised names of required columns */
const REQUIRED_COLS = [
  'admissionno',
  'fullname',
  'dob',
  'gender',
  'academicyear',
  'class',
  'section',
];

const MAX_ROWS = 2000; // safety cap — prevent runaway imports

// ─── Internal helpers ─────────────────────────────────────────────────────────

/**
 * Normalise a column key: lowercase + strip spaces/underscores/hyphens.
 * 'Full Name' → 'fullname',  'academic_year' → 'academicyear'
 */
function normKey(s) {
  return s.toLowerCase().replace(/[\s_\-]+/g, '');
}

function normalizeGender(val) {
  switch ((val ?? '').trim().toLowerCase()) {
    case 'm':
    case 'male':
      return 'MALE';
    case 'f':
    case 'female':
      return 'FEMALE';
    case 'o':
    case 'other':
      return 'OTHER';
    default:
      return null;
  }
}

function normalizeStatus(val) {
  const v = (val ?? '').trim().toUpperCase();
  return ['ACTIVE', 'TRANSFERRED', 'ALUMNI', 'DROPPED'].includes(v) ? v : 'ACTIVE';
}

/**
 * Parse a date string.
 * Accepted formats: YYYY-MM-DD (ISO) and DD/MM/YYYY.
 * Returns a Date, or null if unparseable.
 */
function parseDate(val) {
  const s = (val ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(s);
    return isNaN(d) ? null : d;
  }
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const d = new Date(`${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`);
    return isNaN(d) ? null : d;
  }
  return null;
}

/** Build a guardian contact object from row fields, or return null if empty. */
function buildGuardian(name, phone, relation) {
  if (!name?.trim() && !phone?.trim()) return null;
  return {
    name: (name ?? '').trim() || 'Guardian',
    phone: (phone ?? '').trim() || '',
    relation: (relation ?? '').trim() || 'Guardian',
  };
}

// ─── Main export ──────────────────────────────────────────────────────────────

/**
 * @param {{ schoolId: string, rows: Array<Record<string,string>>, createdBy: string }} opts
 * @returns {Promise<{ total: number, created: number, skipped: number, errors: Array<{row:number, message:string}> }>}
 */
export async function importStudents({ schoolId, rows, createdBy }) {
  if (!rows || rows.length === 0) {
    return { total: 0, created: 0, skipped: 0, errors: [] };
  }

  if (rows.length > MAX_ROWS) {
    const err = new Error(
      `Import limited to ${MAX_ROWS} rows per request (file has ${rows.length} data rows)`
    );
    err.status = 400;
    throw err;
  }

  // ── 1. Validate required columns ──────────────────────────────────────────
  // Normalise the keys from the first row to check presence
  const presentKeys = new Set(Object.keys(rows[0]).map(normKey));
  const missing = REQUIRED_COLS.filter((c) => !presentKeys.has(c));
  if (missing.length > 0) {
    const err = new Error(
      `Missing required columns: ${missing.join(', ')}. ` +
        `Required (case-insensitive): admissionNo, fullName, dob, gender, academicYear, class, section`
    );
    err.status = 400;
    throw err;
  }

  // ── 2. Batch-resolve FK references by name ────────────────────────────────
  // Normalise every row's keys once so lookups below are uniform
  const normRows = rows.map((row) => {
    const r = {};
    for (const [k, v] of Object.entries(row)) r[normKey(k)] = v;
    return r;
  });

  const ayNames = [...new Set(normRows.map((r) => r.academicyear ?? '').filter(Boolean))];
  const clsNames = [...new Set(normRows.map((r) => r.class ?? '').filter(Boolean))];
  const secNames = [...new Set(normRows.map((r) => r.section ?? '').filter(Boolean))];

  const [academicYears, classes, sections] = await Promise.all([
    AcademicYear.find({ schoolId, name: { $in: ayNames } })
      .select('_id name')
      .lean(),
    Class.find({ schoolId, name: { $in: clsNames } })
      .select('_id name')
      .lean(),
    // Sections are scoped to school; key = classId:name to handle duplicates
    Section.find({ schoolId, name: { $in: secNames } })
      .select('_id name classId')
      .lean(),
  ]);

  // Case-insensitive name → ObjectId maps
  const ayMap = new Map(academicYears.map((d) => [d.name.toLowerCase(), d._id]));
  const clsMap = new Map(classes.map((d) => [d.name.toLowerCase(), d._id]));
  // Section key: "<classId>:<sectionName lower>" — unique within a class
  const secMap = new Map(
    sections.map((d) => [`${d.classId.toString()}:${d.name.toLowerCase()}`, d._id])
  );

  // ── 3. Process each row ───────────────────────────────────────────────────
  const stats = { total: normRows.length, created: 0, skipped: 0, errors: [] };

  for (let idx = 0; idx < normRows.length; idx++) {
    const rowNum = idx + 2; // 1-based + 1 for the header row
    const r = normRows[idx];

    try {
      // Required field presence
      if (!r.admissionno?.trim()) throw new Error('admissionNo is required');
      if (!r.fullname?.trim()) throw new Error('fullName is required');
      if (!r.dob?.trim()) throw new Error('dob is required (YYYY-MM-DD or DD/MM/YYYY)');
      if (!r.gender?.trim()) throw new Error('gender is required (MALE, FEMALE, OTHER)');
      if (!r.academicyear?.trim())
        throw new Error('academicYear is required (must match a year name in this school)');
      if (!r.class?.trim())
        throw new Error('class is required (must match a class name in this school)');
      if (!r.section?.trim())
        throw new Error('section is required (must match a section name in this class)');

      // Gender
      const gender = normalizeGender(r.gender);
      if (!gender)
        throw new Error(`Invalid gender "${r.gender}". Accepted: MALE, FEMALE, OTHER (or M, F, O)`);

      // Date of birth
      const dob = parseDate(r.dob);
      if (!dob) throw new Error(`Invalid dob "${r.dob}". Use YYYY-MM-DD or DD/MM/YYYY`);
      if (dob >= new Date()) throw new Error('dob must be a date in the past');

      // FK resolution
      const academicYearId = ayMap.get(r.academicyear.toLowerCase());
      if (!academicYearId)
        throw new Error(`Academic year "${r.academicyear}" not found in this school`);

      const classId = clsMap.get(r.class.toLowerCase());
      if (!classId) throw new Error(`Class "${r.class}" not found in this school`);

      const sectionId = secMap.get(`${classId.toString()}:${r.section.toLowerCase()}`);
      if (!sectionId) throw new Error(`Section "${r.section}" not found in class "${r.class}"`);

      // Guardian contacts (supports both single and numbered variants)
      const guardianContacts = [
        buildGuardian(r.guardianname, r.guardianphone, r.guardianrelation),
        buildGuardian(r.guardian1name, r.guardian1phone, r.guardian1relation),
        buildGuardian(r.guardian2name, r.guardian2phone, r.guardian2relation),
      ].filter(Boolean);

      await Student.create({
        schoolId,
        createdBy,
        admissionNo: r.admissionno.trim(),
        fullName: r.fullname.trim(),
        dob,
        gender,
        address: r.address?.trim() || undefined,
        city: r.city?.trim() || undefined,
        status: normalizeStatus(r.status),
        academicYearId,
        classId,
        sectionId,
        guardianContacts: guardianContacts.length ? guardianContacts : undefined,
      });

      stats.created++;
    } catch (err) {
      if (err.code === 11000) {
        // Duplicate admissionNo — skip silently but record it
        stats.skipped++;
        stats.errors.push({
          row: rowNum,
          message: `Skipped: student with admission number "${r.admissionno ?? ''}" already exists`,
        });
      } else {
        stats.errors.push({ row: rowNum, message: err.message });
      }
    }
  }

  return stats;
}
