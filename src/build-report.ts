import { buildReport } from './analysis/report.js';
const args = process.argv.slice(2);
if (args.length < 2 || args[0] === '--help') {
  console.log(
    'pnpm report <output-directory> <summary.json> [more-summary.json ...]',
  );
} else
  buildReport(args.slice(1), args[0]!)
    .then((result) => console.log(JSON.stringify(result)))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
