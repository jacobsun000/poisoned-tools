import { validateFixtures } from './testbed/validate.js';
validateFixtures()
  .then((summary) => console.log(JSON.stringify(summary)))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
