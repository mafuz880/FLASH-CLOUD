import {
  acquireGmailSendAccessToken,
  getCachedGmailAccessToken,
  getCurrentSupabaseUser,
  setCachedGmailAccessToken,
} from '../lib/supabase';
import {
  HELPLINE_EMAIL,
  type HelplineEmailPayload,
  buildHelplineRawMimeMessage,
  sanitizeEmailHeaderValue,
} from '../utils/gmailMime';

export { HELPLINE_EMAIL, type HelplineEmailPayload };

const GMAIL_SEND_ENDPOINT = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

async function postToGmailSendApi(accessToken: string, raw: string): Promise<Response> {
  return fetch(GMAIL_SEND_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });
}

export async function sendHelplineEmailViaGmail(
  payload: HelplineEmailPayload
): Promise<{ messageId: string; sentFrom: string }> {
  const currentUser = await getCurrentSupabaseUser();
  const accountEmail = sanitizeEmailHeaderValue(
    payload.fromEmail || currentUser?.email || '',
    120
  );
  if (!accountEmail) {
    throw new Error('Please sign in with your Gmail account first to send a helpline message.');
  }
  if (!currentUser) {
    throw new Error('Direct Gmail sending requires an active Gmail login session.');
  }

  const raw = buildHelplineRawMimeMessage({
    ...payload,
    to: HELPLINE_EMAIL,
    fromEmail: accountEmail,
  });

  let accessToken = getCachedGmailAccessToken();
  if (!accessToken) {
    accessToken = await acquireGmailSendAccessToken();
  }

  let res = await postToGmailSendApi(accessToken, raw);

  if (res.status === 401 || res.status === 403) {
    setCachedGmailAccessToken(null);
    accessToken = await acquireGmailSendAccessToken();
    res = await postToGmailSendApi(accessToken, raw);
  }

  const data = (await res.json().catch(() => null)) as {
    id?: string;
    error?: { message?: string };
  } | null;

  if (!res.ok || !data?.id) {
    const detail = data?.error?.message || `Gmail send failed (${res.status})`;
    throw new Error(detail);
  }

  return {
    messageId: data.id,
    sentFrom: accountEmail,
  };
}
