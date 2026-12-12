import { apiClient } from '../../../lib/api-client';
import type { HelpRequestInput } from '../validation/help-request.schema';

/** Emails the request to support; resolves once the mail server has accepted it. */
export const sendHelpRequest = async (input: HelpRequestInput): Promise<void> => {
  await apiClient.post('/help-requests', input);
};
