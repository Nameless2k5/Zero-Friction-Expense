import { normalizeVietnamese, SORTED_KEYWORDS } from './categories.ts';
import type { CategoryId, ParsedExpense } from './types.ts';

export interface AmountMatch {
  value: number;
  assumedThousands: boolean;
}

const SINGLE_AMOUNT_TOKEN_RE =
  /^(?:(\d+)(?:tr|trieu|m)(\d+)?|(\d+(?:[.,]\d+)?)(?:tr|trieu|m)|(\d+)k(\d+)?|(\d+(?:[.,]\d+)?)k|(\d{1,3}(?:[.,]\d{3})+)(?:d|đ|vnd)?|(\d+)(?:d|đ|vnd)|(\d+))$/i;

const TOKEN_SPAN_RE =
  /(?:^|\s)((?:\d+(?:(?:[.,]\d+)?(?:tr|trieu|m|k)|(?:tr|trieu|m|k)\d+|(?:[.,]\d{3})+(?:d|đ|vnd)?|(?:d|đ|vnd))?)(?:\s*\+\s*\d+(?:(?:[.,]\d+)?(?:tr|trieu|m|k)|(?:tr|trieu|m|k)\d+|(?:[.,]\d{3})+(?:d|đ|vnd)?|(?:d|đ|vnd))?)*)(?=$|\s)/gi;

function scaleTrailingDigits(base: number, tail: string | undefined, unit: number): number {
  if (!tail) return base * unit;
  const fraction = Number(tail) / Math.pow(10, tail.length);
  return Math.round((base + fraction) * unit);
}

export function parseAmountToken(rawToken: string): AmountMatch | null {
  const token = rawToken
    .trim()
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/\s+/g, '');
  if (!token) return null;

  // Support compound expressions like "30k+15k"
  if (token.includes('+')) {
    const parts = token.split('+').filter(Boolean);
    if (parts.length < 2) return null;
    let total = 0;
    let assumed = false;
    for (const part of parts) {
      const parsed = parseSingleAmountToken(part);
      if (!parsed || parsed.value <= 0) return null;
      total += parsed.value;
      if (parsed.assumedThousands) assumed = true;
    }
    return total > 0 ? { value: total, assumedThousands: assumed } : null;
  }

  return parseSingleAmountToken(token);
}

function parseSingleAmountToken(token: string): AmountMatch | null {
  const match = token.match(SINGLE_AMOUNT_TOKEN_RE);
  if (!match) return null;

  let value = 0;
  let assumedThousands = false;

  if (match[1] !== undefined) {
    // 2tr, 2tr5, 2m5, 2trieu
    value = scaleTrailingDigits(Number(match[1]), match[2], 1_000_000);
  } else if (match[3] !== undefined) {
    // 2.5tr, 2,5m
    const num = Number(match[3].replace(',', '.'));
    value = Math.round(num * 1_000_000);
  } else if (match[4] !== undefined) {
    // 35k, 35k5, 35k25
    value = scaleTrailingDigits(Number(match[4]), match[5], 1_000);
  } else if (match[6] !== undefined) {
    // 35.5k, 35,5k
    const num = Number(match[6].replace(',', '.'));
    value = Math.round(num * 1_000);
  } else if (match[7] !== undefined) {
    // 150.000, 150,000, 150.000d
    value = Number(match[7].replace(/[.,]/g, ''));
  } else if (match[8] !== undefined) {
    // 500d, 500vnd (explicit currency unit -> never scaled)
    value = Number(match[8]);
  } else if (match[9] !== undefined) {
    // Bare integer: 1..999 assumed thousands (e.g. "45 cf" -> 45.000)
    const rawNum = Number(match[9]);
    if (rawNum >= 1 && rawNum <= 999) {
      value = rawNum * 1_000;
      assumedThousands = true;
    } else {
      value = rawNum;
    }
  }

  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, assumedThousands };
}

function hasUnitSuffix(text: string): boolean {
  const lowered = text.toLowerCase().replace(/đ/g, 'd');
  return /(?:tr|trieu|m|k|d|vnd|\+|[.,]\d{3})/i.test(lowered);
}

function containsWholeKeyword(normalizedNote: string, normalizedKeyword: string): boolean {
  if (!normalizedNote || !normalizedKeyword) return false;
  return ` ${normalizedNote} `.includes(` ${normalizedKeyword} `);
}

export function detectCategory(
  note: string,
  customKeywords?: Record<string, CategoryId>
): { categoryId: CategoryId; matchedKeyword: string | null } {
  const normalizedNote = normalizeVietnamese(note);
  if (!normalizedNote) {
    return { categoryId: 'other', matchedKeyword: null };
  }

  // 1. User-learned custom keyword overrides (longest phrase first)
  if (customKeywords) {
    const customEntries = Object.entries(customKeywords)
      .map(([kw, categoryId]) => ({ keyword: normalizeVietnamese(kw), categoryId }))
      .filter((e) => e.keyword.length > 0)
      .sort((a, b) => b.keyword.length - a.keyword.length);

    for (const entry of customEntries) {
      if (containsWholeKeyword(normalizedNote, entry.keyword)) {
        return { categoryId: entry.categoryId, matchedKeyword: entry.keyword };
      }
    }
  }

  // 2. Built-in Vietnamese dictionary (longest phrase first)
  for (const entry of SORTED_KEYWORDS) {
    if (containsWholeKeyword(normalizedNote, entry.keyword)) {
      return { categoryId: entry.categoryId, matchedKeyword: entry.keyword };
    }
  }

  return { categoryId: 'other', matchedKeyword: null };
}

export function extractLearningKey(note: string): string | null {
  const normalized = normalizeVietnamese(note);
  if (!normalized) return null;
  const words = normalized.split(' ').filter(Boolean);
  if (words.length === 0 || words.length > 3) return null;
  if (normalized.length < 2 || normalized.length > 24) return null;
  return normalized;
}

export function parseExpenseInput(
  raw: string,
  customKeywords?: Record<string, CategoryId>
): ParsedExpense | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidates: Array<{
    start: number;
    end: number;
    token: string;
    parsed: AmountMatch;
    score: number;
  }> = [];

  TOKEN_SPAN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_SPAN_RE.exec(trimmed)) !== null) {
    const full = match[0];
    const token = match[1];
    const offsetInFull = full.indexOf(token);
    const start = match.index + offsetInFull;
    const end = start + token.length;

    const parsed = parseAmountToken(token);
    if (!parsed) continue;

    // Prefer tokens with explicit unit suffix, compound "+", or at start/end of input
    const explicit = hasUnitSuffix(token) ? 100 : 0;
    const atStart = start === 0 ? 15 : 0;
    const atEnd = end === trimmed.length ? 10 : 0;
    const isLargeBare = !parsed.assumedThousands && !explicit ? 20 : 0;

    candidates.push({
      start,
      end,
      token,
      parsed,
      score: explicit + atStart + atEnd + isLargeBare,
    });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.score - a.score || a.start - b.start);
  const chosen = candidates[0];

  const note = (trimmed.slice(0, chosen.start) + ' ' + trimmed.slice(chosen.end))
    .replace(/\s+/g, ' ')
    .replace(/^[-:;,.\s]+|[-:;,.\s]+$/g, '')
    .trim();

  const { categoryId, matchedKeyword } = detectCategory(note, customKeywords);

  return {
    amount: chosen.parsed.value,
    categoryId,
    note,
    matchedKeyword,
    assumedThousands: chosen.parsed.assumedThousands,
  };
}
