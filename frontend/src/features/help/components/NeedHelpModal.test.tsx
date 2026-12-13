// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../../test/setupDomTest';
import * as api from '../api/help.api';
import { NeedHelpModal } from './NeedHelpModal';

vi.mock('../api/help.api', () => ({ sendHelpRequest: vi.fn() }));

const dom = setupDomTest();

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});

afterEach(() => vi.resetAllMocks());

function renderModal() {
  const onClose = vi.fn();
  act(() => dom.root.render(<NeedHelpModal onClose={onClose} />));
  return { onClose };
}

const email = () => dom.host.querySelector<HTMLInputElement>('input[name="email"]')!;
const comment = () => dom.host.querySelector<HTMLTextAreaElement>('textarea[name="comment"]')!;
const closeButton = () =>
  dom.host.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]')!;

function type(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!;
  act(() => {
    setValue.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submit() {
  await act(async () => {
    dom.host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
  });
}

it('opens empty with the focus on the email field', () => {
  renderModal();
  expect(dom.host.querySelector('h2')?.textContent).toBe('Need help');
  expect(email().value).toBe('');
  expect(comment().value).toBe('');
  expect(document.activeElement).toBe(email());
});

it('reports both empty fields and sends nothing', async () => {
  renderModal();
  await submit();
  expect(dom.host.textContent).toContain('Email is required');
  expect(dom.host.textContent).toContain('Comment is required');
  expect(api.sendHelpRequest).not.toHaveBeenCalled();
});

it.each([
  ['user', 'My question', 'Please enter a valid email address'],
  ['user@example.com', '   ', 'Comment is required'],
  ['user@example.com', 'a'.repeat(2001), 'Comment must be at most 2000 characters'],
])('rejects invalid values (%s)', async (emailValue, commentValue, message) => {
  renderModal();
  type(email(), emailValue);
  type(comment(), commentValue);
  await submit();
  expect(dom.host.textContent).toContain(message);
  expect(api.sendHelpRequest).not.toHaveBeenCalled();
});

it('counts the comment length in characters, like the server, so emoji count once', async () => {
  vi.mocked(api.sendHelpRequest).mockResolvedValue();
  renderModal();
  type(email(), 'user@example.com');
  type(comment(), '😀'.repeat(2001));
  await submit();
  expect(dom.host.textContent).toContain('Comment must be at most 2000 characters');
  expect(api.sendHelpRequest).not.toHaveBeenCalled();
  type(comment(), '😀'.repeat(2000));
  await submit();
  expect(api.sendHelpRequest).toHaveBeenCalledOnce();
});

it('does not complain about an email that is still being typed', () => {
  renderModal();
  type(email(), 'user');
  expect(dom.host.textContent).not.toContain('Please enter a valid email address');
  act(() => email().blur());
  expect(dom.host.textContent).toContain('Please enter a valid email address');
});

it('sends trimmed values once and confirms the delivery', async () => {
  let respond!: () => void;
  vi.mocked(api.sendHelpRequest).mockReturnValue(new Promise((resolve) => (respond = resolve)));
  const { onClose } = renderModal();
  type(email(), 'user@example.com');
  type(comment(), '  First line\nSecond line ');
  await submit();
  await submit();
  expect(api.sendHelpRequest).toHaveBeenCalledExactlyOnceWith({
    email: 'user@example.com',
    comment: 'First line\nSecond line',
  });
  expect(closeButton().disabled).toBe(true);

  await act(async () => respond());
  expect(dom.host.querySelector('[role="status"]')?.textContent).toContain(
    'Your message has been sent',
  );
  expect(dom.host.querySelector('form')).toBeNull();
  expect(closeButton().disabled).toBe(false);
  expect(onClose).not.toHaveBeenCalled();

  const done = document.activeElement as HTMLButtonElement;
  expect(done.textContent).toBe('Done');
  act(() => done.click());
  expect(onClose).toHaveBeenCalledOnce();
});

it('shows the server error, keeps the text and lets the user try again', async () => {
  vi.mocked(api.sendHelpRequest)
    .mockRejectedValueOnce({ response: { status: 503, data: { message: 'Try again later.' } } })
    .mockResolvedValueOnce();
  renderModal();
  type(email(), 'user@example.com');
  type(comment(), 'My question');
  await submit();
  expect(dom.host.querySelector('[role="alert"]')?.textContent).toBe('Try again later.');
  expect(comment().value).toBe('My question');
  expect(closeButton().disabled).toBe(false);

  await submit();
  expect(dom.host.querySelector('[role="alert"]')).toBeNull();
  expect(dom.host.querySelector('[role="status"]')?.textContent).toContain('has been sent');
});

it('falls back to its own message on a network error', async () => {
  vi.mocked(api.sendHelpRequest).mockRejectedValue(new Error('Network Error'));
  renderModal();
  type(email(), 'user@example.com');
  type(comment(), 'My question');
  await submit();
  expect(dom.host.querySelector('[role="alert"]')?.textContent).toBe(
    'Could not send your message. Please try again later.',
  );
});
