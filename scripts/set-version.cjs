#!/usr/bin/env node
/*
 * Set the app version everywhere it appears: node scripts/set-version.cjs 1.2.0
 * (manifest.json, package.json, and the Studio/guide pages' version tag + ?v= on their files,
 * which is what makes visitors of the hosted Studio get the new files right away).
 */
const fs = require('node:fs');
const path = require('node:path');
const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v || '')) {
  console.error('Usage: node scripts/set-version.cjs 1.2.0');
  process.exit(1);
}
const root = path.resolve(__dirname, '..');
for (const f of ['extension/manifest.json', 'package.json']) {
  const p = path.join(root, f);
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  j.version = v;
  fs.writeFileSync(p, `${JSON.stringify(j, null, 2)}\n`);
}
for (const page of ['extension/studio/studio.html', 'extension/guide/guide.html']) {
  const html = path.join(root, page);
  let s = fs.readFileSync(html, 'utf8');
  s = s.replace(/(<meta name="ebvc-version" content=")[^"]*(")/, `$1${v}$2`);
  s = s.replace(/((?:src|href)="[^"?]+\.(?:js|css|png))(?:\?v=[^"]*)?"/g, `$1?v=${v}"`);
  fs.writeFileSync(html, s);
}
console.log(`Version set to ${v}`);
