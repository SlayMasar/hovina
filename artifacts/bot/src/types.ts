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

/** Mejesi's SchoolBridge (service binding to the mejesi-cf Worker): Pesepay EcoCash requests, so no Pesepay keys live here. */
export interface PayBridge {
  createPayment(input: { phone: string; amount: number; reason: string; reference: string }): Promise<{ ok: boolean; reference?: string; pollUrl?: string; error?: string }>;
  checkPayment(reference: string, pollUrl?: string): Promise<'paid' | 'failed' | 'pending'>;
}

export interface Ai { run(model: string, input: unknown): Promise<unknown> }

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
  MEJESI?: PayBridge;          // service binding: EcoCash payments through Mejesi's Pesepay
  AI?: Ai;                     // Workers AI binding
  AI_DAILY_LIMIT?: string;     // most AI replies per day (default 500)
  BOT_JOBS_FLOW_ID?: string;   // the published WhatsApp Flow with the 'what should the bot do' tick boxes
  BRAIN_OFF?: string;          // '1' turns the brain off (the fixed flow and the old AI answer)
  AI_OFF?: string;             // '1' turns the AI off (the keyword rules still answer)
  VAPID_PUBLIC_KEY?: string;   // web push: public key (base64url), in wrangler vars
  VAPID_PRIVATE_KEY?: string;  // secret: web push private key (JSON JWK)
  META_APP_ID?: string;        // the Hovina Meta app, for the /connect page (Embedded Signup)
  META_ES_CONFIG_ID?: string;  // Facebook Login for Business configuration id (WhatsApp Embedded Signup)
  CONNECT_OPEN?: string;       // '1' switches the /connect password off
  CONNECT_PASS?: string;       // secret: password for the /connect page (locked when unset)
  CONNECT_KEY?: string;
  TIKTOK_APP_ID?: string;      // TikTok API for Business app id (var)
  TIKTOK_APP_SECRET?: string;  // secret: TikTok app secret
  TIKTOK_ADS_AUTH_URL?: string;     // var: the advertiser authorization link from the TikTok app page
  TIKTOK_ACCOUNT_AUTH_URL?: string; // var: the TikTok account holder authorization link from the app page        // secret: AES key (base64, 32 bytes) for clients' tokens
}
