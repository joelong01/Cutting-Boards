import { describe, expect, it } from 'vitest';
import { crc32, zipOf } from './zip';

describe('a zip of text files', () => {
  it('works out the check sum every unzipper expects', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it('holds each file whole under its name, with a directory at the end that finds them', () => {
    const files = [{ name: 'Board - pockets.svg', text: '<svg>é</svg>\n' }, { name: 'Board - Padauk pieces.svg', text: '<svg/>' }, { name: 'Board - inlay pieces.csv', text: 'a,b\n1,2\n' }];
    const zip = zipOf(files);
    const view = new DataView(zip.buffer), text = new TextDecoder();
    // The end record: how many files, and where the directory starts.
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(3);
    let at = view.getUint32(end + 16, true);
    expect(at + view.getUint32(end + 12, true)).toBe(end);
    const read = files.map(() => {
      expect(view.getUint32(at, true)).toBe(0x02014b50);
      const size = view.getUint32(at + 24, true), nameLength = view.getUint16(at + 28, true), local = view.getUint32(at + 42, true);
      const name = text.decode(zip.subarray(at + 46, at + 46 + nameLength));
      // The file itself, found from the directory: its own header, its name again, then its bytes as they are.
      expect(view.getUint32(local, true)).toBe(0x04034b50);
      expect(view.getUint16(local + 8, true)).toBe(0);
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = zip.subarray(start, start + size);
      expect(view.getUint32(local + 14, true)).toBe(crc32(data));
      at += 46 + nameLength;
      return { name, text: text.decode(data) };
    });
    expect(read).toEqual(files);
    // The same files always make the same archive.
    expect(zipOf(files)).toEqual(zip);
  });
});
