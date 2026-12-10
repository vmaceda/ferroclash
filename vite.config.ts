import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

let buildNumber = process.env.GITHUB_RUN_NUMBER || 'dev';
let buildSha = 'local';
try {
  buildNumber = execSync('git rev-list --count HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim() || buildNumber;
} catch {
  // fallback
}
try {
  buildSha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim() || buildSha;
} catch {
  // fallback
}

let appVersion = '1.0.0';
try {
  const pkg = JSON.parse(readFileSync('./package.json', 'utf8')) as { version?: string };
  if (pkg.version) appVersion = pkg.version;
} catch {
  // fallback
}

const buildDate = new Date().toISOString().slice(0, 10);

export default defineConfig({
  base: './',
  define: {
    __BUILD_NUMBER__: JSON.stringify(buildNumber),
    __BUILD_SHA__: JSON.stringify(buildSha),
    __BUILD_DATE__: JSON.stringify(buildDate),
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  server: {
    host: true,
    port: 5173,
  },
});
