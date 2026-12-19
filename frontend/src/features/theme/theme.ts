/** Themes the app can render, in the order of the theme picker. Mirrors the backend `THEMES`. */
export const THEMES = ['light', 'dark', 'violet'] as const;

export type Theme = (typeof THEMES)[number];

/** Used for a missing or unknown value: the backend column default and the theme `index.html` starts with. */
export const DEFAULT_THEME: Theme = 'dark';

export function normalizeTheme(value: unknown): Theme {
  return THEMES.find((theme) => theme === value) ?? DEFAULT_THEME;
}

export const THEME_SAVE_ERROR = 'Could not save your theme. The previous theme was restored.';

/** The theme currently applied to `<html>`, or the fallback when the attribute is missing or unknown. */
export function readAppliedTheme(): Theme {
  return normalizeTheme(document.documentElement.dataset.theme);
}
