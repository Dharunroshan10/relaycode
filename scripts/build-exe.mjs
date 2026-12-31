import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('build-exe');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const bundlePath = path.join(outDir, 'relaycode.cjs');
const blobPath = path.join(outDir, 'sea-prep.blob');
const seaConfigPath = path.join(outDir, 'sea-config.json');
const exePath = path.join(outDir, 'RelayCode-Windows.exe');

console.log('[1/4] Bundling dist/index.js with esbuild...');
execSync(
  `npx --yes esbuild dist/index.js --bundle --platform=node --format=cjs --target=node24 --outfile="${bundlePath}"`,
  { stdio: 'inherit' },
);

console.log('[2/4] Generating Node SEA blob...');
fs.writeFileSync(
  seaConfigPath,
  JSON.stringify(
    {
      main: bundlePath,
      output: blobPath,
      disableExperimentalSEAWarning: true,
      useSnapshot: false,
      useCodeCache: false,
    },
    null,
    2,
  ),
  'utf8',
);
execFileSync(process.execPath, ['--experimental-sea-config', seaConfigPath], { stdio: 'inherit' });

console.log('[3/4] Copying Node runtime and injecting SEA blob with postject...');
fs.copyFileSync(process.execPath, exePath);
execSync(
  `npx --yes postject "${exePath}" NODE_SEA_BLOB "${blobPath}" --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`,
  { stdio: 'inherit' },
);

console.log('[4/4] Verifying standalone executable...');
const ver = execFileSync(exePath, ['--version'], { encoding: 'utf8', windowsHide: true }).trim();
const sizeMb = (fs.statSync(exePath).size / (1024 * 1024)).toFixed(1);
console.log(`SUCCESS: ${exePath} (${sizeMb} MB) --version => ${ver}`);
