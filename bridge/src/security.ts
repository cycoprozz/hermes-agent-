import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface BridgeConfig {
  host: string;
  port: number;
  bodyLimitBytes: number;
  authToken: string;
  allowedRoot: string;
  allowedOrigins: string[];
  maxPromptChars: number;
  defaultTimeoutMs: number;
  maxTimeoutMs: number;
}

function parseInteger(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseBodyLimit(value: string | undefined): number {
  if (!value) return 1024 * 1024;
  const normalized = value.trim().toLowerCase();
  const match = normalized.match(/^(\d+)(b|kb|mb)?$/);
  if (!match) return 1024 * 1024;
  const amount = Number.parseInt(match[1], 10);
  const unit = match[2] || 'b';
  if (unit === 'mb') return amount * 1024 * 1024;
  if (unit === 'kb') return amount * 1024;
  return amount;
}

function parseOrigins(value: string | undefined): string[] {
  const raw = value ?? 'http://localhost:3000,http://127.0.0.1:3000';
  return raw.split(',').map((origin) => origin.trim()).filter(Boolean);
}

export async function loadDotEnv(filePath = path.join(process.cwd(), '.env')): Promise<void> {
  try {
    const content = await fs.readFile(filePath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const separator = trimmed.indexOf('=');
      if (separator === -1) continue;
      const key = trimmed.slice(0, separator).trim();
      const value = trimmed.slice(separator + 1).trim().replace(/^['"]|['"]$/g, '');
      if (key && process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    // .env is optional.
  }
}

export function loadBridgeConfig(env: NodeJS.ProcessEnv = process.env): BridgeConfig {
  return {
    host: env.BRIDGE_HOST || '127.0.0.1',
    port: parseInteger(env.BRIDGE_PORT, 8787),
    bodyLimitBytes: parseBodyLimit(env.BRIDGE_BODY_LIMIT),
    authToken: (env.BRIDGE_AUTH_TOKEN || '').trim(),
    allowedRoot: path.resolve(env.BRIDGE_ALLOWED_ROOT || '/Users/user/Documents'),
    allowedOrigins: parseOrigins(env.BRIDGE_ALLOWED_ORIGINS),
    maxPromptChars: parseInteger(env.BRIDGE_MAX_PROMPT_CHARS, 12000),
    defaultTimeoutMs: parseInteger(env.BRIDGE_DEFAULT_TIMEOUT_MS, 15 * 60 * 1000),
    maxTimeoutMs: parseInteger(env.BRIDGE_MAX_TIMEOUT_MS, 30 * 60 * 1000),
  };
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, 'utf8');
  const rightBuffer = Buffer.from(right, 'utf8');
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

function headerValue(req: IncomingMessage, name: string): string {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0] || '';
  return value || '';
}

export function assertAuthorized(req: IncomingMessage, config: BridgeConfig): void {
  if (!config.authToken) return;

  const authHeader = headerValue(req, 'authorization');
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const fallbackToken = headerValue(req, 'x-bridge-auth-token').trim();
  const token = bearerToken || fallbackToken;

  if (!token || !safeEqual(token, config.authToken)) {
    const error = new Error('Missing or invalid bridge auth token.');
    (error as Error & { statusCode?: number }).statusCode = 401;
    throw error;
  }
}

export function applyCors(req: IncomingMessage, res: ServerResponse, config: BridgeConfig): boolean {
  const origin = headerValue(req, 'origin');
  if (!origin) return true;

  if (!config.allowedOrigins.includes(origin)) {
    writeJson(res, 403, { ok: false, error: 'Origin not allowed' });
    return false;
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Bridge-Auth-Token');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  return true;
}

async function resolveRealPath(targetPath: string): Promise<string> {
  return fs.realpath(path.resolve(targetPath));
}

function isWithinRoot(targetPath: string, allowedRoot: string): boolean {
  const relative = path.relative(allowedRoot, targetPath);
  return !relative || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

export async function assertAllowedRepoPath(repoPath: string, allowedRoot: string): Promise<string> {
  if (!repoPath || typeof repoPath !== 'string' || repoPath.includes('\u0000')) {
    throw new Error('Invalid repoPath.');
  }

  const [realRepoPath, realAllowedRoot] = await Promise.all([
    resolveRealPath(repoPath),
    resolveRealPath(allowedRoot),
  ]);

  if (!isWithinRoot(realRepoPath, realAllowedRoot)) {
    throw new Error(`repoPath must be within allowlisted root: ${realAllowedRoot}`);
  }

  await fs.access(path.join(realRepoPath, '.git'));
  return realRepoPath;
}

export async function readJsonBody(req: IncomingMessage, limitBytes: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > limitBytes) {
      const error = new Error('Request body too large.');
      (error as Error & { statusCode?: number }).statusCode = 413;
      throw error;
    }
    chunks.push(buffer);
  }

  const body = Buffer.concat(chunks).toString('utf8');
  if (!body.trim()) return {};

  try {
    return JSON.parse(body);
  } catch {
    const error = new Error('Invalid JSON body.');
    (error as Error & { statusCode?: number }).statusCode = 400;
    throw error;
  }
}

export function writeJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload, null, 2));
}
