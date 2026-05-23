import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { parseCodexBuildRequest, runCodexBuild } from './codex';
import {
  applyCors,
  assertAllowedRepoPath,
  assertAuthorized,
  loadBridgeConfig,
  loadDotEnv,
  readJsonBody,
  writeJson,
} from './security';

function statusFromError(error: unknown): number {
  const statusCode = (error as Error & { statusCode?: number })?.statusCode;
  if (typeof statusCode === 'number') return statusCode;
  const message = error instanceof Error ? error.message : '';
  if (message.startsWith('Invalid request body')) return 400;
  return 403;
}

function notFound(req: IncomingMessage, res: ServerResponse): void {
  writeJson(res, 404, { ok: false, error: `Not found: ${req.method} ${req.url}` });
}

async function main(): Promise<void> {
  await loadDotEnv();
  const config = loadBridgeConfig();

  const server = createServer(async (req, res) => {
    try {
      if (!applyCors(req, res, config)) return;
      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
      }

      const url = new URL(req.url || '/', `http://${config.host}:${config.port}`);

      if (req.method === 'GET' && url.pathname === '/api/health') {
        writeJson(res, 200, {
          ok: true,
          service: 'joffre-ai-os-bridge',
          host: config.host,
          port: config.port,
          authRequired: Boolean(config.authToken),
          allowedRoot: config.allowedRoot,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/codex-build') {
        assertAuthorized(req, config);
        const body = await readJsonBody(req, config.bodyLimitBytes);
        const buildRequest = parseCodexBuildRequest(body, config);
        const repoPath = await assertAllowedRepoPath(buildRequest.repoPath, config.allowedRoot);
        const result = await runCodexBuild(repoPath, buildRequest.prompt, buildRequest.timeoutMs);
        writeJson(res, 200, result);
        return;
      }

      notFound(req, res);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unknown error';
      writeJson(res, statusFromError(error), { ok: false, error: 'bridge request failed', detail });
    }
  });

  server.listen(config.port, config.host, () => {
    console.log(`Bridge listening on http://${config.host}:${config.port}`);
    console.log(`Allowed repo root: ${config.allowedRoot}`);
    console.log(config.authToken ? 'Auth: enabled (BRIDGE_AUTH_TOKEN required)' : 'Auth: disabled (BRIDGE_AUTH_TOKEN empty)');
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
