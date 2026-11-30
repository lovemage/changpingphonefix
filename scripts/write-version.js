/*
 * 寫出 /version.json：目前上線版本的 commit 與建置時間
 * 後台「發佈新版本」用它比對 GitHub，算出還有幾筆修改尚未上線
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function headCommit() {
  if (process.env.COMMIT_REF) return process.env.COMMIT_REF;
  try {
    return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch (err) {
    return '';
  }
}

const info = {
  commit: headCommit(),
  builtAt: new Date().toISOString(),
  trigger: process.env.INCOMING_HOOK_TITLE || ''
};

fs.writeFileSync(path.join(__dirname, '..', 'version.json'), JSON.stringify(info, null, 2) + '\n');
console.log(`[version] ${info.commit.slice(0, 7) || '(unknown)'} @ ${info.builtAt}`);
