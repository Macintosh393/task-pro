// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ThemeContext, type ThemeContextType } from '../../features/theme';
import { setupDomTest } from '../../test/setupDomTest';
import { ThemePicker } from './ThemePicker';

const dom = setupDomTest();

function render(value: Partial<ThemeContextType> = {}) {
  const context: ThemeContextType = {
    theme: 'dark',
    setTheme: vi.fn(),
    error: null,
    clearError: vi.fn(),
    ...value,
  };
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

  describe('failed save', () => {
    const message = 'Could not save your theme. The previous theme was restored.';
    const alert = () => dom.host.querySelector('[role="alert"]');

    it('is announced near the picker and stays mounted, visually hidden, while the menu is open', () => {
      const { context, show } = render();
      expect(alert()).toBeNull();

      show({ ...context, error: message });
      const element = alert();
      expect(element?.textContent).toBe(message);
      expect(element?.classList.contains('sr-only')).toBe(false);

      act(() => trigger().click());
      expect(alert()).toBe(element);
      expect(element?.classList.contains('sr-only')).toBe(true);

      press(items()[1], 'Escape');
      expect(alert()).toBe(element);
      expect(element?.classList.contains('sr-only')).toBe(false);
    });

    it('is dismissed with its button, which returns the focus to the trigger', () => {
      const { context } = render({ error: message });
      const dismiss = dom.host.querySelector<HTMLButtonElement>(
        'button[aria-label="Dismiss theme error"]',
      )!;

      act(() => dismiss.click());

      expect(context.clearError).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(trigger());
    });

    it('is dismissed with Escape when the menu is closed, but Escape only closes an open menu', () => {
      const { context } = render({ error: message });

      press(document.body, 'Escape');
      expect(context.clearError).toHaveBeenCalledOnce();

      act(() => trigger().click());
      press(items()[0], 'Escape');
      expect(context.clearError).toHaveBeenCalledOnce();
    });

    it('ignores an Escape that was already handled or that belongs to an open dialog', () => {
      const { context } = render({ error: message });

      const handled = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      document.body.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
      act(() => {
        document.body.dispatchEvent(handled);
      });
      expect(context.clearError).not.toHaveBeenCalled();

      const dialog = document.createElement('dialog');
      dialog.setAttribute('open', '');
      document.body.append(dialog);
      press(dialog, 'Escape');
      expect(context.clearError).not.toHaveBeenCalled();

      dialog.remove();
      press(document.body, 'Escape');
      expect(context.clearError).toHaveBeenCalledOnce();
    });

    it('is dismissed by a pointer press outside it, but not by a press inside it', () => {
      const { context } = render({ error: message });
      const press = (target: Element) =>
        act(() => {
          target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        });

      press(dom.host.querySelector('[role="alert"] p')!);
      expect(context.clearError).not.toHaveBeenCalled();

      press(document.body);
      expect(context.clearError).toHaveBeenCalledOnce();
    });
  });
});
