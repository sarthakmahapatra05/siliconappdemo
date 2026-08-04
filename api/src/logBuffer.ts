/**
 * In-memory ring buffer for the developer dashboard's log viewer.
 *
 * The previous implementation appended to `app.log` on disk and read it back.
 * That works on a long-lived VM but not on Render/Fly/Railway, where the
 * container filesystem is ephemeral — the file is wiped on every deploy and
 * every cold start, so the log panel would come back empty.
 */

export interface LogEntry {
  id: number;
  timestamp: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

const MAX_ENTRIES = 500;
const buffer: LogEntry[] = [];
let nextId = 1;

export function pushLog(level: LogEntry['level'], message: string): LogEntry {
  const entry: LogEntry = {
    id: nextId++,
    timestamp: new Date().toISOString(),
    level,
    message,
  };
  buffer.push(entry);
  if (buffer.length > MAX_ENTRIES) {
    buffer.splice(0, buffer.length - MAX_ENTRIES);
  }
  return entry;
}

/** Most recent entries first — the order the dashboard renders them in. */
export function getLogs(limit = 50): LogEntry[] {
  return buffer.slice(-limit).reverse();
}

export function logCount(): number {
  return buffer.length;
}
