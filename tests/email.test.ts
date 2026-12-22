import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBrevoPayload, escapeHtml, renderBrandEmail } from '../src/lib/email';
import type { Tenant } from '../src/lib/types';

const tenant = {
  id: 'tn_test',
  slug: 'tekb',
  name: 'TekB <script>alert(1)</script>',
  tagline: 'Instant VTU services',
  primaryColor: '#0F766E',
  supportEmail: 'support@tekb.ng',
  supportPhone: '08031234567',
  address: 'Kano, Nigeria',
  settingsJson: { supportHours: 'Mon–Sat, 8am – 8pm WAT' },
} as unknown as Tenant;

test('renders a branded, escaped transactional email', () => {
  const html = renderBrandEmail({
    tenant,
    event: 'transaction.success',
    title: 'Transaction successful ✅',
    body: 'Your data plan was delivered.\n\nReference: TXN-DEMO-1234',
    metadata: {
      service: 'DATA',
      recipient: '08031234567',
      amountKobo: 50000,
      reference: 'TXN-DEMO-1234',
      outcome: 'SUCCESS',
    },
    cta: { label: 'View transaction', url: 'https://example.com/dashboard/transactions/TXN-DEMO-1234' },
    recipientName: 'Ada',
  });

  assert.match(html, /Transaction successful/);
  assert.match(html, /TXN-DEMO-1234/);
  assert.match(html, /₦500/);
  assert.match(html, /support@tekb\.ng/);
  assert.match(html, /Kano, Nigeria/);
  assert.match(html, /https:\/\/example\.com\/dashboard\/transactions\/TXN-DEMO-1234/);
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('escapes HTML and builds a Brevo API payload', () => {
  assert.equal(escapeHtml('<b>"x"</b>'), '&lt;b&gt;&quot;x&quot;&lt;/b&gt;');

  const payload = buildBrevoPayload({
    senderName: 'TekB',
    senderEmail: 'no-reply@tekb.ng',
    to: 'demo@tekb.ng',
    toName: 'Adaeze Okafor',
    subject: 'TekB: Transaction successful',
    html: '<p>Hello</p>',
    text: 'Hello',
    replyTo: 'support@tekb.ng',
    tags: ['tekb', 'transaction.success'],
  });

  assert.deepEqual(payload.sender, { name: 'TekB', email: 'no-reply@tekb.ng' });
  assert.deepEqual(payload.to, [{ email: 'demo@tekb.ng', name: 'Adaeze Okafor' }]);
  assert.equal(payload.htmlContent, '<p>Hello</p>');
  assert.deepEqual(payload.replyTo, { email: 'support@tekb.ng' });
  assert.deepEqual(payload.tags, ['tekb', 'transaction.success']);
});
