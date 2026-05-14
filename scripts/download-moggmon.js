#!/usr/bin/env node
// Run once: node scripts/download-moggmon.js
// Downloads sprite PNGs + JSON atlases for the mapped unit archetypes.

import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const BASE = 'https://raw.githubusercontent.com/nicoduclare/moggmon-assets/main/assets/sprites/gen1';
const OUT = path.join(__dirname, '..', 'public', 'assets', 'moggmon');

// All moggmon IDs we need (see moggmon-loader.ts for archetype mapping)
const IDS = [
  '001','002','003','004','005','006','007','008','009','010',
  '011','012','013','014','015','016','017','018','019','020',
  '021','022','023','024','025','026','027','028','029','030',
  '031','032','033','034','035',
];

function download(url, dest) {
  return new Promise((resolve, reject) => {
    if (fs.existsSync(dest)) { console.log(`  skip ${path.basename(dest)}`); resolve(); return; }
    const file = fs.createWriteStream(dest);
    https.get(url, res => {
      if (res.statusCode === 302 || res.statusCode === 301) {
        file.close();
        fs.unlinkSync(dest);
        download(res.headers.location, dest).then(resolve).catch(reject);
        return;
      }
      if (res.statusCode !== 200) {
        file.close();
        fs.unlinkSync(dest);
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }
      res.pipe(file);
      file.on('finish', () => { file.close(); resolve(); });
    }).on('error', err => { fs.unlinkSync(dest); reject(err); });
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const id of IDS) {
    console.log(`Downloading ${id}...`);
    await download(`${BASE}/${id}.png`, path.join(OUT, `${id}.png`));
    await download(`${BASE}/${id}.json`, path.join(OUT, `${id}.json`));
  }
  console.log('Done! All moggmon sprites downloaded to public/assets/moggmon/');
}

main().catch(err => { console.error(err); process.exit(1); });
