import { expect, it } from 'vitest';
import { imageDirsFor } from '../src/index';

it('picture folders lie next to config, or in a folder of another name', () => {
  expect(imageDirsFor('/opt/homepage/config')).toEqual({ icons: '/opt/homepage/icons', images: '/opt/homepage/images' });
  expect(imageDirsFor('/opt/homepage/config/')).toEqual({ icons: '/opt/homepage/icons', images: '/opt/homepage/images' });
  expect(imageDirsFor('/opt/homepage/')).toEqual({ icons: '/opt/homepage/icons', images: '/opt/homepage/images' });
  expect(imageDirsFor('/config')).toEqual({ icons: '/icons', images: '/images' });
});
