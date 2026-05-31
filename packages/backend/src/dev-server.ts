/**
 * Local development server that wraps Lambda handlers behind an Express HTTP server.
 * Run with: npx ts-node --esm src/dev-server.ts
 *
 * Requires DynamoDB Local running on port 8000.
 */
import http from 'node:http';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { handler as authHandler } from './handlers/auth.js';
import { handler as bracketHandler } from './handlers/bracket.js';
import { handler as predictionHandler } from './handlers/prediction.js';
import { handler as leaderboardHandler } from './handlers/leaderboard.js';
import { handler as inviteHandler } from './handlers/invite.js';

const PORT = parseInt(process.env.PORT ?? '3001', 10);

type LambdaHandler = (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult>;

interface Route {
  pattern: RegExp;
  handler: LambdaHandler;
  extractParams: (match: RegExpMatchArray) => Record<string, string>;
}

const routes: Route[] = [
  // Auth
  { pattern: /^\/auth\/google$/, handler: authHandler, extractParams: () => ({}) },
  { pattern: /^\/auth\/me$/, handler: authHandler, extractParams: () => ({}) },
  // Brackets
  { pattern: /^\/brackets$/, handler: bracketHandler, extractParams: () => ({}) },
  { pattern: /^\/brackets\/([^/]+)\/config$/, handler: bracketHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  { pattern: /^\/brackets\/([^/]+)\/lock$/, handler: bracketHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  { pattern: /^\/brackets\/([^/]+)\/group-stage-lock$/, handler: bracketHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  { pattern: /^\/brackets\/([^/]+)\/all-predictions$/, handler: predictionHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  { pattern: /^\/brackets\/([^/]+)\/predictions\/([^/]+)$/, handler: predictionHandler, extractParams: (m) => ({ bracketId: m[1], userId: m[2] }) },
  { pattern: /^\/brackets\/([^/]+)\/predictions$/, handler: predictionHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  { pattern: /^\/brackets\/([^/]+)\/leaderboard$/, handler: leaderboardHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  { pattern: /^\/brackets\/([^/]+)\/matches$/, handler: leaderboardHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  { pattern: /^\/brackets\/([^/]+)\/results\/([^/]+)$/, handler: leaderboardHandler, extractParams: (m) => ({ bracketId: m[1], matchId: m[2] }) },
  { pattern: /^\/brackets\/([^/]+)\/invites$/, handler: inviteHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  { pattern: /^\/brackets\/([^/]+)\/participants\/([^/]+)\/payment$/, handler: inviteHandler, extractParams: (m) => ({ bracketId: m[1], userId: m[2] }) },
  { pattern: /^\/brackets\/([^/]+)\/participants\/([^/]+)\/status$/, handler: inviteHandler, extractParams: (m) => ({ bracketId: m[1], userId: m[2] }) },
  { pattern: /^\/brackets\/([^/]+)\/participants$/, handler: inviteHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  { pattern: /^\/brackets\/([^/]+)$/, handler: bracketHandler, extractParams: (m) => ({ bracketId: m[1] }) },
  // Invites (public)
  { pattern: /^\/invites\/([^/]+)\/accept$/, handler: inviteHandler, extractParams: (m) => ({ token: m[1] }) },
];

function buildEvent(req: http.IncomingMessage, body: string, pathParams: Record<string, string>): APIGatewayProxyEvent {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  return {
    httpMethod: req.method ?? 'GET',
    path: url.pathname,
    headers: req.headers as Record<string, string>,
    multiValueHeaders: {},
    queryStringParameters: Object.fromEntries(url.searchParams),
    multiValueQueryStringParameters: null,
    pathParameters: Object.keys(pathParams).length > 0 ? pathParams : null,
    stageVariables: null,
    requestContext: {} as APIGatewayProxyEvent['requestContext'],
    body: body || null,
    isBase64Encoded: false,
    resource: '',
  };
}

const server = http.createServer(async (req, res) => {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Dev-User');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const pathname = url.pathname;

  // Collect body
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  const body = Buffer.concat(chunks).toString('utf-8');

  // Dev-only endpoint: list all users
  if (req.method === 'GET' && pathname === '/dev/users') {
    try {
      const { ScanCommand } = await import('@aws-sdk/lib-dynamodb');
      const { docClient, TABLE_NAME } = await import('./db/client.js');
      const result = await docClient.send(new ScanCommand({
        TableName: TABLE_NAME,
        FilterExpression: 'SK = :sk',
        ExpressionAttributeValues: { ':sk': 'PROFILE' },
        ProjectionExpression: 'email, #n, #r',
        ExpressionAttributeNames: { '#n': 'name', '#r': 'role' },
      }));
      const users = (result.Items ?? []).map((item: Record<string, unknown>) => ({
        email: item.email, name: item.name, role: item.role,
      }));
      users.sort((a: { email: unknown }, b: { email: unknown }) => String(a.email).localeCompare(String(b.email)));
      res.setHeader('Cache-Control', 'no-store');
      res.writeHead(200);
      res.end(JSON.stringify({ users }));
    } catch (err) {
      console.error('Failed to list dev users:', err);
      res.writeHead(500);
      res.end(JSON.stringify({ error: 'Failed to list users' }));
    }
    return;
  }

  // Match route
  let matched = false;
  for (const route of routes) {
    const match = pathname.match(route.pattern);
    if (match) {
      matched = true;
      try {
        const event = buildEvent(req, body, route.extractParams(match));
        const result = await route.handler(event);
        // Override any Cache-Control headers in dev mode — never cache locally
        res.setHeader('Cache-Control', 'no-store');
        // Set response headers (except Cache-Control which we already set)
        if (result.headers) {
          for (const [key, value] of Object.entries(result.headers)) {
            if (key.toLowerCase() !== 'cache-control') {
              res.setHeader(key, String(value));
            }
          }
        }
        res.writeHead(result.statusCode);
        res.end(result.body);
      } catch (err) {
        console.error('Handler error:', err);
        res.writeHead(500);
        res.end(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }));
      }
      break;
    }
  }

  if (!matched) {
    res.writeHead(404);
    res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${pathname}` } }));
  }
});

server.listen(PORT, () => {
  console.log(`\n🚀 Dev server running at http://localhost:${PORT}`);
  console.log(`   DynamoDB endpoint: ${process.env.DYNAMODB_ENDPOINT ?? '(default AWS)'}`);
  console.log(`   Table name: ${process.env.TABLE_NAME ?? 'WorldCupBracket'}\n`);
});
