import { describe, expect, it } from 'vitest';
import {
  ProfileError, cleanActivityExtras, cleanHours, cleanList, cleanPhone, cleanUrl, cleanVenueProfile, readImageInfo,
} from '../src/lib/venueProfile.js';

const week = (d: object) => Array.from({ length: 7 }, () => ({ ...d }));

describe('venue profile', () => {
  it('returns only the fields that were sent', () => {
    expect(cleanVenueProfile({ about: '  Best PS5 lounge  ' })).toEqual({ about: 'Best PS5 lounge' });
    expect(cleanVenueProfile({})).toEqual({});
  });

  it('clears a field with an empty value', () => {
    expect(cleanVenueProfile({ phone: '', about: '   ', mapUrl: null })).toEqual({ phone: null, about: null, mapUrl: null });
  });

  it('cleans phone numbers; WhatsApp gets India’s code when it has none', () => {
    expect(cleanPhone('98765 43210', 'phone')).toBe('9876543210');
    expect(cleanPhone('+91 98765-43210', 'phone')).toBe('+919876543210');
    expect(cleanPhone('98765 43210', 'whatsapp')).toBe('919876543210');
    expect(cleanPhone('098765 43210', 'whatsapp')).toBe('919876543210');
    expect(cleanPhone('+44 7700 900123', 'whatsapp')).toBe('447700900123');
    expect(() => cleanPhone('12345', 'phone')).toThrow(ProfileError);
  });

  it('accepts web links only, and upgrades to https', () => {
    expect(cleanUrl('maps.app.goo.gl/abc', 'mapUrl', 'Map link')).toBe('https://maps.app.goo.gl/abc');
    expect(cleanUrl('http://maps.google.com/?q=x', 'mapUrl', 'Map link')).toBe('https://maps.google.com/?q=x');
    expect(() => cleanUrl('javascript:alert(1)', 'mapUrl', 'Map link')).toThrow(ProfileError);
  });

  it('turns an Instagram link or @handle into a handle', () => {
    expect(cleanVenueProfile({ instagram: '@a3.house' }).instagram).toBe('a3.house');
    expect(cleanVenueProfile({ instagram: 'https://www.instagram.com/a3_house/?hl=en' }).instagram).toBe('a3_house');
    expect(() => cleanVenueProfile({ instagram: 'not a handle!' })).toThrow(ProfileError);
  });

  it('checks opening hours: seven days, valid times unless closed', () => {
    expect(cleanHours(week({ closed: false, open: '11:00', close: '02:00' }))[0]).toEqual({ closed: false, open: '11:00', close: '02:00' });
    expect(cleanHours(week({ closed: true }))[6]).toEqual({ closed: true, open: '11:00', close: '23:00' });
    expect(() => cleanHours(week({ closed: false, open: '25:00', close: '23:00' }))).toThrow(/Monday/);
    expect(() => cleanHours([{ closed: true }])).toThrow(ProfileError);
    expect(cleanHours(null)).toBeNull();
  });

  it('cleans lists: trims, drops blanks and duplicates, accepts one item per line', () => {
    expect(cleanList(['AC', ' ac ', '', 'Free  WiFi'], 5, 20, 'amenities', 'Amenities')).toEqual(['AC', 'Free WiFi']);
    expect(cleanList('No smoking\n\nOutside food not allowed', 5, 50, 'rules', 'Rules')).toEqual(['No smoking', 'Outside food not allowed']);
    expect(() => cleanList(['a', 'b', 'c'], 2, 20, 'amenities', 'Amenities')).toThrow(/at most 2/);
  });

  it('needs an answer for every question', () => {
    expect(cleanVenueProfile({ faq: [{ q: 'Parking?', a: 'Yes, free.' }, { q: '', a: '' }] }).faq).toEqual([{ q: 'Parking?', a: 'Yes, free.' }]);
    expect(() => cleanVenueProfile({ faq: [{ q: 'Parking?', a: '' }] })).toThrow(/answer/);
  });

  it('cleans activity specs and games', () => {
    expect(cleanActivityExtras({ features: ['RTX 4060', 'RTX 4060'], games: 'Valorant\nGTA V' })).toEqual({
      features: ['RTX 4060'], games: ['Valorant', 'GTA V'],
    });
    expect(cleanActivityExtras({ name: 'x' })).toEqual({});
  });
});

describe('photo bytes', () => {
  const png = (w: number, h: number) => {
    const b = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
    b.writeUInt32BE(13, 8);
    b.write('IHDR', 12, 'ascii');
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b;
  };
  const jpeg = (w: number, h: number) =>
    Buffer.from([
      0xff, 0xd8, // SOI
      0xff, 0xe0, 0x00, 0x10, ...Buffer.from('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0, // APP0 (16 bytes)
      0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, // SOF0
      0xff, 0xd9,
    ]);
  const webpVp8x = (w: number, h: number) => {
    const b = Buffer.alloc(30);
    b.write('RIFF', 0, 'ascii');
    b.write('WEBP', 8, 'ascii');
    b.write('VP8X', 12, 'ascii');
    b.writeUIntLE(w - 1, 24, 3);
    b.writeUIntLE(h - 1, 27, 3);
    return b;
  };

  it('reads type and size from the bytes', () => {
    expect(readImageInfo(png(1600, 900))).toEqual({ mime: 'image/png', width: 1600, height: 900 });
    expect(readImageInfo(jpeg(1200, 800))).toEqual({ mime: 'image/jpeg', width: 1200, height: 800 });
    expect(readImageInfo(webpVp8x(640, 480))).toEqual({ mime: 'image/webp', width: 640, height: 480 });
  });

  it('refuses anything else, whatever it is called', () => {
    expect(readImageInfo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'))).toBeNull();
    expect(readImageInfo(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(readImageInfo(Buffer.from('GIF89a' + '\0'.repeat(30)))).toBeNull();
    expect(readImageInfo(png(0, 10))).toBeNull();
  });
});
