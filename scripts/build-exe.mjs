import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as ResEdit from 'resedit';

const outDir = path.resolve('build-exe');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const bundlePath = path.join(outDir, 'relaycode.cjs');
const blobPath = path.join(outDir, 'sea-prep.blob');
const seaConfigPath = path.join(outDir, 'sea-config.json');
const icoPath = path.join(outDir, 'relaycode.ico');
const exePath = path.join(outDir, 'RelayCode-Windows.exe');

const pkgJson = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
const appVersion = pkgJson.version ?? '0.1.0';
const verParts = appVersion
  .split(/[.-]/)
  .slice(0, 3)
  .map((n) => (Number.isInteger(Number(n)) ? Number(n) : 0));
const [vMaj = 0, vMin = 1, vPatch = 0] = verParts;

function runBin(binPath, args) {
  execFileSync(binPath, args, { stdio: 'inherit', windowsHide: true });
}

function generateRelaycodeIco(targetIcoPath) {
  const pyScript = `
from PIL import Image, ImageDraw
import sys

size = 256
img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
draw = ImageDraw.Draw(img)

# Dark rounded container (#09090b) with subtle inner border (#2a2a30)
draw.rounded_rectangle([(4, 4), (size - 5, size - 5)], radius=56, fill=(9, 9, 11, 255), outline=(42, 42, 48, 255), width=4)

# Exact white chamfered arrow polygon from public/logo.svg scaled from 100x100
pts_100 = [
    (12, 12), (75.5, 12), (88, 24.5), (88, 88), (70.5, 88),
    (70.5, 58.5), (75.5, 53.5), (75.5, 36.5), (24, 88), (12, 76),
    (63.5, 24.5), (46.5, 24.5), (41.5, 29.5), (12, 29.5),
]
pad = 44
scale = (size - pad * 2) / 100.0
pts = [(pad + x * scale, pad + y * scale) for (x, y) in pts_100]
draw.polygon(pts, fill=(255, 255, 255, 255))

sizes = [(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)]
img.save(sys.argv[1], format="ICO", sizes=sizes)
`;
  const tmpPy = path.join(outDir, 'make_icon.py');
  fs.writeFileSync(tmpPy, pyScript, 'utf8');
  try {
    execFileSync('python', [tmpPy, targetIcoPath], { stdio: 'inherit', windowsHide: true });
    return fs.existsSync(targetIcoPath);
  } catch {
    return false;
  } finally {
    fs.rmSync(tmpPy, { force: true });
  }
}

console.log('[1/5] Bundling dist/index.js with esbuild...');
const esbuildPkg = path.resolve('node_modules', 'esbuild', 'bin', 'esbuild');
runBin(process.execPath, [
  esbuildPkg,
  'dist/index.js',
  '--bundle',
  '--platform=node',
  '--format=cjs',
  '--target=node24',
  `--outfile=${bundlePath}`,
]);

console.log('[2/5] Generating Node SEA blob...');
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
runBin(process.execPath, ['--experimental-sea-config', seaConfigPath]);

console.log('[3/5] Copying Node runtime and injecting SEA blob with postject...');
fs.copyFileSync(process.execPath, exePath);
const postjectCli = path.resolve('node_modules', 'postject', 'dist', 'cli.js');
runBin(process.execPath, [
  postjectCli,
  exePath,
  'NODE_SEA_BLOB',
  blobPath,
  '--sentinel-fuse',
  'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
]);

console.log('[4/5] Stripping stale Node.js PE cert & applying RelayCode icon and metadata...');
const injectedBytes = fs.readFileSync(exePath);
const ntExe = ResEdit.NtExecutable.from(injectedBytes, { ignoreCert: true });
const ntRes = ResEdit.NtExecutableResource.from(ntExe);

const hasIco = generateRelaycodeIco(icoPath);
if (hasIco) {
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(icoPath));
  const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(ntRes.entries);
  const groupId = existingGroups[0]?.id ?? 1;
  const iconLang = existingGroups[0]?.lang ?? 1033;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    ntRes.entries,
    groupId,
    iconLang,
    iconFile.icons.map((i) => i.data),
  );
  console.log(`  Embedded custom RelayCode icon (group=${groupId}, lang=${iconLang})`);
} else {
  console.log('  Python PIL unavailable; keeping default runtime icon.');
}

const viList = ResEdit.Resource.VersionInfo.fromEntries(ntRes.entries);
if (viList.length > 0) {
  const vi = viList[0];
  const langs = vi.getAllLanguagesForStringValues();
  const langId = langs[0]?.lang ?? 1033;
  const codepage = langs[0]?.codepage ?? 1200;
  vi.setFileVersion(vMaj, vMin, vPatch, 0, langId);
  vi.setProductVersion(vMaj, vMin, vPatch, 0, langId);
  vi.setStringValues(
    { lang: langId, codepage },
    {
      CompanyName: 'RelayCode Open Source',
      FileDescription: 'RelayCode Desktop — AI Agent Auto-Resume & Quota Alerts',
      FileVersion: `${appVersion}.0`,
      InternalName: 'RelayCode',
      LegalCopyright: 'MIT License — github.com/Dharunroshan10/relaycode',
      OriginalFilename: 'RelayCode-Windows.exe',
      ProductName: 'RelayCode',
      ProductVersion: appVersion,
    },
  );
  vi.outputToResourceEntries(ntRes.entries);
}

ntRes.outputResource(ntExe);
fs.writeFileSync(exePath, Buffer.from(ntExe.generate()));

if (process.env.RELAYCODE_SIGN_PFX && fs.existsSync(process.env.RELAYCODE_SIGN_PFX)) {
  console.log('[4b/5] Signing executable with Authenticode PFX...');
  const signtool = process.env.SIGNTOOL_PATH || 'signtool';
  const signArgs = [
    'sign',
    '/fd',
    'SHA256',
    '/f',
    process.env.RELAYCODE_SIGN_PFX,
    ...(process.env.RELAYCODE_SIGN_PASSWORD ? ['/p', process.env.RELAYCODE_SIGN_PASSWORD] : []),
    '/tr',
    process.env.RELAYCODE_TIMESTAMP_URL || 'http://timestamp.digicert.com',
    '/td',
    'SHA256',
    exePath,
  ];
  runBin(signtool, signArgs);
}

console.log('[5/5] Verifying standalone executable & generating checksums.txt...');
const ver = execFileSync(exePath, ['--version'], { encoding: 'utf8', windowsHide: true }).trim();
const exeHash = crypto.createHash('sha256').update(fs.readFileSync(exePath)).digest('hex');
const bundleHash = crypto.createHash('sha256').update(fs.readFileSync(bundlePath)).digest('hex');
const checksumPath = path.join(outDir, 'checksums.txt');
fs.writeFileSync(
  checksumPath,
  `${exeHash}  RelayCode-Windows.exe\n${bundleHash}  relaycode.cjs\n`,
  'utf8',
);
const sizeMb = (fs.statSync(exePath).size / (1024 * 1024)).toFixed(1);
console.log(`SHA-256 (exe): ${exeHash}`);
console.log(`SHA-256 (cjs): ${bundleHash}`);
console.log(`Checksums: ${checksumPath}`);
console.log(`SUCCESS: ${exePath} (${sizeMb} MB) --version => ${ver}`);
