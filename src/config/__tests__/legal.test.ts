import { isPlaceholderUrl } from '../legal';

describe('legal URLs', () => {
  it('treats a hosted https URL as published', () => {
    expect(isPlaceholderUrl('https://mytechvalet.net/privacy-policy')).toBe(false);
    expect(isPlaceholderUrl('https://mytechvalet.net/terms')).toBe(false);
  });

  it('treats example.com and non-https URLs as unpublished', () => {
    expect(isPlaceholderUrl('https://example.com/privacy')).toBe(true);
    expect(isPlaceholderUrl('http://mytechvalet.net/privacy-policy')).toBe(true);
    expect(isPlaceholderUrl('')).toBe(true);
  });
});
