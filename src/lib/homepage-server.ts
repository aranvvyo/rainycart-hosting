import 'server-only';
import { getSetting } from './settings';
import { DEFAULT_HOMEPAGE, sanitizeHomepageContent, type HomepageContent } from './homepage';

export const HOMEPAGE_SETTING_KEY = 'homepage';

export async function getHomepageContent(): Promise<HomepageContent> {
  const raw = await getSetting<unknown>(HOMEPAGE_SETTING_KEY, DEFAULT_HOMEPAGE).catch(() => null);
  return sanitizeHomepageContent(raw ?? DEFAULT_HOMEPAGE);
}
