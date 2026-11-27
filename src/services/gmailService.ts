import {
  acquireGmailSendAccessToken,
  auth,
  getCachedGmailAccessToken,
  setCachedGmailAccessToken,
} from '../firebase';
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

function mapGmailPopupError(err: unknown, accountEmail: string): Error {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code || '');
    if (code === 'auth/popup-closed-by-user') {
      return new Error('Gmail permission popup was closed. Please allow Gmail send access to send your message.');
    }
    if (code === 'auth/popup-blocked') {
      return new Error('Popup was blocked by the browser. Allow popups for this site and try again.');
    }
    if (code === 'auth/user-mismatch') {
      return new Error(`Please select your account Gmail (${accountEmail}) in the popup to send this email.`);
    }
  }
  return err instanceof Error ? err : new Error('Failed to send helpline email.');
}

export async function sendHelplineEmailViaGmail(
  payload: HelplineEmailPayload
): Promise<{ messageId: string; sentFrom: string }> {
  const accountEmail = sanitizeEmailHeaderValue(
    payload.fromEmail || auth.currentUser?.email || '',
    120
  );
  if (!accountEmail) {
    throw new Error('Please sign in with your Gmail account first to send a helpline message.');
  }
  if (!auth.currentUser) {
    throw new Error('Direct Gmail sending requires an active Gmail login session.');
  }

  const raw = buildHelplineRawMimeMessage({
    ...payload,
    to: HELPLINE_EMAIL,
    fromEmail: accountEmail,
  });

  let accessToken = getCachedGmailAccessToken();
  if (!accessToken) {
    try {
      accessToken = await acquireGmailSendAccessToken(accountEmail);
    } catch (err) {
      throw mapGmailPopupError(err, accountEmail);
    }
  }

  let res = await postToGmailSendApi(accessToken, raw);

  if (res.status === 401 || res.status === 403) {
    setCachedGmailAccessToken(null);
    try {
      accessToken = await acquireGmailSendAccessToken(accountEmail);
    } catch (err) {
      throw mapGmailPopupError(err, accountEmail);
    }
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
