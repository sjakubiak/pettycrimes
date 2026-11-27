// Storage behind an interface: D1 in production, memory in tests and local dev.

import type { Case, SessionState, Setup } from "./types";

export interface Mystery {
  code: string;
  case: Case;
  setup: Setup | null;
}

export interface LeaderboardEntry {
  player: string;
  finished: boolean;
  won: boolean;
  messages_used: number;
}

export interface Store {
  getMystery(code: string): Promise<Mystery | null>;
  saveMystery(m: Mystery): Promise<void>;
  getSession(id: string): Promise<SessionState | null>;
  saveSession(s: SessionState): Promise<void>;
  countSessions(code: string): Promise<number>;
  leaderboard(code: string): Promise<LeaderboardEntry[]>;
}

const won = (s: SessionState) => s.ending === "win";

export function sortBoard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries].sort(
    (a, b) => Number(b.won) - Number(a.won) || Number(b.finished) - Number(a.finished) || a.messages_used - b.messages_used,
  );
}

export class MemoryStore implements Store {
  mysteries = new Map<string, Mystery>();
  sessions = new Map<string, SessionState>();

  async getMystery(code: string) {
    return structuredClone(this.mysteries.get(code) ?? null);
  }
  async saveMystery(m: Mystery) {
    this.mysteries.set(m.code, structuredClone(m));
  }
  async getSession(id: string) {
    return structuredClone(this.sessions.get(id) ?? null);
  }
  async saveSession(s: SessionState) {
    this.sessions.set(s.id, structuredClone(s));
  }
  async countSessions(code: string) {
    return [...this.sessions.values()].filter((s) => s.code === code).length;
  }
  async leaderboard(code: string) {
    return sortBoard(
      [...this.sessions.values()]
        .filter((s) => s.code === code)
        .map((s) => ({ player: s.player, finished: s.ending !== null, won: won(s), messages_used: s.messages_used })),
    );
  }
}

// Minimal D1 surface we use, so this compiles without @cloudflare/workers-types.
export interface D1Like {
  prepare(sql: string): {
    bind(...values: unknown[]): {
      first<T = Record<string, unknown>>(): Promise<T | null>;
      run(): Promise<unknown>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    };
  };
}

export class D1Store implements Store {
  constructor(private db: D1Like) {}

  async getMystery(code: string): Promise<Mystery | null> {
    const row = await this.db
      .prepare("SELECT case_json, setup_json FROM mysteries WHERE code = ?")
      .bind(code)
      .first<{ case_json: string; setup_json: string }>();
    return row ? { code, case: JSON.parse(row.case_json), setup: JSON.parse(row.setup_json) } : null;
  }

  async saveMystery(m: Mystery): Promise<void> {
    await this.db
      .prepare("INSERT INTO mysteries (code, case_json, setup_json, created_at) VALUES (?, ?, ?, ?)")
      .bind(m.code, JSON.stringify(m.case), JSON.stringify(m.setup), Date.now())
      .run();
  }

  async getSession(id: string): Promise<SessionState | null> {
    const row = await this.db.prepare("SELECT state_json FROM sessions WHERE id = ?").bind(id).first<{ state_json: string }>();
    return row ? JSON.parse(row.state_json) : null;
  }

  async saveSession(s: SessionState): Promise<void> {
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO sessions (id, code, player, state_json, finished, won, messages_used, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, finished = excluded.finished,
           won = excluded.won, messages_used = excluded.messages_used, updated_at = excluded.updated_at`,
      )
      .bind(s.id, s.code, s.player, JSON.stringify(s), s.ending !== null ? 1 : 0, won(s) ? 1 : 0, s.messages_used, now, now)
      .run();
  }

  async countSessions(code: string): Promise<number> {
    const row = await this.db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE code = ?").bind(code).first<{ n: number }>();
    return Number(row?.n ?? 0);
  }

  async leaderboard(code: string): Promise<LeaderboardEntry[]> {
    const { results } = await this.db
      .prepare("SELECT player, finished, won, messages_used FROM sessions WHERE code = ? LIMIT 100")
      .bind(code)
      .all<{ player: string; finished: number; won: number; messages_used: number }>();
    return sortBoard(
      results.map((r) => ({ player: r.player, finished: !!r.finished, won: !!r.won, messages_used: r.messages_used })),
    );
  }
}
