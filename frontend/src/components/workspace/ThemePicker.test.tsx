// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ThemeContext, type ThemeContextType } from '../../features/theme';
import { setupDomTest } from '../../test/setupDomTest';
import { ThemePicker } from './ThemePicker';

const dom = setupDomTest();

function render(value: Partial<ThemeContextType> = {}) {
  const context: ThemeContextType = { theme: 'dark', setTheme: vi.fn(), error: null, ...value };
  const show = (next: ThemeContextType) =>
    act(() =>
      dom.root.render(
        <ThemeContext value={next}>
          <ThemePicker />
        </ThemeContext>,
      ),
    );
  show(context);
  return { context, show };
}

const trigger = () => dom.host.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
const items = () =>
  Array.from(dom.host.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'));
const press = (target: Element, key: string) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });

describe('ThemePicker', () => {
  it('lists the themes and marks the one from the theme context', () => {
    render({ theme: 'violet' });
    act(() => trigger().click());

    expect(items().map((item) => item.textContent)).toEqual(['Light', 'Dark', 'Violet']);
    expect(items().map((item) => item.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'true',
    ]);
    expect(document.activeElement).toBe(items()[2]);
  });

  it('does not touch the document itself: it asks the theme context and closes the menu', () => {
    document.documentElement.dataset.theme = 'dark';
    const { context } = render();
    act(() => trigger().click());

    act(() => items()[0].click());

    expect(context.setTheme).toHaveBeenCalledExactlyOnceWith('light');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(dom.host.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('follows the theme from the context', () => {
    const { context, show } = render({ theme: 'dark' });

    show({ ...context, theme: 'light' });
    act(() => trigger().click());

    expect(items()[0].getAttribute('aria-checked')).toBe('true');
    expect(items()[1].getAttribute('aria-checked')).toBe('false');
  });

  it('keeps the keyboard behaviour: arrows, Home/End, Escape and Tab', () => {
    render();
    press(trigger(), 'ArrowDown');
    expect(document.activeElement).toBe(items()[1]);

    press(items()[1], 'ArrowDown');
    expect(document.activeElement).toBe(items()[2]);
    press(items()[2], 'ArrowDown');
    expect(document.activeElement).toBe(items()[0]);
    press(items()[0], 'ArrowUp');
    expect(document.activeElement).toBe(items()[2]);
    press(items()[2], 'Home');
    expect(document.activeElement).toBe(items()[0]);
    press(items()[0], 'End');
    expect(document.activeElement).toBe(items()[2]);

    press(items()[2], 'Escape');
    expect(dom.host.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(trigger());

    act(() => trigger().click());
    press(items()[1], 'Tab');
    expect(dom.host.querySelector('[role="menu"]')).toBeNull();
  });

  it('announces a failed save near the picker while the menu is closed', () => {
    const { context, show } = render();
    expect(dom.host.querySelector('[role="alert"]')).toBeNull();

    show({ ...context, error: 'Could not save your theme. The previous theme was restored.' });

    expect(dom.host.querySelector('[role="alert"]')?.textContent).toBe(
      'Could not save your theme. The previous theme was restored.',
    );
    act(() => trigger().click());
    expect(dom.host.querySelector('[role="alert"]')).toBeNull();
  });
});
