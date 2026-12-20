// @vitest-environment jsdom
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setupDomTest } from '../../../test/setupDomTest';
import { EditProfileModal } from './EditProfileModal';
import { AUTH_QUERY_KEY } from '../context/auth-context-definition';
import { updateProfile, uploadAvatar } from '../api/profile.api';
import type { User } from '../types';

vi.mock('../api/profile.api', () => ({ updateProfile: vi.fn(), uploadAvatar: vi.fn() }));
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
let resolveUpload: (user: User) => void;
let rejectUpload: (error: Error) => void;
let previewCount: number;
const createObjectURL = vi.fn();
const revokeObjectURL = vi.fn();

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
  previewCount = 0;
  createObjectURL.mockImplementation(() => `blob:preview-${++previewCount}`);
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  vi.mocked(uploadAvatar).mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        resolveUpload = resolve;
        rejectUpload = reject;
      }),
  );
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
  expect(
    dom.host.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]')!.disabled,
  ).toBe(false);
  await submit();
  expect(field(name).disabled).toBe(false);
  act(() =>
    dom.host.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]')!.click(),
  );
  expect(onClose).toHaveBeenCalledTimes(1);
  type(
    field(name),
    name === 'password' ? '' : name === 'username' ? 'Before' : 'before@example.com',
  );
  await submit();
  expect(updateProfile).toHaveBeenCalledTimes(1);
});

it.each([
  ['1234567\u{1F600}', true],
  ['1234567\u2764\uFE0F', true],
  ['123456\u2764\uFE0F', false],
  ['123456\u{1F600}', false],
])(
  'counts the password length like the server does: %j is accepted: %s',
  async (password, accepted) => {
    type(field('password'), password);
    await submit();
    expect(updateProfile).toHaveBeenCalledTimes(accepted ? 1 : 0);
  },
);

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

describe('avatar upload', () => {
  const stored = { ...user, avatarUrl: 'https://res.cloudinary.com/demo/v2/avatar.png' };
  const png = () => new File(['image'], 'me.png', { type: 'image/png' });
  const fileInput = () => dom.host.querySelector<HTMLInputElement>('input[type="file"]')!;
  const closeButton = () =>
    dom.host.querySelector<HTMLButtonElement>('button[aria-label="Close dialog"]')!;
  const sendButton = () => dom.host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const avatarImage = () => dom.host.querySelector<HTMLImageElement>('img');
  const alertText = () => dom.host.querySelector('[role="alert"]')?.textContent;

  function select(file: File) {
    Object.defineProperty(fileInput(), 'files', { value: [file], configurable: true });
    act(() => fileInput().dispatchEvent(new Event('change', { bubbles: true })));
  }
  function failWith(status: number) {
    return Object.assign(new axios.AxiosError('Failed'), { response: { status } });
  }
  const renderWith = (current: User) =>
    act(() =>
      dom.root.render(
        <QueryClientProvider client={queryClient}>
          <EditProfileModal user={current} onClose={onClose} />
        </QueryClientProvider>,
      ),
    );

  // jsdom keeps the focus on a disabled input, so emulate Chromium dropping it to <body>.
  function dropFocusToBody() {
    const temporary = document.body.appendChild(document.createElement('button'));
    temporary.focus();
    temporary.remove();
  }
  const status = () => dom.host.querySelector('[role="status"]')!;

  it('announces the upload progress and result in a polite live region', async () => {
    expect(status().textContent).toBe('');
    select(png());
    expect(status().textContent).toBe('Uploading avatar…');
    await act(async () => resolveUpload(stored));
    expect(status().textContent).toBe('Avatar updated');
    select(png());
    expect(status().textContent).toBe('Uploading avatar…');
    await act(async () => rejectUpload(failWith(503)));
    expect(status().textContent).toBe('');
    expect(alertText()).toContain('temporarily unavailable');
  });

  it('gives the focus back to the upload input that lost it while disabled', async () => {
    fileInput().focus();
    select(png());
    // Chromium moves the focus to <body> when the focused input becomes disabled.
    act(() => dropFocusToBody());
    expect(document.activeElement).not.toBe(fileInput());
    await act(async () => resolveUpload(stored));
    expect(document.activeElement).toBe(fileInput());
  });

  it('does not pull the focus back when the user moved to another field during the upload', async () => {
    fileInput().focus();
    select(png());
    field('username').focus();
    await act(async () => resolveUpload(stored));
    expect(document.activeElement).toBe(field('username'));
  });

  it('restores the focus after a failed upload too, but does not steal it from another field', async () => {
    fileInput().focus();
    select(png());
    act(() => dropFocusToBody());
    await act(async () => rejectUpload(failWith(500)));
    expect(document.activeElement).toBe(fileInput());
    field('username').focus();
    select(png());
    await act(async () => rejectUpload(failWith(500)));
    expect(document.activeElement).toBe(field('username'));
  });

  it('accepts only the supported image types in the file picker', () => {
    expect(fileInput().accept).toBe('image/jpeg,image/png,image/webp');
  });

  it('uploads the chosen file at once, previews it, and locks the form while uploading', () => {
    const file = png();
    select(file);
    expect(uploadAvatar).toHaveBeenCalledExactlyOnceWith(file);
    expect(avatarImage()?.getAttribute('src')).toBe('blob:preview-1');
    expect(fileInput().disabled).toBe(true);
    expect(sendButton().disabled).toBe(true);
    expect(closeButton().disabled).toBe(true);
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('blocks Escape, Close and Send while uploading', async () => {
    select(png());
    act(() => {
      closeButton().click();
      dom.host.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    await submit();
    expect(onClose).not.toHaveBeenCalled();
    expect(updateProfile).not.toHaveBeenCalled();
    await act(async () => resolveUpload(stored));
  });

  it('updates the auth user on success and keeps the preview until the stored avatar arrives', async () => {
    select(png());
    await act(async () => resolveUpload(stored));
    expect(queryClient.getQueryData(AUTH_QUERY_KEY)).toEqual(stored);
    expect(alertText()).toBeUndefined();
    expect(fileInput().disabled).toBe(false);
    expect(sendButton().disabled).toBe(false);
    expect(closeButton().disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    // The user prop has not been refreshed yet: the picture must not blink back to the old one.
    expect(avatarImage()?.getAttribute('src')).toBe('blob:preview-1');
    renderWith(stored);
    expect(avatarImage()?.getAttribute('src')).toBe(stored.avatarUrl);
  });

  it('revokes the preview when another file is chosen and when the modal unmounts', async () => {
    select(png());
    await act(async () => resolveUpload(stored));
    expect(revokeObjectURL).not.toHaveBeenCalled();
    select(png());
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview-1');
    await act(async () => resolveUpload(stored));
    act(() => dom.root.render(<div />));
    expect(revokeObjectURL).toHaveBeenLastCalledWith('blob:preview-2');
  });

  it.each([
    ['text/plain', 'Choose a JPEG, PNG or WebP image.', 10],
    ['image/gif', 'Choose a JPEG, PNG or WebP image.', 10],
    ['image/png', 'The image must be 5 MB or smaller.', 5 * 1024 * 1024 + 1],
  ])('rejects a %s file of %d bytes before any request', (type, message, size) => {
    const file = new File(['x'], 'bad', { type });
    Object.defineProperty(file, 'size', { value: size });
    select(file);
    expect(alertText()).toBe(message);
    expect(uploadAvatar).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(fileInput().disabled).toBe(false);
    expect(closeButton().disabled).toBe(false);
  });

  it('accepts a file of exactly 5 MB and clears an earlier validation error', async () => {
    select(new File(['x'], 'bad.txt', { type: 'text/plain' }));
    expect(alertText()).toBeDefined();
    const file = png();
    Object.defineProperty(file, 'size', { value: 5 * 1024 * 1024 });
    select(file);
    expect(alertText()).toBeUndefined();
    expect(uploadAvatar).toHaveBeenCalledTimes(1);
    await act(async () => resolveUpload(stored));
  });

  it.each([
    [413, 'The image must be 5 MB or smaller.'],
    [400, 'Choose a JPEG, PNG or WebP image.'],
    [503, 'Avatar upload is temporarily unavailable. Please try again later.'],
    [502, 'Avatar upload is temporarily unavailable. Please try again later.'],
    [500, 'Could not upload your avatar. Please try again.'],
  ])(
    'reverts the preview and shows a message when the server answers %d',
    async (status, message) => {
      select(png());
      await act(async () => rejectUpload(failWith(status)));
      expect(alertText()).toBe(message);
      expect(avatarImage()).toBeNull();
      expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview-1');
      expect(queryClient.getQueryData(AUTH_QUERY_KEY)).toEqual(user);
      expect(fileInput().disabled).toBe(false);
      expect(closeButton().disabled).toBe(false);
    },
  );

  it('keeps the stored avatar visible after a failed replacement and allows a retry', async () => {
    renderWith(stored);
    select(png());
    await act(async () => rejectUpload(new Error('Network failed')));
    expect(avatarImage()?.getAttribute('src')).toBe(stored.avatarUrl);
    expect(alertText()).toBe('Could not upload your avatar. Please try again.');
    select(png());
    expect(alertText()).toBeUndefined();
    expect(uploadAvatar).toHaveBeenCalledTimes(2);
    await act(async () => resolveUpload(stored));
  });

  it.each(['logout', 'other-user', 'same-user-new-session'])(
    'does not touch the auth user when the response arrives after %s',
    async (state) => {
      select(png());
      queryClient.clear();
      const nextUser =
        state === 'logout' ? null : { ...user, id: state === 'other-user' ? 'other' : user.id };
      if (nextUser) queryClient.setQueryData(AUTH_QUERY_KEY, nextUser);
      await act(async () => resolveUpload(stored));
      expect(queryClient.getQueryData(AUTH_QUERY_KEY)).toEqual(nextUser ?? undefined);
      expect(avatarImage()).toBeNull();
    },
  );

  it('does not update state or throw when the modal unmounts during the upload', async () => {
    select(png());
    act(() => dom.root.render(<div />));
    await act(async () => resolveUpload(stored));
    expect(queryClient.getQueryData(AUTH_QUERY_KEY)).toEqual(stored);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:preview-1');
  });

  it('does not start an upload while the profile is being saved', async () => {
    await submit();
    expect(fileInput().disabled).toBe(true);
    select(png());
    expect(uploadAvatar).not.toHaveBeenCalled();
    await act(async () => resolveSave(updated));
  });

  it('saves the profile after an upload without sending any avatar field', async () => {
    select(png());
    await act(async () => resolveUpload(stored));
    renderWith(stored);
    await submit();
    expect(updateProfile).toHaveBeenCalledWith({ username: 'Before', email: 'before@example.com' });
    await act(async () => resolveSave({ ...stored, username: 'After' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
