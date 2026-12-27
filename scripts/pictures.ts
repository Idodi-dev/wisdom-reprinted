import { existsSync, readdirSync, statSync } from 'node:fs';
import sharp from 'sharp';

// Makes the files each picture needs: a half-size copy for story pictures, and a lighter AVIF copy of everything.
// Older browsers and link previews still use the JPEG. Only new or changed pictures are worked on.
const stale = (from: string, to: string) => !existsSync(to) || statSync(to).mtimeMs < statSync(from).mtimeMs;
const photos = (folder: string) => readdirSync(folder).filter((name) => name.endsWith('.jpg')).map((name) => `${folder}/${name.slice(0, -4)}`);

for (const name of photos('public/pictures').filter((each) => !each.endsWith('-small'))) {
  if (stale(`${name}.jpg`, `${name}-small.jpg`)) await sharp(`${name}.jpg`).resize(800, 450, { fit: 'cover' }).jpeg({ quality: 78, mozjpeg: true }).toFile(`${name}-small.jpg`);
}
let made = 0;
for (const [folder, quality] of [['public/pictures', 50], ['public/portraits', 55]] as const) {
  for (const name of photos(folder)) {
    if (!stale(`${name}.jpg`, `${name}.avif`)) continue;
    await sharp(`${name}.jpg`).avif({ quality, effort: 4 }).toFile(`${name}.avif`);
    made++;
  }
}
console.log(made ? `Made ${made} lighter copies.` : 'Every picture already has its lighter copy.');
