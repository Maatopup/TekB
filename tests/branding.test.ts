import assert from 'node:assert/strict';
import test from 'node:test';
import { brandEmailFrom, renameBrandInSettings, renameBrandText } from '../src/lib/branding';

test('renaming the brand updates editable settings copy', () => {
  const updated = renameBrandInSettings(
    {
      seo: { title: 'TekB — Buy data', description: 'The TekB wallet' },
      whatsapp: { welcome: 'Welcome to TekB 👋' },
      storefront: { heroTitle: 'TekB deals' },
      fees: { minFunding: 10000 },
    },
    'TekB',
    'SwiftLink',
  );

  assert.equal(updated?.seo?.title, 'SwiftLink — Buy data');
  assert.equal(updated?.seo?.description, 'The SwiftLink wallet');
  assert.equal(updated?.whatsapp?.welcome, 'Welcome to SwiftLink 👋');
  assert.equal(updated?.storefront?.heroTitle, 'SwiftLink deals');
  assert.equal(updated?.fees?.minFunding, 10000);
});

test('renaming leaves settings untouched when the name did not change', () => {
  const settings = { seo: { title: 'TekB — Buy data' } };
  assert.equal(renameBrandInSettings(settings, 'TekB', 'TekB'), settings);
});

test('brand text replacement only touches the exact old name', () => {
  assert.equal(renameBrandText('Welcome to TekB', 'TekB', 'SwiftLink'), 'Welcome to SwiftLink');
  assert.equal(renameBrandText('TekB Hub is a provider', 'TekB', 'SwiftLink'), 'SwiftLink Hub is a provider');
  assert.equal(renameBrandText(null, 'TekB', 'SwiftLink'), null);
});

test('email sender name follows the current brand but keeps the address', () => {
  assert.equal(
    brandEmailFrom('BrandCheck', 'TekB <no-reply@tekb.ng>'),
    '"BrandCheck" <no-reply@tekb.ng>',
  );
  assert.equal(
    brandEmailFrom('BrandCheck', 'no-reply@tekb.ng'),
    '"BrandCheck" <no-reply@tekb.ng>',
  );
});
