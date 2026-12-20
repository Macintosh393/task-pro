// @vitest-environment jsdom
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axios from 'axios';
import { beforeEach, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../../test/setupDomTest';
import { EditProfileModal } from './EditProfileModal';
import { AUTH_QUERY_KEY } from '../context/auth-context-definition';
import { updateProfile } from '../api/profile.api';
import type { User } from '../types';

vi.mock('../api/profile.api', () => ({ updateProfile: vi.fn() }));
const dom = setupDomTest();
const user: User = {
  id: 'self',
  username: 'Before',
  email: 'before@example.com',
  avatarUrl: null,
  theme: 'dark',
};
const updated = { ...user, username: 'After' };
let queryClient: QueryClient;
let resolveSave: (user: User) => void;
let rejectSave: (error: Error) => void;
let onClose: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  vi.clearAllMocks();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(AUTH_QUERY_KEY, user);
  onClose = vi.fn();
  vi.mocked(updateProfile).mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        resolveSave = resolve;
        rejectSave = reject;
      }),
  );
  act(() =>
    dom.root.render(
      <QueryClientProvider client={queryClient}>
        <EditProfileModal user={user} onClose={onClose} />
      </QueryClientProvider>,
    ),
  );
});

async function submit() {
  await act(async () => {
    dom.host
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}

const field = (name: string) => dom.host.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;

function type(input: HTMLInputElement, value: string) {
  const setValue = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!;
  act(() => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function conflict() {
  return Object.assign(new axios.AxiosError('Conflict'), { response: { status: 409 } });
}

it('opens with the current name and email, an empty hidden password and the focus on the name', () => {
  expect(field('username').value).toBe('Before');
  expect(field('email').value).toBe('before@example.com');
  expect(field('password').value).toBe('');
  expect(field('password').type).toBe('password');
  expect(field('password').autocomplete).toBe('new-password');
  expect(document.activeElement).toBe(field('username'));
});

it('blocks Escape, Close and another submit while saving, then closes on success', async () => {
  await submit();
  const close = dom.host.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]')!;
  expect(close.disabled).toBe(true);
  act(() => {
    close.click();
    dom.host.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
  });
  await submit();
  expect(onClose).not.toHaveBeenCalled();
  expect(updateProfile).toHaveBeenCalledTimes(1);
  await act(async () => resolveSave(updated));
  expect(queryClient.getQueryData(AUTH_QUERY_KEY)).toEqual(updated);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it.each(['logout', 'other-user', 'same-user-new-session'])(
  'ignores a late response after %s',
  async (state) => {
    await submit();
    act(() => dom.root.render(<div />));
    queryClient.clear();
    const nextUser =
      state === 'logout' ? null : { ...user, id: state === 'other-user' ? 'other' : user.id };
    if (nextUser) queryClient.setQueryData(AUTH_QUERY_KEY, nextUser);
    await act(async () => resolveSave(updated));
    expect(queryClient.getQueryData(AUTH_QUERY_KEY)).toEqual(nextUser ?? undefined);
    expect(onClose).not.toHaveBeenCalled();
  },
);

it('ignores a late response when the current auth user was cleared', async () => {
  await submit();
  queryClient.setQueryData(AUTH_QUERY_KEY, null);
  await act(async () => resolveSave(updated));
  expect(queryClient.getQueryData(AUTH_QUERY_KEY)).toBeNull();
});

it('does not cancel queries belonging to a new session', async () => {
  await submit();
  queryClient.clear();
  queryClient.setQueryData(AUTH_QUERY_KEY, { ...user, id: 'other' });
  const cancel = vi.spyOn(queryClient, 'cancelQueries');
  await act(async () => resolveSave(updated));
  expect(cancel).not.toHaveBeenCalled();
  expect(queryClient.getQueryData<User>(AUTH_QUERY_KEY)?.id).toBe('other');
});

it('rechecks the session after awaiting cancellation', async () => {
  await submit();
  vi.spyOn(queryClient, 'cancelQueries').mockImplementationOnce(async () => {
    queryClient.clear();
    queryClient.setQueryData(AUTH_QUERY_KEY, { ...user, id: 'other' });
  });
  await act(async () => resolveSave(updated));
  expect(queryClient.getQueryData<User>(AUTH_QUERY_KEY)?.id).toBe('other');
  expect(onClose).not.toHaveBeenCalled();
});

it('can finish after unmount without closing another modal in the same session', async () => {
  await submit();
  act(() => dom.root.render(<div />));
  await act(async () => resolveSave(updated));
  expect(queryClient.getQueryData(AUTH_QUERY_KEY)).toEqual(updated);
  expect(onClose).not.toHaveBeenCalled();
});

it('shows an error and allows closing and retrying after a failed save', async () => {
  await submit();
  await act(async () => rejectSave(new Error('Network failed')));
  expect(dom.host.querySelector('[role="alert"]')?.textContent).toContain('Could not save');
  expect(
    dom.host.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]')!.disabled,
  ).toBe(false);
  await submit();
  expect(updateProfile).toHaveBeenCalledTimes(2);
  await act(async () => resolveSave(updated));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('sends the normalized name and email and no password when the password is left empty', async () => {
  type(field('username'), '  After  ');
  type(field('email'), '  After@Example.COM ');
  await submit();
  expect(updateProfile).toHaveBeenCalledWith({ username: 'After', email: 'after@example.com' });
});

it('sends a new password exactly as typed, without trimming', async () => {
  type(field('password'), ' NewPassword123! ');
  await submit();
  expect(updateProfile).toHaveBeenCalledWith({
    username: 'Before',
    email: 'before@example.com',
    password: ' NewPassword123! ',
  });
  await act(async () => resolveSave(updated));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('reveals and hides the typed password with the eye toggle', () => {
  type(field('password'), 'NewPassword123!');
  const toggle = dom.host.querySelector<HTMLButtonElement>('button[aria-pressed]')!;
  expect(toggle.getAttribute('aria-label')).toBe('Show password');
  act(() => toggle.click());
  expect(field('password').type).toBe('text');
  expect(toggle.getAttribute('aria-pressed')).toBe('true');
  act(() => toggle.click());
  expect(field('password').type).toBe('password');
});

it.each([
  ['password', 'short', 'Password must be at least 8 characters.'],
  ['password', 'я'.repeat(37), 'Password must be at most 72 bytes long.'],
  ['username', '   ', 'Name must contain between 1 and 32 characters.'],
  ['username', 'x'.repeat(33), 'Name must contain between 1 and 32 characters.'],
  ['username', 'Na\u0000me', 'Name must contain between 1 and 32 characters.'],
  ['email', 'not-an-email', 'Please enter a valid email address'],
  ['email', '   ', 'Email is required'],
])('rejects %s %j without calling the API', async (name, value, message) => {
  type(field(name), value);
  await submit();
  expect(dom.host.textContent).toContain(message);
  expect(field(name).getAttribute('aria-invalid')).toBe('true');
  expect(updateProfile).not.toHaveBeenCalled();
  // An invalid submit must not lock the form: the fields stay editable and Close works.
  expect(field(name).disabled).toBe(false);
  expect(dom.host.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]')!.disabled).toBe(
    false,
  );
  await submit();
  expect(field(name).disabled).toBe(false);
  act(() => dom.host.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]')!.click());
  expect(onClose).toHaveBeenCalledTimes(1);
  type(field(name), name === 'password' ? '' : name === 'username' ? 'Before' : 'before@example.com');
  await submit();
  expect(updateProfile).toHaveBeenCalledTimes(1);
});

it.each([
  ['1234567\u{1F600}', true],
  ['1234567\u2764\uFE0F', true],
  ['123456\u2764\uFE0F', false],
  ['123456\u{1F600}', false],
])('counts the password length like the server does: %j is accepted: %s', async (password, accepted) => {
  type(field('password'), password);
  await submit();
  expect(updateProfile).toHaveBeenCalledTimes(accepted ? 1 : 0);
});

it('saves an email address that the browser and the server accept but strict zod rejects', async () => {
  type(field('email'), 'A&B@example.com');
  await submit();
  expect(updateProfile).toHaveBeenCalledWith({ username: 'Before', email: 'a&b@example.com' });
  await act(async () => resolveSave(updated));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('describes the password field with the keep-current-password hint', () => {
  const hint = dom.host.querySelector(`#${field('password').getAttribute('aria-describedby')}`);
  expect(hint?.textContent).toBe('Leave empty to keep your current password');
});

it('counts the name in code points and accepts 32 emoji', async () => {
  type(field('username'), '\u{1F600}'.repeat(32));
  await submit();
  expect(updateProfile).toHaveBeenCalledTimes(1);
});

it('shows an occupied email on the email field and clears it when the email changes', async () => {
  await submit();
  await act(async () => rejectSave(conflict()));
  expect(dom.host.textContent).toContain('This email is already registered.');
  expect(field('email').getAttribute('aria-invalid')).toBe('true');
  expect(dom.host.querySelector('[role="alert"]')).toBeNull();
  type(field('email'), 'free@example.com');
  expect(dom.host.textContent).not.toContain('This email is already registered.');
});

it('disables every field, including the password toggle, while saving', async () => {
  await submit();
  expect(
    [...dom.host.querySelectorAll<HTMLInputElement>('input')].every((input) => input.disabled),
  ).toBe(true);
  expect(dom.host.querySelector<HTMLButtonElement>('button[aria-pressed]')!.disabled).toBe(true);
  await act(async () => resolveSave(updated));
});
