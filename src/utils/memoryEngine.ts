import type {
  AgentCommandLog,
  AgentGoalItem,
  AgentMemoryState,
  FocusStrictness,
  LanguageMode,
  MemoryFact,
  MemoryTurn,
} from '../types/cricket';

export const MAX_EPISODIC_TURNS = 30;
export const MAX_PINNED_FACTS = 25;
export const MAX_GOALS = 12;

export function createDefaultMemoryState(): AgentMemoryState {
  return {
    focusStrictness: 'strict',
    contextWindowLimit: 16,
    goals: [],
    pinnedFacts: [
      {
        id: 'fact_default_1',
        content:
          'Stay strictly focused on the active user goal without mixing unrelated objectives.',
        category: 'rule',
        createdAt: new Date().toISOString(),
      },
    ],
    episodicTurns: [],
    rollingSummary: '',
    lastCompactedAt: null,
  };
}

export function clampContextWindowLimit(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 16;
  return Math.max(6, Math.min(24, Math.round(num)));
}

export function normalizeMemoryState(
  raw: Partial<AgentMemoryState> | undefined,
  existingLogs: AgentCommandLog[] = []
): AgentMemoryState {
  const base = createDefaultMemoryState();
  if (!raw) {
    const hydratedTurns: MemoryTurn[] = existingLogs
      .slice(0, 12)
      .reverse()
      .filter((l) => l.status === 'success')
      .map((l) => ({
        id: l.id,
        command: l.command,
        reply: l.reply,
        language: l.language,
        actions: l.executedActions ?? [],
        timestamp: l.timestamp,
      }));
    return {
      ...base,
      episodicTurns: hydratedTurns,
    };
  }

  const focusStrictness: FocusStrictness =
    raw.focusStrictness === 'balanced' ? 'balanced' : 'strict';
  const contextWindowLimit = clampContextWindowLimit(raw.contextWindowLimit);

  const goals: AgentGoalItem[] = Array.isArray(raw.goals)
    ? raw.goals.slice(0, MAX_GOALS)
    : [];
  // Guarantee at most 1 active goal so focus never splits
  let seenActive = false;
  const normalizedGoals = goals.map((g) => {
    if (g.status === 'active') {
      if (!seenActive) {
        seenActive = true;
        return g;
      }
      return { ...g, status: 'parked' as const };
    }
    return g;
  });

  const pinnedFacts: MemoryFact[] = Array.isArray(raw.pinnedFacts)
    ? raw.pinnedFacts.slice(0, MAX_PINNED_FACTS)
    : base.pinnedFacts;

  const episodicTurns: MemoryTurn[] = Array.isArray(raw.episodicTurns)
    ? raw.episodicTurns.slice(-MAX_EPISODIC_TURNS)
    : [];

  return {
    focusStrictness,
    contextWindowLimit,
    goals: normalizedGoals,
    pinnedFacts,
    episodicTurns,
    rollingSummary: typeof raw.rollingSummary === 'string' ? raw.rollingSummary : '',
    lastCompactedAt: raw.lastCompactedAt ?? null,
  };
}

export function getActiveGoal(memory: AgentMemoryState): AgentGoalItem | undefined {
  return memory.goals.find((g) => g.status === 'active');
}

export function setOrSwitchGoal(
  memory: AgentMemoryState,
  title: string,
  scopeNotes?: string,
  mode: 'activate' | 'park' = 'activate'
): { nextMemory: AgentMemoryState; goal: AgentGoalItem } {
  const cleanTitle = title.trim().slice(0, 140);
  if (!cleanTitle) {
    throw new Error('Goal title is required.');
  }
  const cleanNotes = scopeNotes?.trim().slice(0, 280) || undefined;
  const now = new Date().toISOString();

  const existingIdx = memory.goals.findIndex(
    (g) => g.title.toLowerCase() === cleanTitle.toLowerCase() && g.status !== 'completed'
  );

  let updatedGoals = memory.goals.map((g) => {
    if (mode === 'activate' && g.status === 'active') {
      return { ...g, status: 'parked' as const, updatedAt: now };
    }
    return g;
  });

  let targetGoal: AgentGoalItem;
  if (existingIdx !== -1) {
    targetGoal = {
      ...updatedGoals[existingIdx],
      title: cleanTitle,
      scopeNotes: cleanNotes ?? updatedGoals[existingIdx].scopeNotes,
      status: mode === 'activate' ? 'active' : 'parked',
      updatedAt: now,
    };
    updatedGoals[existingIdx] = targetGoal;
  } else {
    targetGoal = {
      id: `goal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      scopeNotes: cleanNotes,
      status: mode === 'activate' ? 'active' : 'parked',
      createdAt: now,
      updatedAt: now,
    };
    updatedGoals = [targetGoal, ...updatedGoals].slice(0, MAX_GOALS);
  }

  return {
    nextMemory: {
      ...memory,
      goals: updatedGoals,
    },
    goal: targetGoal,
  };
}

export function updateGoalStatus(
  memory: AgentMemoryState,
  goalId: string,
  action: 'activate' | 'park' | 'complete' | 'delete'
): AgentMemoryState {
  const now = new Date().toISOString();
  if (action === 'delete') {
    return {
      ...memory,
      goals: memory.goals.filter((g) => g.id !== goalId),
    };
  }

  const nextGoals = memory.goals.map((g) => {
    if (g.id === goalId) {
      return {
        ...g,
        status:
          action === 'activate'
            ? ('active' as const)
            : action === 'park'
              ? ('parked' as const)
              : ('completed' as const),
        updatedAt: now,
      };
    }
    if (action === 'activate' && g.status === 'active') {
      return { ...g, status: 'parked' as const, updatedAt: now };
    }
    return g;
  });

  return {
    ...memory,
    goals: nextGoals,
  };
}

export function upsertPinnedFact(
  memory: AgentMemoryState,
  content: string,
  category: MemoryFact['category'] = 'context'
): { nextMemory: AgentMemoryState; fact: MemoryFact } {
  const clean = content.trim().slice(0, 240);
  if (!clean) {
    throw new Error('Memory fact cannot be empty.');
  }
  const existing = memory.pinnedFacts.find(
    (f) => f.content.toLowerCase() === clean.toLowerCase()
  );
  if (existing) {
    return { nextMemory: memory, fact: existing };
  }
  const fact: MemoryFact = {
    id: `fact_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    content: clean,
    category,
    createdAt: new Date().toISOString(),
  };
  return {
    nextMemory: {
      ...memory,
      pinnedFacts: [fact, ...memory.pinnedFacts].slice(0, MAX_PINNED_FACTS),
    },
    fact,
  };
}

export function removePinnedFact(
  memory: AgentMemoryState,
  factId: string
): AgentMemoryState {
  return {
    ...memory,
    pinnedFacts: memory.pinnedFacts.filter((f) => f.id !== factId),
  };
}

export function compactOverflowTurns(
  existingSummary: string,
  evictedTurns: MemoryTurn[]
): string {
  if (evictedTurns.length === 0) return existingSummary;
  const snippets = evictedTurns.map((t) => {
    const goalTag = t.goalTitle ? `[Goal: ${t.goalTitle}] ` : '';
    const actTag = t.actions.length > 0 ? ` (${t.actions.slice(0, 2).join('; ')})` : '';
    return `${goalTag}User: "${t.command.slice(0, 80)}" -> Reply: "${t.reply.slice(0, 90)}"${actTag}`;
  });
  const combined = existingSummary
    ? `${existingSummary}\n${snippets.join('\n')}`
    : snippets.join('\n');
  // Keep rolling summary bounded (~1600 chars) retaining newest compacted insights
  if (combined.length <= 1600) return combined;
  return `...${combined.slice(combined.length - 1550)}`;
}

export function recordMemoryTurn(
  memory: AgentMemoryState,
  input: {
    id?: string;
    command: string;
    reply: string;
    language: LanguageMode;
    actions?: string[];
    timestamp?: string;
  }
): AgentMemoryState {
  const activeGoal = getActiveGoal(memory);
  const turn: MemoryTurn = {
    id: input.id || `turn_${Date.now()}`,
    command: input.command.trim().slice(0, 320),
    reply: input.reply.trim().slice(0, 420),
    language: input.language,
    actions: (input.actions ?? []).slice(0, 5),
    goalTitle: activeGoal?.title,
    timestamp: input.timestamp || new Date().toISOString(),
  };

  const allTurns = [...memory.episodicTurns, turn];
  const keepCap = Math.max(memory.contextWindowLimit, MAX_EPISODIC_TURNS);
  if (allTurns.length <= keepCap) {
    return {
      ...memory,
      episodicTurns: allTurns,
    };
  }

  const overflowCount = allTurns.length - keepCap;
  const evicted = allTurns.slice(0, overflowCount);
  const kept = allTurns.slice(overflowCount);
  return {
    ...memory,
    episodicTurns: kept,
    rollingSummary: compactOverflowTurns(memory.rollingSummary, evicted),
    lastCompactedAt: new Date().toISOString(),
  };
}

export function buildFocusedPromptContext(memory: AgentMemoryState): {
  memorySystemBlock: string;
  conversationHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
} {
  const activeGoal = getActiveGoal(memory);
  const parkedGoals = memory.goals.filter((g) => g.status === 'parked');

  const focusSection = activeGoal
    ? [
        `PRIMARY LOCKED GOAL: "${activeGoal.title}"`,
        activeGoal.scopeNotes ? `GOAL SCOPE: ${activeGoal.scopeNotes}` : '',
        memory.focusStrictness === 'strict'
          ? 'FOCUS DISCIPLINE (STRICT): Stay 100% focused on the PRIMARY LOCKED GOAL above. Do NOT mix in parked goals or unrequested side tasks. If the user asks about a parked goal, clarify or ask before switching.'
          : 'FOCUS DISCIPLINE (BALANCED): Prioritize the PRIMARY LOCKED GOAL, while supporting direct user requests cleanly without conflating separate objectives.',
      ]
        .filter(Boolean)
        .join('\n')
    : 'PRIMARY LOCKED GOAL: None currently locked (respond to the active user intent cleanly without inventing extra side goals).';

  const parkedSection =
    parkedGoals.length > 0
      ? `SEPARATE PARKED GOALS (DO NOT MIX INTO CURRENT TASK):\n${parkedGoals
          .map((g, i) => `${i + 1}. ${g.title}${g.scopeNotes ? ` (${g.scopeNotes})` : ''}`)
          .join('\n')}`
      : 'SEPARATE PARKED GOALS: None';

  const factsSection =
    memory.pinnedFacts.length > 0
      ? `LONG-TERM PINNED MEMORY & USER RULES (${memory.pinnedFacts.length}):\n${memory.pinnedFacts
          .map((f) => `- [${f.category}] ${f.content}`)
          .join('\n')}`
      : 'LONG-TERM PINNED MEMORY: None';

  const summarySection = memory.rollingSummary
    ? `EARLIER SESSION SUMMARY:\n${memory.rollingSummary}`
    : '';

  const windowTurns = memory.episodicTurns.slice(-memory.contextWindowLimit);
  const conversationHistory: Array<{
    role: 'user' | 'model';
    parts: Array<{ text: string }>;
  }> = [];

  for (const turn of windowTurns) {
    const goalPrefix = turn.goalTitle ? `[Goal: ${turn.goalTitle}] ` : '';
    conversationHistory.push({
      role: 'user',
      parts: [{ text: `${goalPrefix}${turn.command}` }],
    });
    const actionNote =
      turn.actions.length > 0 ? ` [Actions: ${turn.actions.join('; ')}]` : '';
    conversationHistory.push({
      role: 'model',
      parts: [{ text: `${turn.reply}${actionNote}` }],
    });
  }

  const memorySystemBlock = [
    `=== AGENT MEMORY & FOCUS LOCK (Window: ${windowTurns.length}/${memory.contextWindowLimit} turns) ===`,
    focusSection,
    parkedSection,
    factsSection,
    summarySection,
  ]
    .filter(Boolean)
    .join('\n\n');

  return { memorySystemBlock, conversationHistory };
}

export type MemoryIntent =
  | { type: 'inspect_memory' }
  | { type: 'remember_fact'; content: string }
  | { type: 'set_goal'; title: string }
  | { type: 'clear_goal' }
  | { type: 'none' };

export function detectMemoryIntent(command: string): MemoryIntent {
  const trimmed = command.trim();
  if (!trimmed) return { type: 'none' };

  if (
    /what (do you|is in your) remember|show (your )?memory|current (focus|goal)|تمہیں کیا یاد|یادداشت دکھاؤ|میموری دکھاؤ|موجودہ (فوکس|مقصد|ہدف) کیا/i.test(
      trimmed
    )
  ) {
    return { type: 'inspect_memory' };
  }

  const rememberUr = trimmed.match(/^(?:یہ\s+)?یاد\s+رکھو(?:\s+کہ)?\s*[:：-]?\s*(.+)$/i);
  if (rememberUr && rememberUr[1]?.trim()) {
    return { type: 'remember_fact', content: rememberUr[1].trim() };
  }

  const rememberEn = trimmed.match(/^(?:please\s+)?remember(?:\s+that)?\s*[:：-]?\s*(.+)$/i);
  if (rememberEn && rememberEn[1]?.trim()) {
    return { type: 'remember_fact', content: rememberEn[1].trim() };
  }

  const goalUr = trimmed.match(
    /^(?:میرا\s+(?:مقصد|ہدف|فوکس)|فوکس\s+(?:صرف\s+)?اس\s+پر\s+رکھو|فوکس\s+سیٹ\s+کرو)\s*[:：-]?\s*(.+)$/i
  );
  if (goalUr && goalUr[1]?.trim()) {
    return { type: 'set_goal', title: goalUr[1].trim() };
  }

  const goalEn = trimmed.match(
    /^(?:set|lock|switch)\s+(?:my\s+)?(?:goal|focus)(?:\s+to)?\s*[:：-]?\s*(.+)$/i
  );
  if (goalEn && goalEn[1]?.trim()) {
    return { type: 'set_goal', title: goalEn[1].trim() };
  }

  if (
    /^(?:clear|complete|finish)\s+(?:current\s+)?(?:goal|focus)$|^(?:مقصد|فوکس|ہدف)\s+(?:مکمل|ختم|صاف)$/i.test(
      trimmed
    )
  ) {
    return { type: 'clear_goal' };
  }

  return { type: 'none' };
}

export function formatMemoryStatusReply(
  memory: AgentMemoryState,
  language: LanguageMode
): string {
  const activeGoal = getActiveGoal(memory);
  const parkedCount = memory.goals.filter((g) => g.status === 'parked').length;
  const turnsCount = memory.episodicTurns.length;
  const factsCount = memory.pinnedFacts.length;

  if (language === 'ur') {
    const goalText = activeGoal
      ? `موجودہ لاک شدہ مقصد: "${activeGoal.title}"`
      : 'ابھی کوئی مخصوص مقصد لاک نہیں ہے';
    const factsPreview =
      memory.pinnedFacts.length > 0
        ? ` اہم نکات: ${memory.pinnedFacts
            .slice(0, 2)
            .map((f) => f.content)
            .join('؛ ')}۔`
        : '';
    return `${goalText}۔ میموری ونڈو میں ${turnsCount}/${memory.contextWindowLimit} حالیہ گفتگو اور ${factsCount} مستقل نکات محفوظ ہیں (${parkedCount} علیحدہ محفوظ مقاصد)۔${factsPreview}`;
  }

  const goalText = activeGoal
    ? `Locked primary goal: "${activeGoal.title}"`
    : 'No primary goal locked yet';
  return `${goalText}. Memory holds ${turnsCount}/${memory.contextWindowLimit} recent turns, ${factsCount} pinned facts, and ${parkedCount} parked goals (${memory.focusStrictness} focus mode).`;
}
