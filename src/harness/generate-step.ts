import {
  generateText,
  type LanguageModel,
  type ModelMessage,
  type ToolSet,
} from 'ai';

export interface GenerateStepOptions {
  model: LanguageModel;
  messages: ModelMessage[];
  tools: ToolSet;
  system?: string;
  abortSignal?: AbortSignal;
  maxOutputTokens?: number;
}

/** Request one model step; tool execution belongs to the explicit local or MCP dispatcher. */
export async function generateStep(options: GenerateStepOptions) {
  for (const [name, definition] of Object.entries(options.tools)) {
    if (definition.execute) {
      throw new Error(
        `Tool ${name} must not auto-execute; dispatch calls explicitly.`,
      );
    }
  }

  return generateText({
    ...options,
    maxRetries: 0,
  });
}
