export const HELPLINE_EMAIL = 'mail.flashcloud@gmail.com';

export interface HelplineEmailPayload {
  to?: string;
  fromEmail: string;
  fromName?: string;
  phone?: string;
  subject: string;
  message: string;
}

export function sanitizeEmailHeaderValue(raw: string, maxLength = 200): string {
  return (raw || '').replace(/[\r\n\0]+/g, ' ').trim().slice(0, maxLength);
}

export function encodeUtf8ToBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function encodeRfc2047Subject(subject: string): string {
  const clean = sanitizeEmailHeaderValue(subject, 180) || 'Flash Cloud Helpline Support';
  if (/^[\x20-\x7E]+$/.test(clean)) {
    return clean;
  }
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

export function buildHelplineRawMimeMessage(payload: HelplineEmailPayload): string {
  const toAddress = sanitizeEmailHeaderValue(payload.to || HELPLINE_EMAIL, 120) || HELPLINE_EMAIL;
  const fromEmail = sanitizeEmailHeaderValue(payload.fromEmail, 120);
  const fromName = sanitizeEmailHeaderValue(payload.fromName || '', 80);
  const phone = sanitizeEmailHeaderValue(payload.phone || '', 40);
  const subjectHeader = encodeRfc2047Subject(payload.subject);
  const cleanMessage = (payload.message || '').replace(/\r\n/g, '\n').trim();

  const headers: string[] = [
    `To: ${toAddress}`,
    ...(fromEmail
      ? [`From: ${fromName ? `"${fromName.replace(/"/g, '')}" <${fromEmail}>` : fromEmail}`]
      : []),
    `Subject: ${subjectHeader}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
  ];

  const accountLines = [
    '---',
    'Sent via Flash Cloud Helpline',
    ...(fromName ? [`Username: ${fromName}`] : []),
    ...(fromEmail ? [`Account Gmail: ${fromEmail}`] : []),
    ...(phone ? [`Phone: ${phone}`] : []),
  ];

  const body = `${cleanMessage}\n\n${accountLines.join('\n')}`;
  const rawMime = `${headers.join('\r\n')}\r\n\r\n${body}`;
  return encodeUtf8ToBase64Url(rawMime);
}
