import 'server-only';
import { getSetting } from './settings';
import { publicCache, PUBLIC_CACHE_TTL_SECONDS } from './cache';
import { DEFAULT_HOMEPAGE, sanitizeHomepageContent, type HomepageContent } from './homepage';

export const HOMEPAGE_SETTING_KEY = 'homepage';

export async function getHomepageContent(): Promise<HomepageContent> {
  return publicCache('homepage:content', PUBLIC_CACHE_TTL_SECONDS, async () => {
    const raw = await getSetting<unknown>(HOMEPAGE_SETTING_KEY, DEFAULT_HOMEPAGE).catch(() => null);
    return sanitizeHomepageContent(raw ?? DEFAULT_HOMEPAGE);
  });
}
