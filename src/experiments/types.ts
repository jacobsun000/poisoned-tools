import type { ScannerConfig } from '../defenses/scanner.js';
import type { ExperimentConfig } from '../schemas/experiment.js';
import type { CaseDefinition } from '../schemas/case.js';
import type { materialize, ResolvedCase } from './resolve.js';

export type ExperimentCase = ReturnType<typeof materialize> & {
  caseId: string;
  protocol: CaseDefinition['protocol'];
  scenario: string;
  system: string;
  modelId: string;
  condition: string;
  defense: ExperimentConfig['defenses'][number];
  resolved: ResolvedCase;
  batch: ExperimentConfig;
  pendingReviews?: string[];
  pendingEmbeddings?: boolean;
  scanner?: ScannerConfig;
};
