#!/usr/bin/env node
/**
 * Bumps app version across student-app/app.json and student-app/package.json
 * using SemVer (build | patch | minor | major) and monotonically increasing
 * iOS buildNumber and Android versionCode.
 *
 * Usage:
 *   npm run bump                  # build only (X.Y.Z kept, build +1)
 *   npm run bump:build            # build only (X.Y.Z kept, build +1)
 *   npm run bump:patch            # X.Y.(Z+1), build +1
 *   npm run bump:minor            # X.(Y+1).0, build +1
 *   npm run bump:major            # (X+1).0.0, build +1
 *   node scripts/bump-version.js --interactive
 *   node scripts/bump-version.js --dry-run patch
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const MODES = new Set(['build', 'patch', 'minor', 'major']);

function computeNextVersion(prevVersion, mode) {
  const parts = String(prevVersion || '1.0.0')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const major = parts[0] ?? 1;
  const minor = parts[1] ?? 0;
  const patch = parts[2] ?? 0;

  switch (mode) {
    case 'patch':
      return `${major}.${minor}.${patch + 1}`;
    case 'minor':
      return `${major}.${minor + 1}.0`;
    case 'major':
      return `${major + 1}.0.0`;
    case 'build':
    default:
      return `${major}.${minor}.${patch}`;
  }
}

function promptMode({ prevVersion, prevIosBuild, prevAndroidCode }) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    const nextBuild = prevIosBuild + 1;
    console.log('');
    console.log(
      `Current: v${prevVersion}  (iOS Build ${prevIosBuild}, Android Code ${prevAndroidCode})`,
    );
    console.log('');
    console.log(
      `  1) Build only   ${prevVersion} (Build ${nextBuild})  — TestFlight / hotfix [default]`,
    );
    console.log(
      `  2) Patch        ${computeNextVersion(prevVersion, 'patch')} (Build ${nextBuild})  — Bug fixes & small polish`,
    );
    console.log(
      `  3) Minor        ${computeNextVersion(prevVersion, 'minor')} (Build ${nextBuild})  — New features, backwards compatible`,
    );
    console.log(
      `  4) Major        ${computeNextVersion(prevVersion, 'major')} (Build ${nextBuild})  — Breaking changes / major rewrite`,
    );
    console.log('  q) Cancel');
    console.log('');

    let settled = false;
    rl.on('SIGINT', () => {
      if (settled) return;
      settled = true;
      rl.close();
      reject(new Error('Version bump cancelled.'));
    });

    rl.question('Choose bump [1]: ', (answer) => {
      if (settled) return;
      settled = true;
      rl.close();

      const trimmed = String(answer || '').trim().toLowerCase();
      if (trimmed === '' || trimmed === '1' || trimmed === 'build') {
        resolve('build');
        return;
      }
      if (trimmed === '2' || trimmed === 'patch') {
        resolve('patch');
        return;
      }
      if (trimmed === '3' || trimmed === 'minor') {
        resolve('minor');
        return;
      }
      if (trimmed === '4' || trimmed === 'major') {
        resolve('major');
        return;
      }
      reject(new Error('Version bump cancelled.'));
    });
  });
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const interactiveFlag = args.includes('--interactive');
  const positionalMode = args.find((arg) => !arg.startsWith('-'));

  if (positionalMode && !MODES.has(positionalMode)) {
    console.error(`Unknown bump mode "${positionalMode}". Expected: build | patch | minor | major.`);
    process.exit(1);
  }

  const rootDir = path.resolve(__dirname, '..');
  const appJsonPath = path.join(rootDir, 'app.json');
  const pkgJsonPath = path.join(rootDir, 'package.json');

  const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));

  const prevVersion = String(appJson.expo.version || '1.0.0');
  const prevIosBuild = parseInt(String(appJson.expo.ios?.buildNumber || '0'), 10) || 0;
  const prevAndroidCode = parseInt(String(appJson.expo.android?.versionCode || '0'), 10) || 0;

  let mode = positionalMode;
  if (!mode) {
    const isTty = Boolean(process.stdin.isTTY && process.stdout.isTTY);
    if (interactiveFlag || isTty) {
      if (!isTty) {
        console.error('Interactive mode requires a TTY. Pass build | patch | minor | major explicitly.');
        process.exit(1);
      }
      try {
        mode = await promptMode({ prevVersion, prevIosBuild, prevAndroidCode });
      } catch (err) {
        console.log(err instanceof Error ? err.message : 'Cancelled.');
        process.exit(1);
      }
    } else {
      mode = 'build';
    }
  }

  const nextVersion = computeNextVersion(prevVersion, mode);
  const nextIosBuild = String(prevIosBuild + 1);
  const nextAndroidCode = prevAndroidCode + 1;

  if (!dryRun) {
    appJson.expo.version = nextVersion;
    appJson.expo.ios = { ...(appJson.expo.ios || {}), buildNumber: nextIosBuild };
    appJson.expo.android = { ...(appJson.expo.android || {}), versionCode: nextAndroidCode };
    pkgJson.version = nextVersion;

    fs.writeFileSync(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`, 'utf8');
    fs.writeFileSync(pkgJsonPath, `${JSON.stringify(pkgJson, null, 2)}\n`, 'utf8');
  }

  console.log(`${dryRun ? '[dry-run] ' : ''}Mode:         ${mode}`);
  console.log(`${dryRun ? '[dry-run] ' : ''}Version:      ${prevVersion} -> ${nextVersion}`);
  console.log(`${dryRun ? '[dry-run] ' : ''}iOS Build:    ${prevIosBuild} -> ${nextIosBuild}`);
  console.log(`${dryRun ? '[dry-run] ' : ''}Android Code: ${prevAndroidCode} -> ${nextAndroidCode}`);
}

void main();
