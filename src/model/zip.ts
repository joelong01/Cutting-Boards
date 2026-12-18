/** A file to go in an archive: its name there and its text. */
export interface ZipEntry { name: string; text: string }

/** The check sum a zip keeps of each file: CRC-32, as every unzipper works it out. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Text files gathered into one zip archive, so that a browser hands over several files as one
 * download. The files are stored as they are, not squeezed: they are small, and nothing is needed
 * to write them but this. Names are UTF-8, and every file carries the same date, the first a zip
 * can hold, so the same files always make the same archive.
 */
export function zipOf(files: ZipEntry[]): Uint8Array {
  const utf8 = new TextEncoder();
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let at = 0;
  /** A header: its fields, each a value and how many bytes it takes, low byte first. */
  const header = (fields: [number, 2 | 4][], tail: Uint8Array): Uint8Array => {
    const out = new Uint8Array(fields.reduce((n, [, size]) => n + size, 0) + tail.length);
    const view = new DataView(out.buffer);
    let i = 0;
    for (const [value, size] of fields) {
      if (size === 2) view.setUint16(i, value, true);
      else view.setUint32(i, value, true);
      i += size;
    }
    out.set(tail, i);
    return out;
  };
  for (const f of files) {
    const name = utf8.encode(f.name), data = utf8.encode(f.text), crc = crc32(data);
    // Version 2.0, names in UTF-8 (bit 11), stored, midnight on 1 January 1980.
    const common: [number, 2 | 4][] = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [0x21, 2], [crc, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    const local = header([[0x04034b50, 4], ...common], name);
    central.push(header([[0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]], name));
    parts.push(local, data);
    at += local.length + data.length;
  }
  const size = central.reduce((n, c) => n + c.length, 0);
  const end = header([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2]], new Uint8Array(0));
  const out = new Uint8Array(at + size + end.length);
  let i = 0;
  for (const p of [...parts, ...central, end]) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}
