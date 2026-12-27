import { getFxMarketContext } from './fxSessions.ts';
import type { FundamentalTimelineItem } from '../types/gold.ts';

export const GDELT_FUNDAMENTAL_QUERY = 'gold OR XAU OR bullion';
export const GDELT_DOC_SOURCE = 'GDELT DOC 2.0';

function parseGdeltTimestamp(value: unknown): Date {
  if (typeof value !== 'string' || !/^\d{8}T\d{6}Z$/.test(value)) {
    throw new Error('GDELT article is missing a valid UTC first-seen timestamp.');
  }

  const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T${value.slice(9, 11)}:${value.slice(11, 13)}:${value.slice(13, 15)}Z`;
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== iso) {
    throw new Error('GDELT article contains an invalid UTC first-seen timestamp.');
  }
  return date;
}

export function normalizeGdeltArticle(article: unknown): FundamentalTimelineItem {
  if (typeof article !== 'object' || article === null || Array.isArray(article)) {
    throw new Error('GDELT returned an invalid article record.');
  }
  const record = article as Record<string, unknown>;

  if (typeof record.title !== 'string' || !record.title.trim()) {
    throw new Error('GDELT article is missing its title.');
  }
  if (typeof record.url !== 'string') {
    throw new Error('GDELT article is missing its source URL.');
  }

  let articleUrl: URL;
  try {
    articleUrl = new URL(record.url);
  } catch {
    throw new Error('GDELT article contains an invalid source URL.');
  }
  if (articleUrl.protocol !== 'http:' && articleUrl.protocol !== 'https:') {
    throw new Error('GDELT article source URL must use HTTP or HTTPS.');
  }

  const date = parseGdeltTimestamp(record.seendate);
  const sourceName =
    typeof record.domain === 'string' && record.domain.trim()
      ? record.domain.trim()
      : articleUrl.hostname;

  return {
    id: `${date.toISOString()}:${articleUrl.href}`,
    observedAt: date.toISOString(),
    timestampBasis: 'gdelt-first-seen',
    title: record.title.trim(),
    url: articleUrl.href,
    source: {
      name: sourceName,
      url: articleUrl.href,
      provider: GDELT_DOC_SOURCE,
    },
    ...(typeof record.sourcecountry === 'string' && record.sourcecountry.trim()
      ? { sourceCountry: record.sourcecountry.trim() }
      : {}),
    market: getFxMarketContext(date),
  };
}
