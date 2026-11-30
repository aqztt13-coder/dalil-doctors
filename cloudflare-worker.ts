import crypto from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { handleAsNodeRequest } from 'cloudflare:node';
import bundledDirectoryDataset from './src/data/bundledDataset.json';
import type { DatasetBundle } from './src/types/directory.ts';
import { ServerDirectoryStore, type PersistedServerDatabase } from './server/adminStore.ts';
import { createApiApp } from './server/app.ts';

const API_PORT = 8791;
const STATE_ROW_ID = 1;
const STATE_CHUNK_SIZE = 200_000;

function splitIntoSqlSafeChunks(value: string): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < value.length) {
    let end = Math.min(start + STATE_CHUNK_SIZE, value.length);
    // Do not split a UTF-16 surrogate pair between adjacent SQLite rows.
    if (end < value.length) {
      const lastCodeUnit = value.charCodeAt(end - 1);
      if (lastCodeUnit >= 0xd800 && lastCodeUnit <= 0xdbff) end -= 1;
    }
    chunks.push(value.slice(start, end));
    start = end;
  }
  return chunks;
}

interface SqlCursor<T> {
  toArray(): T[];
}

interface DurableObjectSqlStorage {
  exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]): SqlCursor<T>;
}

interface DurableObjectStateLike {
  storage: { sql: DurableObjectSqlStorage };
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}

interface DurableObjectStubLike {
  fetch(request: Request): Promise<Response>;
}

interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
}

interface StaticAssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface CloudflareEnv {
  ASSETS: StaticAssetsBinding;
  DIRECTORY_STATE: DurableObjectNamespaceLike;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_PASSWORD_HASH?: string;
  ADMIN_SETUP_TOKEN?: string;
  ADMIN_NAME?: string;
  SESSION_SECRET?: string;
}

function toServerEnvironment(env: CloudflareEnv): NodeJS.ProcessEnv {
  // Keep all administrator credentials server-side. None of these values are bundled
  // into the browser assets or returned by any public endpoint.
  return {
    NODE_ENV: 'production',
    ADMIN_EMAIL: env.ADMIN_EMAIL,
    ADMIN_PASSWORD: env.ADMIN_PASSWORD,
    ADMIN_PASSWORD_HASH: env.ADMIN_PASSWORD_HASH,
    ADMIN_SETUP_TOKEN: env.ADMIN_SETUP_TOKEN,
    ADMIN_NAME: env.ADMIN_NAME,
    SESSION_SECRET: env.SESSION_SECRET,
  };
}

/**
 * A single Durable Object owns the central directory database and the Express API.
 * This replaces the old local .data JSON file, which is not durable on Workers.
 */
export class DirectoryStateDurableObject {
  private readonly ready: Promise<void>;
  private server: Server | null = null;

  constructor(
    private readonly ctx: DurableObjectStateLike,
    private readonly env: CloudflareEnv
  ) {
    this.ready = this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS directory_state_head (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          revision TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS directory_state_chunks (
          revision TEXT NOT NULL,
          chunk_index INTEGER NOT NULL,
          chunk_text TEXT NOT NULL,
          PRIMARY KEY (revision, chunk_index)
        )
      `);

      const headRows = this.ctx.storage.sql
        .exec<{ revision: string }>(
          'SELECT revision FROM directory_state_head WHERE id = ?',
          STATE_ROW_ID
        )
        .toArray();

      let initialState: PersistedServerDatabase | null = null;
      if (headRows.length > 0) {
        try {
          const revision = headRows[0].revision;
          const chunks = this.ctx.storage.sql
            .exec<{ chunk_index: number; chunk_text: string }>(
              'SELECT chunk_index, chunk_text FROM directory_state_chunks WHERE revision = ? ORDER BY chunk_index',
              revision
            )
            .toArray();
          if (chunks.length === 0 || chunks.some((chunk, index) => chunk.chunk_index !== index)) {
            throw new Error('Stored directory state is incomplete.');
          }
          const serialized = chunks.map((chunk) => chunk.chunk_text).join('');
          const parsed: unknown = JSON.parse(serialized);
          if (
            !parsed ||
            typeof parsed !== 'object' ||
            !Array.isArray((parsed as PersistedServerDatabase).rawRecords) ||
            !(parsed as PersistedServerDatabase).meta
          ) {
            throw new Error('Stored directory state has an invalid structure.');
          }
          initialState = parsed as PersistedServerDatabase;
        } catch (error) {
          // Never silently replace an unreadable database with the bundled CSV/data set.
          console.error('Directory database could not be read; refusing to reset it.', error);
          throw new Error('تعذر قراءة قاعدة بيانات الدليل المحفوظة. أوقف النظام حمايةً للبيانات.');
        }
      }

      const dataset = bundledDirectoryDataset as unknown as DatasetBundle;
      const store = new ServerDirectoryStore(
        '/tmp/basra-directory-state-not-used.json',
        dataset,
        {
          initialState,
          persist: async (nextState) => {
            const serialized = JSON.stringify(nextState);
            const revision = crypto.randomUUID();
            const chunks = splitIntoSqlSafeChunks(serialized);

            // Write the complete new revision first. The head pointer is switched only
            // after every chunk is committed, so an interrupted write keeps the old state.
            for (let index = 0; index < chunks.length; index += 1) {
              this.ctx.storage.sql.exec(
                'INSERT INTO directory_state_chunks (revision, chunk_index, chunk_text) VALUES (?, ?, ?)',
                revision,
                index,
                chunks[index]
              );
            }
            this.ctx.storage.sql.exec(
              `INSERT INTO directory_state_head (id, revision, updated_at)
               VALUES (?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 revision = excluded.revision,
                 updated_at = excluded.updated_at`,
              STATE_ROW_ID,
              revision,
              new Date().toISOString()
            );
            this.ctx.storage.sql.exec(
              'DELETE FROM directory_state_chunks WHERE revision <> ?',
              revision
            );
          },
        }
      );

      // Ensure the initial bundled directory is committed before serving API requests.
      await store.flushPersistence();

      const configuredSecret =
        this.env.SESSION_SECRET?.trim() ||
        this.env.ADMIN_SETUP_TOKEN?.trim() ||
        this.env.ADMIN_PASSWORD_HASH?.trim();
      if (!configuredSecret || configuredSecret.length < 32) {
        throw new Error(
          'Set SESSION_SECRET to a random secret of at least 32 characters. ADMIN_SETUP_TOKEN or ADMIN_PASSWORD_HASH may be used only as a long private fallback.'
        );
      }

      const serverEnvironment = toServerEnvironment(this.env);
      const { app } = createApiApp({
        store,
        env: serverEnvironment,
        sessionSecret: configuredSecret,
        statelessSessions: false,
      });

      this.server = createServer(app);
      this.server.listen(API_PORT);
    });
  }

  async fetch(request: Request): Promise<Response> {
    try {
      await this.ready;
      return await handleAsNodeRequest(API_PORT, request);
    } catch (error) {
      console.error('Directory API initialization/request failed:', error);
      return Response.json(
        { error: 'تعذر تشغيل خدمات الدليل حالياً. يرجى مراجعة إعدادات الخادم وسجلات Cloudflare.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }
}

const worker = {
  async fetch(request: Request, env: CloudflareEnv): Promise<Response> {
    const { pathname } = new URL(request.url);

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      const objectId = env.DIRECTORY_STATE.idFromName('basra-medical-directory-primary');
      return env.DIRECTORY_STATE.get(objectId).fetch(request);
    }

    // Vite's production build is served by Cloudflare Static Assets. The SPA fallback
    // is configured in wrangler.jsonc, so deep links resolve to dist/index.html.
    return env.ASSETS.fetch(request);
  },
};

export default worker;
