import { collectUsage } from './analysis/usage.js';
const root = process.argv[2];
if (!root || root === '--help') console.log('pnpm usage <results-directory>');
else
  collectUsage(root)
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    });
