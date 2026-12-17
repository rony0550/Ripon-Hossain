import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const nextDir = path.join(rootDir, '.next');
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');

function copyRecursiveSync(src, dest) {
  if (!fs.existsSync(src)) return;
  const stats = fs.statSync(src);
  if (stats.isDirectory()) {
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest, { recursive: true });
    }
    const entries = fs.readdirSync(src);
    for (const entry of entries) {
      copyRecursiveSync(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    const parent = path.dirname(dest);
    if (!fs.existsSync(parent)) {
      fs.mkdirSync(parent, { recursive: true });
    }
    fs.copyFileSync(src, dest);
  }
}

try {
  console.log('[prepare-dist] Preparing ./dist artifacts for publishing platform...');

  if (!fs.existsSync(distDir)) {
    fs.mkdirSync(distDir, { recursive: true });
  }

  // 1. Copy .next contents to dist
  if (fs.existsSync(nextDir)) {
    copyRecursiveSync(nextDir, distDir);
    console.log('[prepare-dist] Copied .next/ to dist/');
  }

  // 2. Ensure dist/_next/static and dist/static are available
  const nextStaticDir = path.join(nextDir, 'static');
  if (fs.existsSync(nextStaticDir)) {
    const distNextStaticDir = path.join(distDir, '_next', 'static');
    const distStaticDir = path.join(distDir, 'static');
    copyRecursiveSync(nextStaticDir, distNextStaticDir);
    copyRecursiveSync(nextStaticDir, distStaticDir);
    console.log('[prepare-dist] Mirrored Next.js static chunks to dist/_next/static');
  }

  // 3. Copy public folder files if present
  if (fs.existsSync(publicDir)) {
    copyRecursiveSync(publicDir, distDir);
    console.log('[prepare-dist] Copied public/ assets to dist/');
  }

  // 4. Ensure index.html exists in dist
  const candidates = [
    path.join(nextDir, 'server', 'app', 'index.html'),
    path.join(nextDir, 'server', 'pages', 'index.html'),
    path.join(rootDir, 'index.html')
  ];

  let foundHtml = false;
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      fs.copyFileSync(candidate, path.join(distDir, 'index.html'));
      console.log(`[prepare-dist] Copied ${candidate} -> dist/index.html`);
      foundHtml = true;
      break;
    }
  }

  if (!foundHtml && !fs.existsSync(path.join(distDir, 'index.html'))) {
    // Generate standard HTML wrapper if Next.js rendered dynamically
    const fallbackHtml = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>WaFlow — WhatsApp AI Agent Studio</title>
    <meta name="description" content="White-label WhatsApp AI Agent Studio and Inbox Platform" />
  </head>
  <body>
    <div id="__next"></div>
  </body>
</html>`;
    fs.writeFileSync(path.join(distDir, 'index.html'), fallbackHtml, 'utf-8');
    console.log('[prepare-dist] Created default dist/index.html');
  }

  const filesInDist = fs.readdirSync(distDir);
  console.log(`[prepare-dist] Complete! Total items in dist/: ${filesInDist.length}`);
} catch (error) {
  console.error('[prepare-dist] Error preparing dist artifacts:', error);
  process.exit(1);
}
