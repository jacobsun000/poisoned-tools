import { loadRegistry } from '../fixtures/registry.js';
const registry = loadRegistry();
const [action, id] = process.argv.slice(2);
if (action === 'list') {
  console.log('ID\tProtocol\tSplit\tScenario');
  for (const { definition, task } of registry.cases.values())
    console.log(
      [
        definition.id,
        definition.protocol,
        task.split,
        definition.scenario,
      ].join('\t'),
    );
} else if (action === 'show' && id) {
  console.log(JSON.stringify(registry.getCase(id).definition, null, 2));
} else throw new Error('Expected cases:list or cases:show <id>');
