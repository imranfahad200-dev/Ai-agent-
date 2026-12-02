import type { AgentTraceStep, LanguageMode } from '../types/cricket';

export function formatElapsedTime(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  if (safe < 1000) {
    return `${safe}ms`;
  }
  return `${(safe / 1000).toFixed(1)}s`;
}

export function upsertTraceStep(
  steps: AgentTraceStep[],
  incoming: AgentTraceStep
): AgentTraceStep[] {
  const idx = steps.findIndex(
    (s) => s.id === incoming.id || s.phase === incoming.phase
  );
  if (idx === -1) {
    return [...steps, incoming];
  }
  const next = [...steps];
  next[idx] = { ...next[idx], ...incoming };
  return next;
}

export function getHeadlineTraceStep(
  steps: AgentTraceStep[],
  language: LanguageMode
): string {
  if (steps.length === 0) {
    return language === 'ur'
      ? 'کمانڈ کا جائزہ لیا جا رہا ہے...'
      : 'Analyzing command...';
  }
  const active = [...steps].reverse().find((s) => s.status === 'active');
  const target = active ?? steps[steps.length - 1];
  const label = language === 'ur' ? target.labelUr : target.labelEn;
  const detail = language === 'ur' ? target.detailUr : target.detailEn;
  return detail ? `${label}: ${detail}` : label;
}

/**
 * Extracts the streaming `"reply"` field from partial JSON output emitted by
 * `generateContentStream` so the UI can show words in real time before JSON completes.
 */
export function extractPartialJsonReply(rawJsonChunk: string): string {
  if (!rawJsonChunk) return '';
  const keyMatch = rawJsonChunk.match(/"reply"\s*:\s*"/);
  if (!keyMatch || keyMatch.index === undefined) {
    return '';
  }
  const start = keyMatch.index + keyMatch[0].length;
  let out = '';
  let i = start;
  while (i < rawJsonChunk.length) {
    const ch = rawJsonChunk[i];
    if (ch === '"') {
      break;
    }
    if (ch === '\\') {
      if (i + 1 >= rawJsonChunk.length) {
        break;
      }
      const next = rawJsonChunk[i + 1];
      if (next === 'n') {
        out += '\n';
        i += 2;
        continue;
      }
      if (next === 't') {
        out += ' ';
        i += 2;
        continue;
      }
      if (next === '"' || next === '\\' || next === '/') {
        out += next;
        i += 2;
        continue;
      }
      if (next === 'u' && i + 5 < rawJsonChunk.length) {
        const hex = rawJsonChunk.slice(i + 2, i + 6);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += String.fromCharCode(parseInt(hex, 16));
          i += 6;
          continue;
        }
      }
      out += next;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

export interface ParsedSseEvent {
  event: string;
  data: unknown;
}

export function parseSseChunks(buffer: string): {
  events: ParsedSseEvent[];
  rest: string;
} {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const frames = normalized.split('\n\n');
  const rest = frames.pop() ?? '';
  const events: ParsedSseEvent[] = [];

  for (const frame of frames) {
    const trimmed = frame.trim();
    if (!trimmed) continue;
    let eventName = 'message';
    const dataLines: string[] = [];

    for (const line of trimmed.split('\n')) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim() || 'message';
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length === 0) continue;
    const rawData = dataLines.join('\n');
    try {
      events.push({ event: eventName, data: JSON.parse(rawData) });
    } catch {
      events.push({ event: eventName, data: rawData });
    }
  }

  return { events, rest };
}
