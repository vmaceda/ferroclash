import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const releaseDir = path.resolve('release');
fs.mkdirSync(releaseDir, { recursive: true });

// Find highest existing vMAJOR.MINOR.PATCH across release zips
let maxMajor = 1;
let maxMinor = 0;
let maxPatch = -1;

for (const name of fs.readdirSync(releaseDir)) {
  const m = name.match(/^ferroclash-(?:itch|crazygames)-v(\d+)\.(\d+)\.(\d+)\.zip$/i);
  if (!m) continue;
  const maj = Number(m[1]);
  const min = Number(m[2]);
  const pat = Number(m[3]);
  if (
    maj > maxMajor ||
    (maj === maxMajor && min > maxMinor) ||
    (maj === maxMajor && min === maxMinor && pat > maxPatch)
  ) {
    maxMajor = maj;
    maxMinor = min;
    maxPatch = pat;
  }
}

const nextVersion = `v${maxMajor}.${maxMinor}.${maxPatch + 1}`;
console.log(`Building & packaging Ferroclash ${nextVersion}...`);

execSync('npm run build', { stdio: 'inherit' });

const stageDir = path.join(releaseDir, '_stage');
fs.rmSync(stageDir, { recursive: true, force: true });
fs.cpSync(path.resolve('dist'), stageDir, { recursive: true });

for (const entry of fs.readdirSync(stageDir)) {
  if (entry.endsWith('-preview.html')) {
    fs.rmSync(path.join(stageDir, entry), { force: true });
  }
}

const itchZip = path.join(releaseDir, `ferroclash-itch-${nextVersion}.zip`);
const cgZip = path.join(releaseDir, `ferroclash-crazygames-${nextVersion}.zip`);

if (process.platform === 'win32') {
  // Explicitly write POSIX forward-slash ('/') zip entry names so Linux/CDN hosts (itch.io, CrazyGames) extract subdirectories properly
  const psScript = `
Add-Type -AssemblyName System.IO.Compression;
Add-Type -AssemblyName System.IO.Compression.FileSystem;
$root = (Resolve-Path '${stageDir.replace(/'/g, "''")}').Path;
$zipPath = '${itchZip.replace(/'/g, "''")}';
if (Test-Path $zipPath) { Remove-Item -Force $zipPath };
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create);
try {
  Get-ChildItem -Path $root -Recurse -File | ForEach-Object {
    $rel = $_.FullName.Substring($root.Length).TrimStart('\\', '/').Replace('\\', '/');
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null;
  }
} finally {
  $zip.Dispose();
}
`;
  const psFile = path.join(releaseDir, '_zip_build.ps1');
  fs.writeFileSync(psFile, psScript, 'utf8');
  try {
    execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${psFile}"`, { stdio: 'inherit' });
  } finally {
    fs.rmSync(psFile, { force: true });
  }
} else {
  execSync(`cd "${stageDir}" && zip -r "${itchZip}" .`, { stdio: 'inherit' });
}

fs.copyFileSync(itchZip, cgZip);
fs.rmSync(stageDir, { recursive: true, force: true });

const itchSize = fs.statSync(itchZip).size;
console.log(`Created ${path.basename(itchZip)} (${itchSize} bytes)`);
console.log(`Created ${path.basename(cgZip)} (${itchSize} bytes)`);
