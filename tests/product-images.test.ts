import test from 'node:test';
import assert from 'node:assert/strict';
import { detectImage } from '../src/lib/images';
import { storefrontItemSchema } from '../src/lib/validation';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const webp = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
]);

test('product image detection accepts browser-safe formats from magic bytes', () => {
  assert.equal(detectImage(png)?.mime, 'image/png');
  assert.equal(detectImage(jpeg)?.mime, 'image/jpeg');
  assert.equal(detectImage(webp)?.mime, 'image/webp');
});

test('product image detection rejects SVG, GIF and non-images', () => {
  assert.equal(detectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')), null);
  assert.equal(detectImage(Buffer.from('GIF89a')), null);
  assert.equal(detectImage(Buffer.from('not an image')), null);
});

test('storefront items accept uploaded product image paths and external URLs', () => {
  const base = { title: '2GB data', price: 90000 };
  assert.equal(
    storefrontItemSchema.safeParse({
      ...base,
      imageUrl: '/api/storefront/images/0db2d5ee-0dea-4a42-b967-f3d98fafdb5b?v=1798127362422',
    }).success,
    true,
  );
  assert.equal(
    storefrontItemSchema.safeParse({ ...base, imageUrl: 'https://cdn.example.com/product.jpg' }).success,
    true,
  );
  assert.equal(storefrontItemSchema.safeParse({ ...base, imageUrl: '' }).success, true);
  assert.equal(
    storefrontItemSchema.safeParse({ ...base, imageUrl: 'javascript:alert(1)' }).success,
    false,
  );
  assert.equal(
    storefrontItemSchema.safeParse({ ...base, imageUrl: '/api/storefront/images/../secret' }).success,
    false,
  );
});
