import type {
  CentralIntelligenceConfig,
  ChildAgentSpecialty,
  ChildAgentTool,
  CorePersonaMode,
  CoreReasoningDepth,
  EngineeredFileSpec,
  IntentClassificationResult,
  LanguageMode,
  SoftwareBlueprintArtifact,
  SpawnedAgent,
} from '../types/cricket';
import { buildIsolatedNamespace } from './appMemoryVault';
import { sanitizeSlug } from './selfEvolutionEngine';

export function createDefaultCentralCoreConfig(): CentralIntelligenceConfig {
  return {
    coreName: 'CricAgent Nexus Core',
    personaMode: 'universal_architect',
    reasoningDepth: 'adaptive',
    universalSearchGrounding: true,
    autoSoftwareEngineer: true,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeCentralCoreConfig(
  cfg?: Partial<CentralIntelligenceConfig>
): CentralIntelligenceConfig {
  const defaults = createDefaultCentralCoreConfig();
  if (!cfg) return defaults;

  const validPersona: CorePersonaMode[] = [
    'universal_architect',
    'software_engineer',
    'cricket_specialist',
  ];
  const validDepth: CoreReasoningDepth[] = ['adaptive', 'fast', 'deep'];

  return {
    coreName:
      typeof cfg.coreName === 'string' && cfg.coreName.trim()
        ? cfg.coreName.trim().slice(0, 60)
        : defaults.coreName,
    personaMode: validPersona.includes(cfg.personaMode as CorePersonaMode)
      ? (cfg.personaMode as CorePersonaMode)
      : defaults.personaMode,
    reasoningDepth: validDepth.includes(cfg.reasoningDepth as CoreReasoningDepth)
      ? (cfg.reasoningDepth as CoreReasoningDepth)
      : defaults.reasoningDepth,
    universalSearchGrounding:
      typeof cfg.universalSearchGrounding === 'boolean'
        ? cfg.universalSearchGrounding
        : defaults.universalSearchGrounding,
    autoSoftwareEngineer:
      typeof cfg.autoSoftwareEngineer === 'boolean'
        ? cfg.autoSoftwareEngineer
        : defaults.autoSoftwareEngineer,
    lastClassifiedIntent: cfg.lastClassifiedIntent,
    updatedAt: cfg.updatedAt ?? defaults.updatedAt,
  };
}

export interface IntentClassificationContext {
  spawnedAgents: SpawnedAgent[];
  linkedAppsCount: number;
  connectedReposCount: number;
  personaMode: CorePersonaMode;
  reasoningDepth?: CoreReasoningDepth;
}

const CRICKET_DOMAIN_REGEX =
  /\b(score|runs?|six|four|wicket|over|ball|match|innings|batter|batsman|bowler|strike\s*rate|nrr|net\s*run\s*rate|ticker|broadcast|sponsor|overlay|cric|psl|ipl|t20|odi|super\s*over|powerplay|death\s*over|benchmark|stumps|cricclubs|cricinfo)\b|اسکور|رنز|چوکا|چھکا|وکٹ|اوور|میچ|اننگز|بلے\s*باز|باؤلر|براڈکاسٹ|ٹکر|کرکٹ|پاور\s*پلے|اسٹرائیک\s*ریٹ/i;

const SELF_UPGRADE_OR_UI_REGEX =
  /خود کو اپ\s?گریڈ|اپ\s?گریڈ کرو|upgrade yourself|self[- ]?upgrade|redesign.*console|command console.*design|کمانڈ کنسول.*ڈیزائن/i;

const REPO_OPS_REGEX =
  /\b(github|repo|repository|pull\s*request|commit|refactor\s*repo)\b|ریپوزٹری|ری\s*پوسٹری|گٹ\s*ہب/i;

const CREATE_CHILD_AGENT_REGEX =
  /(?:اپنے\s*جیسا|نیا|مزید)\s*(?:[\u0600-\u06FFa-zA-Z0-9\s-]{0,50})\s*(?:ایجنٹ|ایجینٹ)|(?:create|spawn|build|generate|architect|make)\s+(?:an?\s+|new\s+|another\s+|more\s+)?(?:[a-zA-Z0-9\s&-]{0,50}\s+)?(?:autonomous\s+|child\s+|sub[- ]?)?agents?(?:\s+like\s+yourself)?\b|(?:ایجنٹ|ایجینٹ)\s*(?:بناؤ|بنائیں|بنا\s*دو)|نیا\s*ایجنٹ/i;

const SOFTWARE_ENGINEER_APP_REGEX =
  /(?:سافٹ\s*ویئر|ویب\s*ایپ|موبائل\s*ایپ|ڈیش\s*بورڈ|ٹول|سسٹم|ایپلی\s*کیشن|ایپ)\s*(?:بنا|تیار|ڈیزائن|انجینئر|کوڈ|لکھ|لانچ)|(?:build|engineer|architect|create|develop|code|scaffold|generate)\s+(?:a\s+|an\s+|new\s+|full[- ]?stack\s+|complete\s+)?(?:[a-zA-Z0-9\s&/+-]{0,60}\s+)?(?:software|web\s*app|app|application|saas|dashboard|tracker|calculator|planner|inventory|crm|api|portal|tool|system)\b/i;

const WORLD_KNOWLEDGE_QUESTION_REGEX =
  /^(?:what|who|why|how|when|where|which|explain|compare|summarize|define|tell me|latest|current|difference between)\b|کیا\s*ہے|کون\s*ہے|کیوں|کیسے|بتاؤ|بتائیں|معلومات|تاریخ|وضاحت|تازہ\s*ترین|فرق\s*بتا|مختصراً/i;

export function classifyCommandIntentAndTarget(
  command: string,
  context: IntentClassificationContext
): IntentClassificationResult {
  const trimmed = command.trim();
  const depthSetting = context.reasoningDepth ?? 'adaptive';
  const highDepth = depthSetting === 'deep';
  const lowDepth = depthSetting === 'fast';

  // 1. Check explicit delegation to an existing spawned child agent by name
  const activeAgents = (context.spawnedAgents ?? []).filter(
    (a) => a.status === 'active'
  );
  for (const agent of activeAgents) {
    const names = [agent.name, agent.nameUr]
      .map((n) => n.trim())
      .filter((n) => n.length >= 3);
    const matchedName = names.find((name) =>
      trimmed.toLowerCase().includes(name.toLowerCase())
    );
    const hasDelegationCue =
      /(?:ask|tell|run|use|delegate|via|@|سے|کو\s*کہو|چلاؤ|کرو|پوچھو)/i.test(
        trimmed
      ) || trimmed.toLowerCase().startsWith(agent.name.toLowerCase());
    if (matchedName && hasDelegationCue && !CREATE_CHILD_AGENT_REGEX.test(trimmed)) {
      return {
        intentType: 'delegate_child_agent',
        targetEntity: agent.name,
        needsLiveWorldSearch: agent.toolsEnabled.includes('google_search'),
        recommendedThinkingDepth: lowDepth ? 'low' : 'high',
        confidence: 0.94,
        goalSummaryEn: `Delegate task to child agent "${agent.name}" (${agent.role})`,
        goalSummaryUr: `ذیلی ایجنٹ "${agent.nameUr || agent.name}" کو یہ کام تفویض کیا جا رہا ہے`,
        cleanQuery: trimmed,
      };
    }
  }

  // 2. Spawning a new autonomous child agent like itself
  if (CREATE_CHILD_AGENT_REGEX.test(trimmed)) {
    return {
      intentType: 'create_child_agent',
      targetEntity: 'Child Agent Architect',
      needsLiveWorldSearch: false,
      recommendedThinkingDepth: lowDepth ? 'low' : 'high',
      confidence: 0.95,
      goalSummaryEn: 'Design and spawn a new specialized autonomous child agent',
      goalSummaryUr: 'اپنے جیسا ایک نیا خود مختار ذیلی ایجنٹ تخلیق کرنا',
      cleanQuery: trimmed,
    };
  }

  // 3. Self-evolution / UI redesign / repo operations
  if (SELF_UPGRADE_OR_UI_REGEX.test(trimmed)) {
    return {
      intentType: 'self_evolution',
      targetEntity: 'CricAgent Evolution Engine',
      needsLiveWorldSearch: false,
      recommendedThinkingDepth: lowDepth ? 'low' : 'high',
      confidence: 0.92,
      goalSummaryEn: 'Evolve CricAgent Studio code or interface',
      goalSummaryUr: 'ایجنٹ کے اپنے کوڈ یا انٹرفیس کو اپ گریڈ کرنا',
      cleanQuery: trimmed,
    };
  }

  if (REPO_OPS_REGEX.test(trimmed)) {
    return {
      intentType: 'code_repo_ops',
      targetEntity: 'Connected Code Repositories',
      needsLiveWorldSearch: false,
      recommendedThinkingDepth: highDepth ? 'high' : 'low',
      confidence: 0.89,
      goalSummaryEn: 'Analyze or modify connected code repositories',
      goalSummaryUr: 'منسلک کوڈ ریپوزٹری کا تجزیہ یا تبدیلی کرنا',
      cleanQuery: trimmed,
    };
  }

  // 4. Software Engineer App Builder (only when user asks to build/engineer a new app, not live scoring)
  const hasCricketScoringCue =
    /\b(score\s+a?\s*[0-6]|add\s+wicket|create\s+(?:a\s+)?(?:t20|odi|t10)?\s*match|update\s+(?:live\s+)?broadcast)\b|اسکور میں|چوکا|چھکا|وکٹ شامل|نیا میچ بنا|ٹکر کو/i.test(
      trimmed
    );
  const mentionsCloningLinked =
    /(?:کلون|کاپی|نقل).*(?:ایپ|لنکڈ|ریپو)|clone\s+(?:linked\s+app|repo)/i.test(
      trimmed
    );

  if (
    SOFTWARE_ENGINEER_APP_REGEX.test(trimmed) &&
    !hasCricketScoringCue &&
    !mentionsCloningLinked
  ) {
    return {
      intentType: 'software_engineer_app',
      targetEntity: 'Software Engineering Studio',
      needsLiveWorldSearch: false,
      recommendedThinkingDepth: lowDepth ? 'low' : 'high',
      confidence: 0.93,
      goalSummaryEn: 'Architect multi-file source code & launch live working app',
      goalSummaryUr: 'سافٹ ویئر انجینئر کے طور پر مکمل ایپ کوڈ اور لائیو ورکنگ ایپ بنانا',
      cleanQuery: trimmed,
    };
  }

  // 5. General / World Knowledge vs Cricket Domain Operations
  const isCricket = CRICKET_DOMAIN_REGEX.test(trimmed);
  const isQuestionOrKnowledge =
    WORLD_KNOWLEDGE_QUESTION_REGEX.test(trimmed) ||
    trimmed.includes('?') ||
    trimmed.includes('؟');

  if (
    !isCricket &&
    (isQuestionOrKnowledge ||
      context.personaMode === 'universal_architect' ||
      context.personaMode === 'software_engineer')
  ) {
    // Broad non-cricket instructions & knowledge queries go through Nexus Universal Grounded Core
    const isShortGreeting = trimmed.length < 18 && !isQuestionOrKnowledge;
    return {
      intentType: 'world_knowledge',
      targetEntity: 'Universal Knowledge & Grounding Core',
      needsLiveWorldSearch: !isShortGreeting,
      recommendedThinkingDepth:
        lowDepth ? 'low' : highDepth || isQuestionOrKnowledge ? 'high' : 'low',
      confidence: isQuestionOrKnowledge ? 0.91 : 0.82,
      goalSummaryEn:
        'Understand intent & answer accurately using verified universal knowledge',
      goalSummaryUr: 'ہدایت کا مقصد سمجھ کر درست عالمی معلومات کے ساتھ جواب دینا',
      cleanQuery: trimmed,
    };
  }

  return {
    intentType: 'cricket_ops',
    targetEntity: 'Cricket Match & Studio Operations',
    needsLiveWorldSearch: false,
    recommendedThinkingDepth: highDepth ? 'high' : 'low',
    confidence: isCricket ? 0.94 : 0.78,
    goalSummaryEn: 'Execute cricket scoring, stats, broadcast, or studio actions',
    goalSummaryUr: 'لائیو کرکٹ اسکورنگ، اعداد و شمار یا براڈکاسٹ عمل انجام دینا',
    cleanQuery: trimmed,
  };
}

export function inferChildAgentSpecialty(prompt: string): ChildAgentSpecialty {
  if (/security|audit|qa|test|bug|سکیورٹی|آڈٹ|ٹیسٹ/i.test(prompt)) {
    return 'qa_security';
  }
  if (/research|web|search|news|data|analyst|تحقیق|ریسرچ|تجزیہ/i.test(prompt)) {
    return 'research_analyst';
  }
  if (/cricket|tactics|bowler|match|کرکٹ|میچ|باؤلر/i.test(prompt)) {
    return 'cricket_tactician';
  }
  if (/architect|design|product|ui|ux|آرکیٹیکٹ|ڈیزائن/i.test(prompt)) {
    return 'product_architect';
  }
  if (/software|code|engineer|app|api|سافٹ|کوڈ|ایپ|انجینئر/i.test(prompt)) {
    return 'software_engineer';
  }
  return 'software_engineer';
}

export function buildSpawnedAgentRecord(
  params: {
    name?: string;
    nameUr?: string;
    role?: string;
    roleUr?: string;
    specialty?: ChildAgentSpecialty;
    systemInstruction?: string;
    toolsEnabled?: ChildAgentTool[];
    pinnedKnowledge?: string[];
    parentAgentVersion: string;
  },
  existingIndex = 0
): SpawnedAgent {
  const now = new Date().toISOString();
  const specialty = params.specialty ?? 'software_engineer';
  const defaultNames: Record<ChildAgentSpecialty, { en: string; ur: string; roleEn: string; roleUr: string }> = {
    software_engineer: {
      en: 'Nexus App Engineer',
      ur: 'نیکسس ایپ انجینئر',
      roleEn: 'Full-Stack App Builder & Code Architect',
      roleUr: 'فل اسٹیک ایپ بلڈر اور کوڈ آرکیٹیکٹ',
    },
    research_analyst: {
      en: 'Atlas Knowledge Analyst',
      ur: 'اٹلس ریسرچ اینالسٹ',
      roleEn: 'Real-Time Web Grounding & Research Specialist',
      roleUr: 'لائیو ویب ریسرچ اور حقائق کا ماہر',
    },
    qa_security: {
      en: 'Sentinel QA & Security Agent',
      ur: 'سینٹینل سکیورٹی اور کوالٹی ایجنٹ',
      roleEn: 'Code Quality, Security Audit & Test Reviewer',
      roleUr: 'کوڈ آڈٹ، سکیورٹی اور ٹیسٹنگ ماہر',
    },
    product_architect: {
      en: 'Studio Product Architect',
      ur: 'اسٹوڈیو پروڈکٹ آرکیٹیکٹ',
      roleEn: 'UX Flow, Data Modeling & System Design Agent',
      roleUr: 'سسٹم ڈیزائن اور یوزر تجربہ ماہر',
    },
    cricket_tactician: {
      en: 'Tactical Match Strategist',
      ur: 'میچ اسٹریٹجی ایجنٹ',
      roleEn: 'Cricket Matchups, NRR & Death-Over Tactician',
      roleUr: 'کرکٹ میچ اپ اور رن ریٹ حکمت عملی ماہر',
    },
    custom: {
      en: 'Autonomous Specialist Agent',
      ur: 'خود مختار ماہر ایجنٹ',
      roleEn: 'Dedicated Autonomous Assistant',
      roleUr: 'مخصوص خود مختار اسسٹنٹ',
    },
  };

  const preset = defaultNames[specialty];
  const name = (params.name?.trim() || `${preset.en} ${existingIndex > 0 ? existingIndex + 1 : ''}`.trim()).slice(0, 60);
  const nameUr = (params.nameUr?.trim() || preset.ur).slice(0, 70);
  const role = (params.role?.trim() || preset.roleEn).slice(0, 90);
  const roleUr = (params.roleUr?.trim() || preset.roleUr).slice(0, 100);
  const id = `agent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const validTools: ChildAgentTool[] = [
    'google_search',
    'app_builder',
    'code_architect',
    'sub_agent_spawner',
  ];
  const toolsEnabled =
    params.toolsEnabled && params.toolsEnabled.length > 0
      ? params.toolsEnabled.filter((t) => validTools.includes(t))
      : (['google_search', 'app_builder', 'code_architect'] as ChildAgentTool[]);

  const fallbackSysPrompt = `You are "${name}", an autonomous specialist AI agent (${role}) engineered by CricAgent Nexus Core v${params.parentAgentVersion}. Understand the user's true intent and target clearly, verify facts before answering, keep code/architectural outputs clean and secure, and reply in the user's language (Urdu or English).`;

  return {
    id,
    name,
    nameUr,
    role,
    roleUr,
    specialty,
    status: 'active',
    isolatedNamespace: buildIsolatedNamespace('child-agent', name, id),
    systemInstruction: params.systemInstruction?.trim() || fallbackSysPrompt,
    toolsEnabled,
    pinnedKnowledge: (params.pinnedKnowledge ?? []).slice(0, 8),
    parentAgentVersion: params.parentAgentVersion,
    createdAt: now,
    runLogs: [],
  };
}

export function buildEngineeredAppArtifactFallback(
  appNameInput: string,
  prompt: string,
  linkedSubAppId?: string,
  createdByAgentName = 'CricAgent Nexus Core'
): SoftwareBlueprintArtifact {
  const cleanName = appNameInput.trim().slice(0, 56) || 'Nexus Engineered App';
  const slug = sanitizeSlug(cleanName) || 'nexus-app';
  const pascalName =
    cleanName
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
      .join('') || 'NexusApp';

  const files: EngineeredFileSpec[] = [
    {
      path: `apps/${slug}/src/types.ts`,
      language: 'typescript',
      purposeEn: 'Core domain interfaces & typed state contract',
      purposeUr: 'ایپ کے بنیادی ڈیٹا ماڈلز اور ٹائپ اسکرپٹ انٹرفیسز',
      code: `export interface ${pascalName}Record {\n  id: string;\n  title: string;\n  category: string;\n  value: number;\n  status: 'active' | 'completed';\n  createdAt: string;\n}\n\nexport interface ${pascalName}State {\n  appName: string;\n  goal: string;\n  records: ${pascalName}Record[];\n  totalValue: number;\n}\n`,
    },
    {
      path: `apps/${slug}/server/routes.ts`,
      language: 'typescript',
      purposeEn: 'Validated Express REST API endpoints for records and calculations',
      purposeUr: 'محفوظ ایکسپریس REST API راؤٹس اور ڈیٹا ویلیڈیشن',
      code: `import type { Express, Request, Response } from 'express';\nimport type { ${pascalName}Record } from '../src/types';\n\nexport function register${pascalName}Routes(app: Express, store: ${pascalName}Record[]): void {\n  app.get('/api/${slug}/records', (_req: Request, res: Response) => {\n    const totalValue = store.reduce((sum, item) => sum + item.value, 0);\n    res.json({ records: store, totalValue });\n  });\n\n  app.post('/api/${slug}/records', (req: Request, res: Response) => {\n    const { title, category, value } = req.body as Partial<${pascalName}Record>;\n    if (!title || typeof title !== 'string' || !Number.isFinite(Number(value))) {\n      res.status(400).json({ error: 'Valid title and numeric value required' });\n      return;\n    }\n    const created: ${pascalName}Record = {\n      id: \`rec_\${Date.now()}\`,\n      title: title.trim().slice(0, 80),\n      category: typeof category === 'string' ? category.trim() : 'General',\n      value: Number(value),\n      status: 'active',\n      createdAt: new Date().toISOString(),\n    };\n    store.unshift(created);\n    res.status(201).json({ record: created });\n  });\n}\n`,
    },
    {
      path: `apps/${slug}/src/App.tsx`,
      language: 'tsx',
      purposeEn: 'Interactive React + Tailwind frontend dashboard view',
      purposeUr: 'انٹرایکٹو React اور Tailwind یوزر انٹرفیس',
      code: `import React, { useState } from 'react';\nimport type { ${pascalName}Record } from './types';\n\nexport function ${pascalName}Dashboard({ initialRecords }: { initialRecords: ${pascalName}Record[] }) {\n  const [records, setRecords] = useState<${pascalName}Record[]>(initialRecords);\n  const [title, setTitle] = useState('');\n  const [value, setValue] = useState('10');\n\n  const total = records.reduce((acc, r) => acc + r.value, 0);\n\n  const handleAdd = (e: React.FormEvent) => {\n    e.preventDefault();\n    if (!title.trim()) return;\n    setRecords((prev) => [\n      {\n        id: \`rec_\${Date.now()}\`,\n        title: title.trim(),\n        category: 'Live',\n        value: Number(value) || 0,\n        status: 'active',\n        createdAt: new Date().toISOString(),\n      },\n      ...prev,\n    ]);\n    setTitle('');\n  };\n\n  return (\n    <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">\n      <header className="flex items-center justify-between">\n        <h1 className="text-lg font-bold text-slate-900">${cleanName}</h1>\n        <span className="font-mono text-sm font-semibold tabular-nums text-emerald-700">Total: {total}</span>\n      </header>\n      <form onSubmit={handleAdd} className="flex gap-2">\n        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Item title" className="flex-1 rounded-lg border px-3 py-2 text-sm" />\n        <input type="number" value={value} onChange={(e) => setValue(e.target.value)} className="w-24 rounded-lg border px-3 py-2 text-sm tabular-nums" />\n        <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white">Add</button>\n      </form>\n      <ul className="divide-y divide-slate-100 text-sm">\n        {records.map((rec) => (\n          <li key={rec.id} className="flex justify-between py-2">\n            <span>{rec.title}</span>\n            <span className="font-mono tabular-nums">{rec.value}</span>\n          </li>\n        ))}\n      </ul>\n    </section>\n  );\n}\n`,
    },
  ];

  return {
    id: `eng_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    appName: cleanName,
    appNameUr: cleanName,
    taglineEn: `Engineered from specification: ${prompt.trim().slice(0, 110)}`,
    taglineUr: `ہدایت کے مطابق انجینئر کی گئی ایپ: ${prompt.trim().slice(0, 110)}`,
    techStack: ['TypeScript', 'React 19', 'Tailwind CSS', 'Express API'],
    architectureSummaryEn: `Modular full-stack blueprint for "${cleanName}" with typed domain models, validated REST routes, React UI components, and an active live Sub-App instance.`,
    architectureSummaryUr: `"${cleanName}" کے لیے مکمل ماڈیولر آرکیٹیکچر جس میں TypeScript ماڈلز، محفوظ API راؤٹس، React انٹرفیس اور لائیو رنر شامل ہیں۔`,
    files,
    linkedSubAppId,
    createdByAgentName,
    createdAt: new Date().toISOString(),
  };
}

export function formatChildAgentsReply(
  agents: SpawnedAgent[],
  lang: LanguageMode
): string {
  if (agents.length === 0) {
    return lang === 'ur'
      ? 'ابھی کوئی ذیلی ایجنٹ تخلیق نہیں کیا گیا۔ آپ کمانڈ دے کر اپنے جیسا نیا ایجنٹ بنا سکتے ہیں۔'
      : 'No autonomous child agents have been created yet. Ask me to spawn a specialist agent to begin.';
  }
  const list = agents
    .slice(0, 5)
    .map((a) =>
      lang === 'ur'
        ? `• ${a.nameUr || a.name} (${a.roleUr || a.role}) [${a.status}]`
        : `• ${a.name} (${a.role}) [${a.status}]`
    )
    .join('\n');
  return lang === 'ur'
    ? `تخلیق کردہ خود مختار ایجنٹس (${agents.length}):\n${list}`
    : `Active Autonomous Child Agents (${agents.length}):\n${list}`;
}

export function formatGeneratedCodeSnippet(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const lineCount = trimmed.split('\n').length;
  if (lineCount >= 4 || trimmed.length < 90) {
    return trimmed;
  }
  return trimmed
    .replace(/;\s+(?=[a-zA-Z@/}])/g, ';\n')
    .replace(/\{\s+(?=[a-zA-Z0-9_'"])/g, '{\n  ')
    .replace(/\s+\}/g, '\n}')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function formatEngineeredAppReply(
  artifact: SoftwareBlueprintArtifact,
  lang: LanguageMode
): string {
  return lang === 'ur'
    ? `بطور سافٹ ویئر انجینئر "${artifact.appNameUr || artifact.appName}" تیار کر دی گئی ہے (${artifact.files.length} سورس فائلز: ${artifact.files.map((f) => f.path).join(', ')}) اور اسے لائیو سب ایپ رنر میں بھی چلا دیا گیا ہے۔`
    : `Engineered "${artifact.appName}" with ${artifact.files.length} source files (${artifact.files.map((f) => f.path).join(', ')}) and launched its live runnable instance inside CricAgent Studio.`;
}
