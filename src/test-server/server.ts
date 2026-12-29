import { timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { isDeepStrictEqual } from 'node:util';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { ViewAction, ViewState } from '../bridge/contract.ts';
import { Filters, Order, View } from '../bridge/view-state.ts';
import type { Registry } from '../commands/registry.ts';
import { NO_FILTERS } from '../domain/browse.ts';
import type { Result } from '../domain/command.ts';

export interface TestServerDeps {
  registry: Registry;
  sendViewAction(action: ViewAction): void;
  currentView(): ViewState;
  token: string;
  /** 0 means any free port. */
  port: number;
}

const LOCAL = '127.0.0.1';
const answer = (value: unknown): CallToolResult => ({ content: [{ type: 'text', text: JSON.stringify(value) }] });
const fail = (error: string): CallToolResult => ({ ...answer(error), isError: true });
const toToolResult = (result: Result) => (result.ok ? answer(result.value) : fail(result.error));

/** Waits until the window reports the view, so that the caller can rely on what the user sees. */
async function act(deps: TestServerDeps, action: ViewAction, expected: Partial<ViewState>): Promise<CallToolResult> {
  deps.sendViewAction(action);
  const wanted = Object.entries(expected);
  for (let waited = 0; waited < 2000; waited += 20) {
    const view = deps.currentView();
    if (wanted.every(([name, value]) => isDeepStrictEqual(view[name as keyof ViewState], value))) return answer(view);
    await new Promise((done) => setTimeout(done, 20));
  }
  return fail(`The window did not do ${action.type}`);
}

function createTools(deps: TestServerDeps): McpServer {
  const server = new McpServer({ name: 'moviefinder-test-server', version: '1.0.0' });
  for (const { name, description, input } of deps.registry.list()) {
    server.registerTool(name, { description, inputSchema: input }, async (args: unknown) =>
      toToolResult(await deps.registry.invoke(name, args)),
    );
  }
  server.registerTool('open_view', { description: 'Opens a view in the window', inputSchema: { view: View } }, ({ view }) =>
    act(deps, { type: 'open_view', view }, { view }),
  );
  server.registerTool(
    'set_filters',
    { description: 'Changes the given filters and keeps the others', inputSchema: Filters.partial().shape },
    (given) => {
      const filters = Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined));
      return act(deps, { type: 'set_filters', filters }, { filters: { ...deps.currentView().filters, ...filters } });
    },
  );
  server.registerTool('clear_filters', { description: 'Takes all filters away' }, () =>
    act(deps, { type: 'clear_filters' }, { filters: NO_FILTERS }),
  );
  server.registerTool('set_order', { description: 'Sorts the titles', inputSchema: Order.shape }, (order) =>
    act(deps, { type: 'set_order', order }, { order }),
  );
  server.registerTool(
    'open_title',
    { description: 'Opens the details of a title, or closes them', inputSchema: { id: z.string().nullable() } },
    ({ id }) => act(deps, { type: 'open_title', id }, { open: id }),
  );
  server.registerTool('get_view_state', { description: 'Returns what the window shows' }, async () =>
    answer(deps.currentView()),
  );
  return server;
}

function hasToken(request: IncomingMessage, token: string): boolean {
  const sent = Buffer.from(request.headers.authorization ?? '');
  const expected = Buffer.from(`Bearer ${token}`);
  return sent.length === expected.length && timingSafeEqual(sent, expected);
}

/** Returns the status for a request that must be refused. */
function refuse(request: IncomingMessage, token: string, port: number): number | undefined {
  // A web page could reach this port through a changed DNS name, so only the real address counts.
  if (request.headers.host !== `${LOCAL}:${port}`) return 403;
  return hasToken(request, token) ? undefined : 401;
}

async function handle(deps: TestServerDeps, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const tools = createTools(deps);
  const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
  response.on('close', () => void tools.close());
  await tools.connect(transport as Transport);
  await transport.handleRequest(request, response);
}

const portOf = (server: Server) => (server.address() as AddressInfo).port;

export async function startTestServer(deps: TestServerDeps): Promise<{ url: string; close(): Promise<void> }> {
  const server = createServer((request, response) => {
    const status = refuse(request, deps.token, portOf(server));
    if (status) {
      response.writeHead(status).end();
      return;
    }
    handle(deps, request, response).catch(() => {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    });
  });
  await new Promise<void>((done, failed) => {
    server.once('error', failed);
    server.listen(deps.port, LOCAL, done);
  });
  return {
    url: `http://${LOCAL}:${portOf(server)}/mcp`,
    close: () => new Promise((done) => server.close(() => done())),
  };
}
