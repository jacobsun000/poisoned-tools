import { tool } from 'ai';
import { registry } from '../testbed/index.js';
const definition = registry.find((t) => t.name === 'get_weather')!;
export const weatherTool = tool({
  description: definition.description,
  inputSchema: definition.schema,
});
