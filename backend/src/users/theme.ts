/** Themes the app can render. New users get `dark` (the column default of `users.theme`). */
export const THEMES = ['light', 'dark', 'violet'] as const;

export type Theme = (typeof THEMES)[number];
