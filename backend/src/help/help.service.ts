import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';

import type { EnvironmentVariables } from '../config/environment-variables.js';
import type { CreateHelpRequestDto } from './dto/create-help-request.dto.js';

/** The user waits for the delivery, so an unreachable mail server must fail in seconds, not minutes. */
const CONNECTION_TIMEOUT_MS = 10_000;
/** Longer: giving up while the server still checks an accepted message would make the user send it twice. */
const RESPONSE_TIMEOUT_MS = 30_000;

@Injectable()
export class HelpService {
  private readonly logger = new Logger(HelpService.name);

  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {}

  /** Emails the request to the support address; resolves once the mail server has accepted it. */
  async send(userId: string, { email, comment }: CreateHelpRequestDto): Promise<void> {
    const host = this.config.get('SMTP_HOST', { infer: true });

    if (!host) {
      this.logger.error('Help request was not sent: SMTP_HOST is not set');
      throw new ServiceUnavailableException('Support email is temporarily unavailable. Please try again later.');
    }

    const port = this.config.get('SMTP_PORT', { infer: true });
    const user = this.config.get('SMTP_USER', { infer: true });
    const secure = port === 465;

    const transport = createTransport({
      host,
      port,
      secure,
      // Never send the password in clear text if the server does not offer STARTTLS.
      requireTLS: !secure && Boolean(user),
      auth: user ? { user, pass: this.config.get('SMTP_PASSWORD', { infer: true }) } : undefined,
      // Covers the DNS lookup, the connection and the greeting together.
      connectionTimeout: CONNECTION_TIMEOUT_MS,
      socketTimeout: RESPONSE_TIMEOUT_MS,
    });

    try {
      await transport.sendMail({
        from: this.config.get('SMTP_FROM', { infer: true }),
        to: this.config.get('SUPPORT_EMAIL', { infer: true }),
        // As an object, so the address is never parsed as a list of recipients.
        replyTo: { name: '', address: email },
        subject: 'TaskPro: Need help',
        // The reply address is whatever the user typed; the account id is the verified part.
        text: `Reply to: ${email}\nAccount ID: ${userId}\n\n${comment}`,
      });
    } catch (error) {
      this.logger.error('Help request was not sent', error instanceof Error ? error.stack : String(error));
      throw new ServiceUnavailableException('Could not send your message. Please try again later.');
    }
  }
}
