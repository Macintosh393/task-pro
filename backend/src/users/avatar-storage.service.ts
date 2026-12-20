import { BadGatewayException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, type UploadApiOptions } from 'cloudinary';

import type { EnvironmentVariables } from '../config/environment-variables.js';

/** The user waits for the upload, so a stuck connection must fail in seconds, not in Cloudinary's default minute. */
const UPLOAD_TIMEOUT_MS = 30_000;
const AVATAR_FOLDER = 'taskpro/avatars';
/** Avatars are shown at 68px; 256px stays sharp on high-density screens. */
const AVATAR_SIZE_PX = 256;

/** Thin wrapper around the Cloudinary SDK, so that the rest of the application can be tested without the network. */
@Injectable()
export class AvatarStorageService {
  private readonly logger = new Logger(AvatarStorageService.name);

  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {}

  /** Throws 503 unless all three Cloudinary settings are present. */
  assertConfigured(): void {
    this.credentials();
  }

  /**
   * Stores the image as the user's avatar, replacing the previous one, and returns its versioned HTTPS URL.
   * The version in the URL changes with every upload, so browsers and the CDN never serve a stale picture.
   */
  async upload(userId: string, image: Buffer): Promise<string> {
    const credentials = this.credentials();
    const options: UploadApiOptions = {
      ...credentials,
      folder: AVATAR_FOLDER,
      public_id: userId,
      overwrite: true,
      invalidate: true,
      resource_type: 'image',
      transformation: [{ width: AVATAR_SIZE_PX, height: AVATAR_SIZE_PX, crop: 'fill', gravity: 'auto' }],
      timeout: UPLOAD_TIMEOUT_MS,
    };

    try {
      return await new Promise<string>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(options, (error, result) => {
          if (result?.secure_url) {
            resolve(result.secure_url);
          } else {
            reject(error ?? new Error('Cloudinary returned no URL'));
          }
        });
        stream.on('error', reject);
        stream.end(image);
      });
    } catch (error) {
      // Only the message: the error object may carry the request options, which include the API secret.
      this.logger.error(`Avatar was not uploaded: ${describeError(error)}`);
      throw new BadGatewayException('Could not upload your avatar. Please try again later.');
    }
  }

  private credentials() {
    const cloud_name = this.config.get('CLOUDINARY_CLOUD_NAME', { infer: true });
    const api_key = this.config.get('CLOUDINARY_API_KEY', { infer: true });
    const api_secret = this.config.get('CLOUDINARY_API_SECRET', { infer: true });

    if (!cloud_name || !api_key || !api_secret) {
      this.logger.error('Avatar was not uploaded: Cloudinary is not configured');
      throw new ServiceUnavailableException('Avatar upload is temporarily unavailable. Please try again later.');
    }

    return { cloud_name, api_key, api_secret };
  }
}

function describeError(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String((error as { message: unknown }).message);
  }

  return String(error);
}
