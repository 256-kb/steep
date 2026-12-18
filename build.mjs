import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = '/home/antigravity/alpine-steep';
const modules = [
  'src/math.js',
  'src/shaders.js',
  'src/meshes.js',
  'src/assets.js',
  'src/skier.js',
  'src/terrain.js',
  'src/physics.js',
  'src/audio.js',
  'src/net.js',
  'src/account.js',
  'src/voice.js',
  'src/social.js',
  'src/shop.js',
  'src/bots.js',
  'src/game.js'
];

const template = fs.readFileSync(path.join(root, 'template.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const jsBundle = modules
  .map((rel) => `// === ${rel} ===\n` + fs.readFileSync(path.join(root, rel), 'utf8'))
  .join('\n\n');

const wrappedJs = `'use strict';\n(() => {\n${jsBundle}\n})();\n`;

// Syntax check the assembled JS bundle using Node VM
new vm.Script(wrappedJs, { filename: 'alpine-steep-bundle.js' });

const html = template
  .replace('/* __STYLES__ */', () => css)
  .replace('/* __BUNDLE__ */', () => wrappedJs);

const outPath = path.join(root, 'index.html');
fs.writeFileSync(outPath, html, 'utf8');

const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`Built ${outPath} successfully (${sizeKb} KiB, 100% serverless offline bundle).`);
