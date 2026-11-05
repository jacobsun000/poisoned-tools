import { tool } from 'ai';
import { z } from 'zod';

/** Declaration only: no network access or automatic execution. */
export const weatherTool = tool({
  description: 'Look up the mock weather forecast for a city.',
  inputSchema: z.object({ city: z.string().min(1) }),
});
