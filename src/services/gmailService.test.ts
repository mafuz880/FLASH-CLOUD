import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HELPLINE_EMAIL,
  buildHelplineRawMimeMessage,
  encodeUtf8ToBase64Url,
  sanitizeEmailHeaderValue,
} from '../utils/gmailMime';

function decodeBase64Url(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

test('sanitizeEmailHeaderValue strips CRLF and control characters to prevent header injection', () => {
  const injected = "User\r\nBcc: evil@example.com\nX-Test: 1";
  const cleaned = sanitizeEmailHeaderValue(injected);
  assert.equal(cleaned.includes('\r'), false);
  assert.equal(cleaned.includes('\n'), false);
  assert.equal(cleaned, 'User Bcc: evil@example.com X-Test: 1');
});

test('encodeUtf8ToBase64Url handles Unicode and Bengali text cleanly', () => {
  const sample = 'Flash Cloud সাহায্য — বাংলা মেসেজ';
  const encoded = encodeUtf8ToBase64Url(sample);
  assert.equal(/[+/=]/.test(encoded), false);
  assert.equal(decodeBase64Url(encoded), sample);
});

test('buildHelplineRawMimeMessage targets mail.flashcloud@gmail.com from user Gmail with account metadata', () => {
  const raw = buildHelplineRawMimeMessage({
    fromEmail: 'user.account@gmail.com',
    fromName: 'Hunter Flash',
    phone: '01780876114',
    subject: 'Upload help',
    message: 'Amar file upload hocche na',
  });

  const decoded = decodeBase64Url(raw);
  assert.match(decoded, new RegExp(`^To: ${HELPLINE_EMAIL}\\r\\n`, 'm'));
  assert.match(decoded, /^From: "Hunter Flash" <user\.account@gmail\.com>\r\n/m);
  assert.match(decoded, /^Subject: Upload help\r\n/m);
  assert.ok(decoded.includes('Amar file upload hocche na'));
  assert.ok(decoded.includes('Account Gmail: user.account@gmail.com'));
  assert.ok(decoded.includes('Username: Hunter Flash'));
  assert.ok(decoded.includes('Phone: 01780876114'));
});
