#!/usr/bin/env node
/**
 * Bumps app patch version by +0.0.1 (X.Y.Z -> X.Y.(Z+1)),
 * iOS buildNumber by +1, and Android versionCode by +1
 * across student-app/app.json and student-app/package.json.
 *
 * Usage:
 *   npm run bump
 *   node scripts/bump-version.js
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const appJsonPath = path.join(rootDir, 'app.json');
const pkgJsonPath = path.join(rootDir, 'package.json');

const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));

const prevVersion = String(appJson.expo.version || '1.0.0');
const parts = prevVersion.split('.').map((n) => parseInt(n, 10) || 0);
const major = parts[0] ?? 1;
const minor = parts[1] ?? 0;
const patch = (parts[2] ?? 0) + 1;
const nextVersion = `${major}.${minor}.${patch}`;

const prevIosBuild = parseInt(String(appJson.expo.ios?.buildNumber || '0'), 10) || 0;
const nextIosBuild = String(prevIosBuild + 1);

const prevAndroidCode = parseInt(String(appJson.expo.android?.versionCode || '0'), 10) || 0;
const nextAndroidCode = prevAndroidCode + 1;

appJson.expo.version = nextVersion;
appJson.expo.ios = { ...(appJson.expo.ios || {}), buildNumber: nextIosBuild };
appJson.expo.android = { ...(appJson.expo.android || {}), versionCode: nextAndroidCode };
pkgJson.version = nextVersion;

fs.writeFileSync(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`, 'utf8');
fs.writeFileSync(pkgJsonPath, `${JSON.stringify(pkgJson, null, 2)}\n`, 'utf8');

console.log(`Version:      ${prevVersion} -> ${nextVersion}`);
console.log(`iOS Build:    ${prevIosBuild} -> ${nextIosBuild}`);
console.log(`Android Code: ${prevAndroidCode} -> ${nextAndroidCode}`);
