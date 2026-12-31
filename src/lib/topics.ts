/** In the order they appear on the site. Kept apart from the content rules, so pages can use the names without downloading the checker. */
export const TOPICS = ['AI', 'Executive Power', 'Free Speech', 'Economy', 'World', 'Society'] as const;
export type Topic = (typeof TOPICS)[number];
