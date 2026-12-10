export interface GeminiConfig {
  apiKey?: string;
  model: string;
  baseUrl: string;
}

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };
export interface GeminiRequest {
  contents: { role: 'user'; parts: GeminiPart[] }[];
  generationConfig: { responseMimeType: 'application/json'; candidateCount: 1 };
}
export interface GeminiRunnerOptions {
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  maxRetries?: number;
  timeoutMs?: number;
}
export interface GeminiRunResult<T> {
  items: T[];
  failures: { id: string; message: string }[];
  stats: Record<'total' | 'succeeded' | 'failed' | 'resumed' | 'retries' | 'inputTokens' | 'outputTokens' | 'elapsedMs', number>;
  dryRun: boolean;
}

export function factoryDigest(value: unknown): string;
export function geminiConfig(pass: 1 | 2, options?: {
  env?: NodeJS.ProcessEnv; envFile?: string | false; model?: string; dryRun?: boolean;
}): GeminiConfig;
export function geminiRequest(parts: GeminiPart[]): GeminiRequest;
export function decodeGeminiResponse(value: unknown): unknown;
export function runGeminiItems<T>(options: GeminiRunnerOptions & {
  items: readonly { id: string; request: GeminiRequest }[];
  config: GeminiConfig;
  validate: (value: unknown, id: string) => T;
  checkpointFile: string;
  resume?: boolean;
  dryRun?: boolean;
  concurrency?: number;
  delayMs?: number;
}): Promise<GeminiRunResult<T>>;
