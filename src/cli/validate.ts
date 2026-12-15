import { loadRegistry } from '../fixtures/registry.js';
import { loadDirectory } from '../fixtures/loader.js';
import { experimentSchema } from '../schemas/experiment.js';
import { expandExperiment } from '../experiments/expand.js';

const fixtures = loadRegistry();
const configs = loadDirectory('configs/experiments', experimentSchema);
const experiments = configs.map((config) => ({
  id: config.id,
  episodes: expandExperiment(config, fixtures).episodes.length,
}));
console.log(
  JSON.stringify({
    tools: fixtures.tools.length,
    tasks: fixtures.tasks.size,
    cases: fixtures.cases.size,
    experiments,
  }),
);
