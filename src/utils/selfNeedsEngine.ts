import type {
  AgentSelfNeed,
  AgentSelfNeedsState,
  AppStore,
  BrowserResearchSource,
  LanguageMode,
} from '../types/cricket';
import { sanitizeDisplayHref } from './appConnectorHelpers';

export function createDefaultSelfNeedsState(): AgentSelfNeedsState {
  return {
    readinessScore: 50,
    lastAnalyzedAt: null,
    browserEnabled: true,
    needs: [],
    researchLogs: [],
  };
}

export function extractSafeWebSourcesFromChunks(
  chunks: unknown[] | undefined
): BrowserResearchSource[] {
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const out: BrowserResearchSource[] = [];

  for (const chunk of chunks) {
    if (!chunk || typeof chunk !== 'object') continue;
    const web = (chunk as { web?: { uri?: unknown; title?: unknown } }).web;
    if (!web || typeof web.uri !== 'string') continue;

    const safeUrl = sanitizeDisplayHref(web.uri);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);

    const rawTitle =
      typeof web.title === 'string' && web.title.trim()
        ? web.title.trim()
        : new URL(safeUrl).hostname;

    out.push({
      title: rawTitle.slice(0, 120),
      url: safeUrl,
    });
    if (out.length >= 8) break;
  }

  return out;
}

export function analyzeAgentSelfNeeds(
  store: AppStore,
  existingState?: AgentSelfNeedsState
): AgentSelfNeedsState {
  const now = new Date().toISOString();
  const prev = existingState ?? store.agentState.selfNeedsState ?? createDefaultSelfNeedsState();
  const prevById = new Map(prev.needs.map((n) => [n.id, n]));

  const skills = store.agentState.skills ?? [];
  const upgrades = store.agentState.upgrades ?? [];
  const linkedApps = store.linkedApps ?? [];
  const connectedRepos = store.connectedRepos ?? [];
  const researchLogs = prev.researchLogs ?? [];
  const memory = store.agentState.memory;

  const hasInstalledPredictor = upgrades.some(
    (u) => u.id === 'upg_run_predictor' && u.installed && u.enabled
  );
  const hasInstalledSuperOver = upgrades.some(
    (u) => u.id === 'upg_super_over' && u.installed && u.enabled
  );
  const hasDeathMatchupSkill = skills.some(
    (s) =>
      s.enabled &&
      (/death|matchup|strike|bowler/i.test(s.name) ||
        s.formulaType === 'death_over_strike_lab')
  );
  const hasBroadcasterSkill = skills.some(
    (s) =>
      s.enabled &&
      (s.category === 'broadcast' || /broadcast|ticker|obs/i.test(s.name))
  );
  const hasDataFeedLink = linkedApps.length > 0;
  const hasRepoLink = connectedRepos.length > 0;
  const hasWebResearch = researchLogs.length > 0;
  const hasPinnedRules = (memory?.pinnedFacts.length ?? 0) > 0;

  const buildCoreNeed = (
    spec: Omit<AgentSelfNeed, 'status' | 'updatedAt'> & {
      isSatisfied: boolean;
      defaultLinkedId?: string;
      defaultLinkedName?: string;
    }
  ): AgentSelfNeed => {
    const existing = prevById.get(spec.id);
    if (existing?.status === 'dismissed') {
      return existing;
    }
    const status =
      existing?.status === 'linked' || spec.isSatisfied ? 'linked' : 'needed';

    return {
      id: spec.id,
      title: spec.title,
      titleUr: spec.titleUr,
      category: spec.category,
      priority: spec.priority,
      status,
      reasonEn: spec.reasonEn,
      reasonUr: spec.reasonUr,
      recommendedActionType: spec.recommendedActionType,
      searchQuery: spec.searchQuery,
      linkedItemId:
        existing?.linkedItemId ??
        (spec.isSatisfied ? spec.defaultLinkedId : undefined),
      linkedItemName:
        existing?.linkedItemName ??
        (spec.isSatisfied ? spec.defaultLinkedName : undefined),
      researchSummaryEn: existing?.researchSummaryEn,
      researchSummaryUr: existing?.researchSummaryUr,
      sourceUrls: existing?.sourceUrls,
      origin: 'system',
      updatedAt: existing?.updatedAt ?? now,
    };
  };

  const coreNeeds: AgentSelfNeed[] = [
    buildCoreNeed({
      id: 'need_web_tactics_research',
      title: 'Live Web Cricket Analytics & Rule Knowledge',
      titleUr: 'لائیو ویب کرکٹ تجزیہ اور تازہ قوانین کا علم',
      category: 'web_knowledge',
      priority: 'high',
      reasonEn:
        'Needs live browser search access to verify latest ICC playing conditions, pitch reports, and modern cricket AI metrics.',
      reasonUr:
        'بہتر تجزیے کے لیے ایجنٹ کو تازہ ICC قوانین، پچ رپورٹس اور جدید کرکٹ میٹرکس ویب سے تلاش کرنے کی ضرورت ہے۔',
      recommendedActionType: 'web_research',
      searchQuery:
        'latest T20 cricket analytics win probability DLS death overs metrics',
      isSatisfied: hasWebResearch,
      defaultLinkedId: researchLogs[0]?.id,
      defaultLinkedName: researchLogs[0]?.query,
    }),
    buildCoreNeed({
      id: 'need_projected_score_tool',
      title: 'Projected Score & Death-Over Predictor Tool',
      titleUr: 'متوقع اسکور اور ڈیتھ اوورز پیش گوئی ٹول',
      category: 'tool_upgrade',
      priority: 'high',
      reasonEn:
        'Unlocks multi-rate projected final score bands (Current RR, +1.5 RPO, +3.0 RPO) for sharper live match forecasting.',
      reasonUr:
        'لائیو میچ کے دوران مختلف رن ریٹس کے مطابق حتمی اسکور کی درست پیش گوئی کے لیے یہ ٹول انسٹال اور لنک ہونا چاہیے۔',
      recommendedActionType: 'tool_upgrade',
      searchQuery:
        'cricket T20 projected score calculation resource model run rate',
      isSatisfied: hasInstalledPredictor,
      defaultLinkedId: 'upg_run_predictor',
      defaultLinkedName: 'Projected Score & Death-Over Predictor',
    }),
    buildCoreNeed({
      id: 'need_live_data_feed',
      title: 'External Live Cricket Data Feed / App Benchmark Link',
      titleUr: 'بیرونی لائیو کرکٹ ڈیٹا فیڈ یا ایپ لنک',
      category: 'data_feed',
      priority: 'high',
      reasonEn:
        'Connect an external scoreboard URL or JSON API feed so the agent compares live match telemetry and learns real-world features.',
      reasonUr:
        'بیرونی اسکور ایپ یا لائیو API لنک ہونے سے ایجنٹ زیادہ درست موازنہ اور حقیقی وقت میں ڈیٹا اپڈیٹ کر سکتا ہے۔',
      recommendedActionType: 'app_link',
      searchQuery: 'public cricket live score api json cricbuzz espncricinfo',
      isSatisfied: hasDataFeedLink,
      defaultLinkedId: linkedApps[0]?.id,
      defaultLinkedName: linkedApps[0]?.name,
    }),
    buildCoreNeed({
      id: 'need_super_over_tool',
      title: 'Super Over Tie-Breaker Strategist Module',
      titleUr: 'سپر اوور ٹائی بریکر اسٹریٹیجی ماڈیول',
      category: 'tool_upgrade',
      priority: 'medium',
      reasonEn:
        'Needed to automate batter trio and death-bowler selection when matches finish in a tie.',
      reasonUr:
        'میچ برابر ہونے کی صورت میں بہترین بلے باز اور باؤلر منتخب کرنے کے لیے سپر اوور ماڈیول درکار ہے۔',
      recommendedActionType: 'tool_upgrade',
      searchQuery: 'ICC super over cricket rules strategy bowler selection',
      isSatisfied: hasInstalledSuperOver,
      defaultLinkedId: 'upg_super_over',
      defaultLinkedName: 'Super Over Tie-Breaker Simulator',
    }),
    buildCoreNeed({
      id: 'need_bowler_matchup_skill',
      title: 'Death-Over & Bowler Matchup Intelligence Skill',
      titleUr: 'ڈیتھ اوورز اور باؤلر میچ اپ انٹیلی جنس سکل',
      category: 'skill',
      priority: 'medium',
      reasonEn:
        'Improves tactical bowling & batting recommendations by evaluating left/right matchups and death-over economy rates.',
      reasonUr:
        'بیٹر بمقابلہ باؤلر میچ اپ اور آخری اوورز کے اکانومی ریٹ پر بہتر مشورے دینے کے لیے یہ سکل فعال ہونا ضروری ہے۔',
      recommendedActionType: 'skill',
      searchQuery: 'T20 death over bowling matchup analytics strike rate',
      isSatisfied: hasDeathMatchupSkill,
      defaultLinkedId: skills.find((s) =>
        /death|matchup|strike|bowler/i.test(s.name)
      )?.id,
      defaultLinkedName: skills.find((s) =>
        /death|matchup|strike|bowler/i.test(s.name)
      )?.name,
    }),
    buildCoreNeed({
      id: 'need_broadcast_director_skill',
      title: 'Automated Broadcast & Milestone Ticker Skill',
      titleUr: 'خودکار براڈکاسٹ اور مائیل اسٹون ٹکر سکل',
      category: 'skill',
      priority: 'low',
      reasonEn:
        'Links commentary milestones (50s, 100s, partnerships) directly to TV lower-third graphics automatically.',
      reasonUr:
        'ففٹی، سنچری اور پارٹنرشپ ریکارڈز کو خودکار طور پر ٹی وی براڈکاسٹ پٹی میں دکھانے کے لیے یہ سکل کارآمد ہے۔',
      recommendedActionType: 'skill',
      searchQuery: 'cricket live broadcast scorebug lower third automation',
      isSatisfied: hasBroadcasterSkill,
      defaultLinkedId: skills.find((s) => s.category === 'broadcast')?.id,
      defaultLinkedName: skills.find((s) => s.category === 'broadcast')?.name,
    }),
    buildCoreNeed({
      id: 'need_repo_code_link',
      title: 'External App Code Repository Connection',
      titleUr: 'بیرونی ایپ کوڈ ریپوزٹری کنکشن',
      category: 'integration',
      priority: 'low',
      reasonEn:
        'Connect an external GitHub repo or code module so the agent can read functions directly and perform code comparisons.',
      reasonUr:
        'کسی بھی دوسری کرکٹ ایپ کی ریپوزٹری جوڑنے سے ایجنٹ براہِ راست فنکشنز پڑھ کر ان کا موازنہ اور اپڈیٹ کر سکتا ہے۔',
      recommendedActionType: 'app_link',
      searchQuery: 'open source cricket scoreboard react typescript github',
      isSatisfied: hasRepoLink,
      defaultLinkedId: connectedRepos[0]?.id,
      defaultLinkedName: connectedRepos[0]?.name,
    }),
  ];

  // Keep any AI-discovered or custom needs alongside deterministic needs
  const coreIds = new Set(coreNeeds.map((n) => n.id));
  const customNeeds = prev.needs.filter((n) => !coreIds.has(n.id));
  const allNeeds = [...customNeeds, ...coreNeeds];

  const activePool = allNeeds.filter((n) => n.status !== 'dismissed');
  const linkedCount = activePool.filter((n) => n.status === 'linked').length;
  const baseHealthBonus = hasPinnedRules ? 10 : 0;
  const ratioScore =
    activePool.length > 0
      ? Math.round((linkedCount / activePool.length) * 90)
      : 90;
  const readinessScore = Math.min(100, Math.max(20, ratioScore + baseHealthBonus));

  return {
    readinessScore,
    lastAnalyzedAt: now,
    browserEnabled: prev.browserEnabled ?? true,
    needs: allNeeds,
    researchLogs: researchLogs.slice(0, 12),
  };
}

export function normalizeSelfNeedsState(
  state: AgentSelfNeedsState | undefined,
  store: AppStore
): AgentSelfNeedsState {
  const base = state ?? createDefaultSelfNeedsState();
  return analyzeAgentSelfNeeds(store, {
    readinessScore: typeof base.readinessScore === 'number' ? base.readinessScore : 50,
    lastAnalyzedAt: base.lastAnalyzedAt ?? null,
    browserEnabled: typeof base.browserEnabled === 'boolean' ? base.browserEnabled : true,
    needs: Array.isArray(base.needs) ? base.needs : [],
    researchLogs: Array.isArray(base.researchLogs) ? base.researchLogs : [],
  });
}

export function isSelfNeedsQuery(command: string): boolean {
  const c = command.trim();
  return /مزید\s*کیا\s*(کیا\s*)?درکار|تمہیں\s*کیا\s*(کچھ\s*)?(چاہیے|درکار)|بہتر\s*(کام|بنانے)\s*کے\s*لیے\s*کیا|اپنی\s*(ضروریات|کمی|خامیاں)|what\s+(else\s+)?do\s+you\s+need|what\s+tools\s+or\s+skills\s+do\s+you\s+need|analyze\s+your\s+(needs|gaps)|self[- ]?needs|readiness\s+audit/i.test(
    c
  );
}

export type BrowserOrLinkIntent =
  | { type: 'none' }
  | { type: 'browse_web'; query: string; targetUrl?: string }
  | { type: 'auto_link_needs'; goal?: string };

export function detectBrowserResearchIntent(
  command: string
): BrowserOrLinkIntent {
  const c = command.trim();
  const urlMatch = c.match(/https?:\/\/[^\s"'<>]+/i);
  const candidateUrl = urlMatch ? urlMatch[0] : undefined;

  if (
    /ضروری\s*(سکلز?|ٹولز?).*(لنک|جوڑ)|خود\s*کو\s*لنک|درکار\s*(سکل|ٹول).*شامل|auto[- ]?link\s+(needed\s+)?(skills?|tools?)|link\s+(yourself\s+with\s+)?needed\s+(skills?|tools?)/i.test(
      c
    )
  ) {
    return { type: 'auto_link_needs', goal: c };
  }

  if (
    /براؤزر\s*(سے|پر|میں|کے\s*ذریعے)|انٹرنیٹ\s*(سے|پر)\s*(تلاش|سرچ|معلومات)|ویب\s*(سرچ|براؤز|تلاش)|browse\s+(the\s+)?web|search\s+(the\s+)?(web|internet|online|browser)\s+(for|about)?|web\s+research/i.test(
      c
    )
  ) {
    return {
      type: 'browse_web',
      query: c,
      targetUrl: candidateUrl,
    };
  }

  return { type: 'none' };
}

export function formatSelfNeedsSummary(
  state: AgentSelfNeedsState,
  lang: LanguageMode
): string {
  const pending = state.needs.filter((n) => n.status === 'needed');
  const linked = state.needs.filter((n) => n.status === 'linked');

  if (lang === 'ur') {
    if (pending.length === 0) {
      return `ایجنٹ کی تیاری کا اسکور ${state.readinessScore}% ہے اور تمام بنیادی سکلز اور ٹولز (${linked.length}) منسلک ہو چکے ہیں۔ آپ مزید بہتری کے لیے براؤزر ریسرچ یا ڈیپ آڈٹ چلا سکتے ہیں۔`;
    }
    const topTitles = pending
      .slice(0, 3)
      .map((n) => `"${n.titleUr}"`)
      .join('، ');
    return `ایجنٹ کی موجودہ تیاری ${state.readinessScore}% ہے۔ مزید بہتر کام کرنے کے لیے ابھی ${pending.length} اہم چیزیں درکار ہیں، جن میں سرِفہرست ${topTitles} شامل ہیں۔ براؤزر ریسرچ یا "Auto-Link" کے ذریعے انہیں فوراً جوڑا جا سکتا ہے۔`;
  }

  if (pending.length === 0) {
    return `Agent readiness is ${state.readinessScore}% with all ${linked.length} identified capabilities linked. You can run an AI Deep Audit or Browser Research anytime to discover advanced tools.`;
  }
  const topEn = pending
    .slice(0, 3)
    .map((n) => `"${n.title}"`)
    .join(', ');
  return `Agent readiness is ${state.readinessScore}%. ${pending.length} improvements are currently needed to perform better — top items: ${topEn}. Use Browser Research or Auto-Link to acquire and connect them.`;
}

export function parseGroundedResearchText(
  rawText: string,
  fallbackQuery: string
): {
  summaryEn: string;
  summaryUr: string;
  keyFindings: string[];
  recommendedSkillsOrTools: string[];
} {
  const clean = rawText.trim();
  const extractSection = (label: string, nextLabels: string[]): string => {
    const escapedNext = nextLabels.join('|');
    const regex = new RegExp(
      `(?:^|\\n)\\s*(?:\\*\\*)?${label}(?:\\*\\*)?\\s*:\\s*([\\s\\S]*?)(?=\\n\\s*(?:\\*\\*)?(?:${escapedNext})(?:\\*\\*)?\\s*:|$)`,
      'i'
    );
    const m = clean.match(regex);
    return m ? m[1].trim() : '';
  };

  const enBlock = extractSection('EN_SUMMARY', [
    'UR_SUMMARY',
    'FINDINGS',
    'TOOLS',
  ]);
  const urBlock = extractSection('UR_SUMMARY', [
    'FINDINGS',
    'TOOLS',
    'EN_SUMMARY',
  ]);
  const findingsBlock = extractSection('FINDINGS', [
    'TOOLS',
    'EN_SUMMARY',
    'UR_SUMMARY',
  ]);
  const toolsBlock = extractSection('TOOLS', [
    'EN_SUMMARY',
    'UR_SUMMARY',
    'FINDINGS',
  ]);

  const toLines = (block: string, max: number): string[] =>
    block
      .split(/\n+/)
      .map((l) => l.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean)
      .slice(0, max);

  const keyFindings =
    toLines(findingsBlock, 4).length > 0
      ? toLines(findingsBlock, 4)
      : clean
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter((s) => s.length > 15)
          .slice(0, 3);

  const recommendedSkillsOrTools =
    toLines(toolsBlock, 3).length > 0
      ? toLines(toolsBlock, 3)
      : [fallbackQuery.slice(0, 48) || 'Web-Grounded Analytics Skill'];

  const summaryEn =
    enBlock ||
    keyFindings.slice(0, 2).join(' ') ||
    'Completed live browser research to gather web-grounded insights.';
  const summaryUr =
    urBlock ||
    'ایجنٹ کی بہتری کے لیے براؤزر کے ذریعے آن لائن سرچ کر کے تازہ معلومات حاصل کر لی گئی ہیں۔';

  return {
    summaryEn: summaryEn.slice(0, 420),
    summaryUr: summaryUr.slice(0, 420),
    keyFindings,
    recommendedSkillsOrTools,
  };
}
