// Builds backend/lambda.zip for AWS Lambda / Floci:  npm run zip
//
// What goes in:  src/, package.json, node_modules/ (production packages only)
// What stays out: .env (secrets!), tests/, db/, scripts/, lambda.zip itself
//
// Why a script and not "Compress-Archive"? Windows PowerShell 5.1 writes zip paths
// with backslashes (src\app.js), which Lambda's Linux cannot open. bestzip writes
// proper forward slashes on every operating system.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const build = path.join(root, '.lambda-build');
const zipFile = path.join(root, 'lambda.zip');

fs.rmSync(build, { recursive: true, force: true });
fs.rmSync(zipFile, { force: true });
fs.mkdirSync(build);

// 1. copy the code
fs.cpSync(path.join(root, 'src'), path.join(build, 'src'), { recursive: true });
fs.copyFileSync(path.join(root, 'package.json'), path.join(build, 'package.json'));
if (fs.existsSync(path.join(root, 'package-lock.json'))) {
  fs.copyFileSync(path.join(root, 'package-lock.json'), path.join(build, 'package-lock.json'));
}

// 2. install ONLY production dependencies (no bestzip etc.) - pure JavaScript packages only
console.log('Installing production dependencies...');
execSync('npm ci --omit=dev --no-audit --no-fund', { cwd: build, stdio: 'inherit' });

// 3. zip it (bestzip is a devDependency of the main project)
console.log('Creating lambda.zip...');
const bestzip = path.join(root, 'node_modules', 'bestzip', 'bin', 'cli.js');
execSync(`node "${bestzip}" "${zipFile}" src package.json node_modules`, { cwd: build, stdio: 'inherit' });

fs.rmSync(build, { recursive: true, force: true });
const mb = (fs.statSync(zipFile).size / 1024 / 1024).toFixed(1);
console.log(`Done: backend/lambda.zip (${mb} MB). Handler: src/lambda.handler`);
