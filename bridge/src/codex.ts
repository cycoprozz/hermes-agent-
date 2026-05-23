import { spawn } from 'node:child_process';
import type { BridgeConfig } from './security';

export interface CodexBuildRequest {
  repoPath: string;
  prompt: string;
  timeoutMs: number;
}

export interface CodexBuildResult {
  ok: boolean;
  command: string[];
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  timedOut: boolean;
}

function clipOutput(value: string, maxChars = 250_000): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars)}\n\n[output truncated to ${maxChars} chars]`;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid request body. Expected a JSON object.');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, field: string, maxChars: number): string {
  if (typeof value !== 'string') throw new Error(`Invalid request body. ${field} must be a string.`);
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`Invalid request body. ${field} is required.`);
  if (trimmed.length > maxChars) throw new Error(`Invalid request body. ${field} exceeds ${maxChars} chars.`);
  return trimmed;
}

export function parseCodexBuildRequest(rawBody: unknown, config: BridgeConfig): CodexBuildRequest {
  const body = asRecord(rawBody);
  const repoPath = asString(body.repoPath, 'repoPath', 4096);
  const prompt = asString(body.prompt, 'prompt', config.maxPromptChars);

  let timeoutMs = config.defaultTimeoutMs;
  if (body.timeoutMs !== undefined) {
    if (typeof body.timeoutMs !== 'number' || !Number.isInteger(body.timeoutMs) || body.timeoutMs <= 0) {
      throw new Error('Invalid request body. timeoutMs must be a positive integer.');
    }
    timeoutMs = Math.min(body.timeoutMs, config.maxTimeoutMs);
  }

  return { repoPath, prompt, timeoutMs };
}

export async function runCodexBuild(repoPath: string, prompt: string, timeoutMs: number): Promise<CodexBuildResult> {
  return new Promise<CodexBuildResult>((resolve) => {
    const startedAt = Date.now();
    const command = ['exec', '--full-auto', prompt];
    const child = spawn('codex', command, {
      cwd: repoPath,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
      setTimeout(() => {
        if (!child.killed) child.kill('SIGKILL');
      }, 3_000);
    }, timeoutMs);

    const finalize = (exitCode: number): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutHandle);
      resolve({
        ok: exitCode === 0,
        command: ['codex', ...command],
        cwd: repoPath,
        stdout: clipOutput(stdout),
        stderr: clipOutput(stderr),
        exitCode,
        durationMs: Date.now() - startedAt,
        timedOut,
      });
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (err: Error) => {
      stderr += `\n[codex spawn error] ${err.message}`;
      finalize(127);
    });
    child.on('close', (code: number | null) => finalize(code ?? 1));
  });
}
