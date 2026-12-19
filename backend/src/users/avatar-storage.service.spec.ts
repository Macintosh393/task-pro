import { BadGatewayException, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';

import type { EnvironmentVariables } from '../config/environment-variables.js';
import { AvatarStorageService } from './avatar-storage.service.js';

vi.mock('cloudinary', () => ({ v2: { uploader: { upload_stream: vi.fn() } } }));

const env = { CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'key-123', CLOUDINARY_API_SECRET: 'secret-456' };
const url = 'https://res.cloudinary.com/demo/image/upload/v1700000000/taskpro/avatars/user-1.png';

describe('AvatarStorageService', () => {
  const end = vi.fn();
  let logError: ReturnType<typeof vi.spyOn>;

  const createService = (values: Partial<typeof env> = env) =>
    new AvatarStorageService({
      get: (key: keyof typeof env) => values[key],
    } as unknown as ConfigService<EnvironmentVariables, true>);

  /** Makes the next upload_stream call finish with the given callback arguments. */
  const respondWith = (...args: [unknown, unknown]) =>
    vi.mocked(cloudinary.uploader.upload_stream).mockImplementation(((
      _options: unknown,
      callback: (...result: unknown[]) => void,
    ) => {
      end.mockImplementation(() => callback(...args));
      return { end, on: vi.fn() };
    }) as never);

  beforeEach(() => {
    end.mockReset();
    vi.mocked(cloudinary.uploader.upload_stream).mockReset();
    logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it('uploads the buffer as a square avatar of the user and returns the versioned URL', async () => {
    respondWith(undefined, { secure_url: url });
    const image = Buffer.from('image');

    await expect(createService().upload('user-1', image)).resolves.toBe(url);

    expect(cloudinary.uploader.upload_stream).toHaveBeenCalledWith(
      expect.objectContaining({
        cloud_name: 'demo',
        api_key: 'key-123',
        api_secret: 'secret-456',
        folder: 'taskpro/avatars',
        public_id: 'user-1',
        overwrite: true,
        invalidate: true,
        resource_type: 'image',
        transformation: [{ width: 256, height: 256, crop: 'fill', gravity: 'auto' }],
      }),
      expect.any(Function),
    );
    expect(end).toHaveBeenCalledWith(image);
  });

  it('answers 502 without leaking the provider details or secrets when Cloudinary fails', async () => {
    respondWith({ message: 'Invalid Signature', http_code: 401 }, undefined);

    const failure = createService()
      .upload('user-1', Buffer.from('image'))
      .catch((error: unknown) => error);

    const error = await failure;
    expect(error).toBeInstanceOf(BadGatewayException);
    expect(JSON.stringify((error as BadGatewayException).getResponse())).not.toContain('Invalid Signature');
    expect(logError).toHaveBeenCalledWith(expect.stringContaining('Invalid Signature'));
    expect(JSON.stringify(logError.mock.calls)).not.toContain('secret-456');
  });

  it('answers 502 when Cloudinary replies without a URL', async () => {
    respondWith(undefined, {});

    await expect(createService().upload('user-1', Buffer.from('image'))).rejects.toThrow(BadGatewayException);
  });

  it.each(Object.keys(env))('answers 503 without calling Cloudinary when %s is missing', async (missing) => {
    const incomplete = { ...env, [missing]: undefined };

    expect(() => createService(incomplete).assertConfigured()).toThrow(ServiceUnavailableException);
    await expect(createService(incomplete).upload('user-1', Buffer.from('image'))).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(cloudinary.uploader.upload_stream).not.toHaveBeenCalled();
  });

  it('accepts a complete configuration', () => {
    expect(() => createService().assertConfigured()).not.toThrow();
  });
});
