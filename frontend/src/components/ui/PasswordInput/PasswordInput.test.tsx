// @vitest-environment jsdom
import { act, createRef } from 'react';
import { expect, it, vi } from 'vitest';
import { PasswordInput } from './PasswordInput';
import { FormField } from '../FormField';
import { setupDomTest } from '../../../test/setupDomTest';

const dom = setupDomTest();
const input = () => dom.host.querySelector('input')!;
const toggle = () => dom.host.querySelector('button')!;

it('hides the text by default and toggles visibility with an accessible, pressed button', () => {
  act(() => dom.root.render(<PasswordInput defaultValue="Secret123" />));
  expect(input().type).toBe('password');
  expect(toggle().type).toBe('button');
  expect(toggle().getAttribute('aria-label')).toBe('Show password');
  expect(toggle().getAttribute('aria-pressed')).toBe('false');
  act(() => toggle().click());
  expect(input().type).toBe('text');
  expect(input().value).toBe('Secret123');
  expect(toggle().getAttribute('aria-label')).toBe('Show password');
  expect(toggle().getAttribute('aria-pressed')).toBe('true');
  act(() => toggle().click());
  expect(input().type).toBe('password');
});

it('forwards input props and ref and supports a custom toggle label', () => {
  const ref = createRef<HTMLInputElement>();
  const onChange = vi.fn();
  act(() =>
    dom.root.render(
      <PasswordInput
        ref={ref}
        variant="subtle"
        autoComplete="new-password"
        placeholder="Password"
        onChange={onChange}
        showLabel="Показати пароль"
      />,
    ),
  );
  expect(ref.current).toBe(input());
  expect(input().autocomplete).toBe('new-password');
  expect(input().placeholder).toBe('Password');
  expect(toggle().getAttribute('aria-label')).toBe('Показати пароль');
});

it('disables the toggle together with the input and ignores clicks', () => {
  act(() => dom.root.render(<PasswordInput disabled defaultValue="Secret123" />));
  expect(input().disabled).toBe(true);
  expect(toggle().disabled).toBe(true);
  act(() => toggle().click());
  expect(input().type).toBe('password');
});

it('keeps the FormField label and error associations on the input, not the toggle', () => {
  act(() =>
    dom.root.render(
      <FormField label="Password" error="Too short">
        <PasswordInput />
      </FormField>,
    ),
  );
  const label = dom.host.querySelector('label')!;
  expect(label.htmlFor).toBe(input().id);
  expect(input().getAttribute('aria-invalid')).toBe('true');
  expect(input().getAttribute('aria-describedby')).toContain('-error');
  expect(toggle().id).toBe('');
});

it('hides the text again when the owning form is submitted', () => {
  act(() =>
    dom.root.render(
      <form>
        <PasswordInput defaultValue="Secret123" />
      </form>,
    ),
  );
  act(() => toggle().click());
  expect(input().type).toBe('text');
  act(() => {
    dom.host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  });
  expect(input().type).toBe('password');
  expect(toggle().getAttribute('aria-pressed')).toBe('false');
});

it('keeps the reserved right padding when the consumer passes padding classes', () => {
  act(() => dom.root.render(<PasswordInput className="px-2" />));
  expect(input().classList.contains('pr-12')).toBe(true);
  expect(input().classList.contains('px-2')).toBe(true);
});
