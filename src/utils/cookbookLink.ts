import { siteConfig } from '../config/site';

/** Public cookbook URL used by the Join screen and production share fallback. */
export function getCookbookJoinUrl(
  shareBase?: string,
  fallback: string = siteConfig.baseUrl
): string {
  const raw = shareBase?.trim() || fallback.trim();
  return raw.replace(/\/+$/, '');
}
