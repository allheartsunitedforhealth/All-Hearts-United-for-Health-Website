import type { GoogleFormResponseRecord, LocationScopeOption } from '../types';
import {
  buildScopedLocation,
  normalizeCountryName,
  normalizeStateName,
  parseLocationString,
} from './cardioDomain.ts';

export const DEFAULT_GOOGLE_FORM_ID = '1MiD6P907zsWqTgziLyhUwRuoIVCsn4QcHfoAz-RwwyI';
export const DEFAULT_GOOGLE_FORM_VIEW_URL = `https://docs.google.com/forms/d/${DEFAULT_GOOGLE_FORM_ID}/viewform`;
export const DEFAULT_GOOGLE_FORM_EMBED_URL = `https://docs.google.com/forms/d/${DEFAULT_GOOGLE_FORM_ID}/viewform?embedded=true`;

const VALID_FORM_ID_RE = /^[a-zA-Z0-9_-]{10,128}$/;

export function extractGoogleFormId(rawUrlOrId?: string | null): string {
  const trimmed = String(rawUrlOrId || '').trim();
  if (!trimmed) return DEFAULT_GOOGLE_FORM_ID;
  const urlMatch = /\/forms\/d\/(?:e\/)?([a-zA-Z0-9_-]{10,128})/i.exec(trimmed);
  if (urlMatch && VALID_FORM_ID_RE.test(urlMatch[1])) {
    return urlMatch[1];
  }
  if (VALID_FORM_ID_RE.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function normalizeMappedFormFields(params: {
  formId?: string;
  responseId?: string;
  respondentEmail?: string;
  submittedAtIso?: string;
  answersByTitle: Record<string, string>;
  sourceMethod: GoogleFormResponseRecord['sourceMethod'];
}): GoogleFormResponseRecord | null {
  const entries = Object.entries(params.answersByTitle).map(([k, v]) => ({
    keyLower: k.trim().toLowerCase(),
    title: k.trim(),
    value: String(v || '').trim(),
  }));

  const findField = (patterns: RegExp[], exclude?: RegExp): string => {
    for (const pattern of patterns) {
      const hit = entries.find(
        (e) => e.value && pattern.test(e.keyLower) && (!exclude || !exclude.test(e.keyLower))
      );
      if (hit) return hit.value;
    }
    return '';
  };

  let email =
    String(params.respondentEmail || '').trim().toLowerCase() ||
    findField([/e-?mail/, /gmail/, /\bcontact\b/]).toLowerCase();
  const emailMatch = /[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+/.exec(email);
  email = emailMatch ? emailMatch[0].toLowerCase() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }

  let fullName = findField([
    /full\s*name/,
    /your\s*name/,
    /participant\s*name/,
    /^name$/,
    /student\s*name/,
  ]);
  if (!fullName) {
    const first = findField([/first\s*name/]);
    const last = findField([/last\s*name/]);
    if (first || last) {
      fullName = `${first} ${last}`.trim();
    }
  }
  if (!fullName) {
    fullName = email.split('@')[0] || 'Google Form Volunteer';
  }

  const rawUsChoice = findField([
    /united\s*states\s*or\s*outside/,
    /inside\s*(?:the\s*)?u\.?s\.?/,
    /are\s*you\s*(?:located\s*)?in\s*(?:the\s*)?(?:us|u\.s\.|united\s*states)/,
    /location\s*scope/,
    /u\.?s\.?\s*\/\s*international/,
  ]);
  const rawCity = findField([/^city$/, /\bcity\b/, /\btown\b/, /hometown/]);
  const rawState = findField(
    [/\bstate\s*\/\s*province\b/, /\bstate\b/, /\bprovince\b/, /\bregion\b/],
    /united\s*states|outside\s*(?:the\s*)?u\.?s\.?|scope/
  );
  const rawCountry = findField(
    [/\bcountry\b/, /\bnation\b/],
    /united\s*states\s*or\s*outside/
  );
  const rawCombinedLocation = findField(
    [/^location$/, /\blocation\b/, /where\s*are\s*you\s*(?:based|from)/, /\bstreet\s*address\b/, /\bmailing\s*address\b/],
    /e-?mail|gmail|scope|united\s*states\s*or\s*outside/
  );

  let locationScope: GoogleFormResponseRecord['locationScope'] = 'unknown';
  let city = rawCity.slice(0, 60);
  let state = '';
  let country = '';
  let location = '';

  const usChoiceLower = rawUsChoice.toLowerCase();
  const explicitlyUs =
    /\b(yes|united\s*states|inside\s*(the\s*)?u\.?s\.?|^u\.?s\.?a?$)\b/i.test(usChoiceLower) &&
    !/outside|international|non-?us|\bno\b/i.test(usChoiceLower);
  const explicitlyIntl = /\b(no|outside|international|non-?us|other\s*country)\b/i.test(usChoiceLower);

  const normalizedCountryHint = normalizeCountryName(rawCountry);
  const normalizedStateHint = normalizeStateName(rawState);

  if (explicitlyUs || normalizedCountryHint === 'USA') {
    locationScope = 'us';
    country = 'USA';
    state = normalizedStateHint;
  } else if (explicitlyIntl || (normalizedCountryHint && normalizedCountryHint !== 'USA')) {
    locationScope = 'international';
    country = normalizedCountryHint || rawCountry.slice(0, 60);
    state = rawState.slice(0, 60);
  }

  if (city && (locationScope === 'us' || locationScope === 'international')) {
    const scoped = buildScopedLocation({
      scope: locationScope as LocationScopeOption,
      city,
      state,
      country: country || (locationScope === 'us' ? 'United States' : ''),
    });
    if (scoped.valid) {
      city = scoped.city;
      state = scoped.state;
      country = scoped.country;
      location = scoped.formatted;
    }
  }

  if (!location && rawCombinedLocation) {
    const parsed = parseLocationString(rawCombinedLocation);
    if (parsed.valid) {
      city = parsed.city;
      state = parsed.state;
      country = parsed.country;
      location = parsed.formatted;
      locationScope = parsed.country === 'USA' ? 'us' : 'international';
    } else {
      location = rawCombinedLocation.slice(0, 140);
      if (normalizedCountryHint) {
        country = normalizedCountryHint;
        locationScope = normalizedCountryHint === 'USA' ? 'us' : 'international';
      }
      if (normalizedStateHint && !state) {
        state = normalizedStateHint;
      }
    }
  } else if (!location && (city || state || country)) {
    location = [city, state, country].filter(Boolean).join(', ').slice(0, 140);
  }

  const rawActivities = findField([
    /activit/,
    /interest/,
    /track/,
    /role/,
    /volunteer\s*area/,
    /how\s*(?:would|do)\s*you\s*want\s*to\s*help/,
  ]);
  const selectedActivities = rawActivities
    ? rawActivities
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];

  const availability = findField([/availab/, /schedule/, /hours\s*per\s*week/, /time/]).slice(0, 160);
  const notes = findField([/note/, /experience/, /why/, /comment/, /anything\s*else/, /idea/]).slice(
    0,
    600
  );
  const rawTimestamp =
    params.submittedAtIso || findField([/timestamp/, /submitted/, /date/]) || new Date().toISOString();
  const parsedMs = Date.parse(rawTimestamp);
  const submittedAtIso = Number.isFinite(parsedMs)
    ? new Date(parsedMs).toISOString()
    : new Date().toISOString();

  const cleanFormId = extractGoogleFormId(params.formId) || DEFAULT_GOOGLE_FORM_ID;
  const responseId =
    String(params.responseId || '').trim() ||
    `gf_${email.replace(/[^a-z0-9]/g, '_')}_${submittedAtIso.slice(0, 19)}`;

  const rawAnswers: Record<string, string> = {};
  for (const e of entries) {
    if (e.value) rawAnswers[e.title.slice(0, 120)] = e.value.slice(0, 400);
  }

  return {
    id: `gform_${responseId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96)}`,
    responseId,
    formId: cleanFormId,
    fullName: fullName.slice(0, 100),
    email,
    locationScope,
    city,
    state,
    country,
    location,
    selectedActivities,
    availability,
    notes,
    submittedAtIso,
    syncedAtIso: new Date().toISOString(),
    sourceMethod: params.sourceMethod,
    accountCreatedOrLinked: false,
    rawAnswers,
  };
}

export interface RawGoogleFormSchema {
  formId?: string;
  info?: { title?: string; documentTitle?: string };
  items?: Array<{
    title?: string;
    questionItem?: { question?: { questionId?: string } };
    questionGroupItem?: {
      questions?: Array<{ questionId?: string; rowQuestion?: { title?: string } }>;
    };
  }>;
}

export interface RawGoogleFormResponsePayload {
  responseId?: string;
  createTime?: string;
  lastSubmittedTime?: string;
  respondentEmail?: string;
  answers?: Record<
    string,
    {
      questionId?: string;
      textAnswers?: { answers?: Array<{ value?: string }> };
    }
  >;
}

export function buildQuestionTitleMapFromFormSchema(
  schema: RawGoogleFormSchema
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const item of schema.items || []) {
    const title = String(item?.title || '').trim();
    const singleId = item?.questionItem?.question?.questionId;
    if (singleId && title) {
      map[singleId] = title;
    }
    const groupQuestions = item?.questionGroupItem?.questions || [];
    for (const q of groupQuestions) {
      if (q?.questionId) {
        const subTitle = q.rowQuestion?.title ? `${title} - ${q.rowQuestion.title}` : title;
        if (subTitle) map[q.questionId] = subTitle;
      }
    }
  }
  return map;
}

export function parseGoogleFormApiResponses(params: {
  formId: string;
  schema: RawGoogleFormSchema;
  responses: RawGoogleFormResponsePayload[];
}): { formTitle: string; records: GoogleFormResponseRecord[] } {
  const titleMap = buildQuestionTitleMapFromFormSchema(params.schema);
  const formTitle = String(
    params.schema?.info?.title || params.schema?.info?.documentTitle || 'Official Volunteer Sign-Up Form'
  ).trim();
  const records: GoogleFormResponseRecord[] = [];

  for (const resp of params.responses || []) {
    const answersByTitle: Record<string, string> = {};
    for (const [qId, ans] of Object.entries(resp.answers || {})) {
      const label = titleMap[qId] || qId;
      const joined = (ans?.textAnswers?.answers || [])
        .map((a) => String(a?.value || '').trim())
        .filter(Boolean)
        .join(', ');
      if (joined) {
        answersByTitle[label] = joined;
      }
    }
    const mapped = normalizeMappedFormFields({
      formId: params.formId,
      responseId: resp.responseId,
      respondentEmail: resp.respondentEmail,
      submittedAtIso: resp.lastSubmittedTime || resp.createTime,
      answersByTitle,
      sourceMethod: 'google_forms_api',
    });
    if (mapped) records.push(mapped);
  }

  return { formTitle, records };
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

export function parseGoogleFormsCsv(
  csvText: string,
  formId: string = DEFAULT_GOOGLE_FORM_ID
): GoogleFormResponseRecord[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  const records: GoogleFormResponseRecord[] = [];

  for (let idx = 1; idx < rows.length; idx += 1) {
    const row = rows[idx];
    const answersByTitle: Record<string, string> = {};
    headers.forEach((h, colIdx) => {
      if (h && row[colIdx] !== undefined) {
        answersByTitle[h] = row[colIdx];
      }
    });
    const mapped = normalizeMappedFormFields({
      formId,
      responseId: `csv_row_${idx}_${(answersByTitle.Timestamp || answersByTitle.timestamp || '').replace(/[^a-zA-Z0-9]/g, '')}`,
      answersByTitle,
      sourceMethod: 'csv_import',
    });
    if (mapped) records.push(mapped);
  }

  return records;
}

export function filterGoogleFormResponses(
  responses: GoogleFormResponseRecord[],
  filters: {
    scope?: 'all' | 'us' | 'international' | 'unknown';
    search?: string;
    activity?: string;
  }
): GoogleFormResponseRecord[] {
  const q = String(filters.search || '').trim().toLowerCase();
  const act = String(filters.activity || '').trim().toLowerCase();
  const scope = filters.scope || 'all';

  return responses.filter((r) => {
    if (scope !== 'all' && r.locationScope !== scope) {
      return false;
    }
    if (act && act !== 'all') {
      const hasAct = r.selectedActivities.some((a) => a.toLowerCase().includes(act));
      if (!hasAct) return false;
    }
    if (q) {
      const hay = [
        r.fullName,
        r.email,
        r.location,
        r.city,
        r.state,
        r.country,
        r.selectedActivities.join(' '),
        r.notes,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
