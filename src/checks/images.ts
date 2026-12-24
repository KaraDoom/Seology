import type { Finding } from '../types.ts';
import { list, notChecked, passed, plural, problem, type Check } from './context.ts';

export const imageAlt: Check = {
  id: 'image_alt',
  title: 'Image descriptions (alt text)',
  run({ content, site }) {
    if (!content.length) return [notChecked(this.id, site, 'No page content could be read.')];
    const total = content.reduce((n, p) => n + p.data.images.length, 0);
    if (!total) return [notChecked(this.id, site, 'No images were found in the HTML of the pages read.')];
    const out: Finding[] = [];
    for (const page of content) {
      // alt="" is the correct way to mark a decorative image, so only a missing alt counts.
      const missing = page.data.images.filter((i) => i.alt === null);
      if (missing.length) {
        out.push(problem(this.id, page.url, 'low', 'high', 'Some images have no description for Google and for blind visitors.',
          `${missing.length} of ${plural(page.data.images.length, 'image')}: ${list(missing.map((i) => (i.src.startsWith('data:') ? 'embedded image' : i.src || 'no address')), 3)}`));
      }
    }
    return out.length ? out : [passed(this.id, site, 'Every image has alt text or is marked decorative.', `${plural(total, 'image')} checked`)];
  },
};
