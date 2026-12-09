// Minimal Cloudflare types (no extra packages needed).
export interface D1Result<T = Record<string, unknown>> { results: T[]; success: boolean; meta?: { changes?: number; last_row_id?: number } }
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}
export interface Fetcher { fetch(req: Request): Promise<Response> }
export interface ExecutionContext { waitUntil(p: Promise<unknown>): void }

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  PHONE_NUMBER_ID: string;     // the Hovina WhatsApp number's id at Meta
  BOT_NUMBER: string;          // e.g. 263787576767, for wa.me links
  OWNER_PHONES: string;        // comma-separated numbers allowed into the inbox (they get login links and alerts)
  WHATSAPP_TOKEN?: string;     // secret: Meta system-user token
  VERIFY_TOKEN?: string;       // secret: webhook verify token
  APP_SECRET?: string;         // secret (optional): checks Meta's webhook signature
  WHATSAPP_DRY_RUN?: string;   // tests: log instead of sending
}
