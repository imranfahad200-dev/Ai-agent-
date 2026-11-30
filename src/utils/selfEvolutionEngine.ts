import type {
  EvolvedComputationConfig,
  EvolvedFieldSpec,
  FullStackEvolutionMeta,
  MatchState,
  PlayerProfile,
  UiEvolutionConfig,
} from '../types/cricket';
import { calcCurrentRunRate, formatOvers } from './cricketEngine';

export interface FullStackUpgradeBlueprint {
  slug: string;
  title: string;
  titleUr: string;
  summary: string;
  summaryUr: string;
  promptRule: string;
  actionLabel: string;
  actionLabelUr: string;
  inputFields: EvolvedFieldSpec[];
  computation: EvolvedComputationConfig;
}

export function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  if (!cleaned || !/^[a-z]/.test(cleaned)) {
    return `mod_${cleaned || 'upgrade'}`;
  }
  return cleaned;
}

export function toPascalCase(slug: string): string {
  const parts = slug
    .split(/[_-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1));
  return (parts.join('') || 'CustomUpgrade') + 'Extension';
}

export function executeEvolvedBackendLogic(
  config: EvolvedComputationConfig,
  match: MatchState | undefined,
  players: PlayerProfile[],
  inputs: Record<string, number | string>
): {
  primaryMetric: string;
  secondaryMetric: string;
  recommendationEn: string;
  recommendationUr: string;
  computedAt: string;
} {
  const inn = match?.innings[match.currentInningsIndex];
  const runs = inn?.runs ?? 120;
  const wickets = inn?.wickets ?? 2;
  const legalBalls = inn?.legalBalls ?? 72;
  const oversLimit = match?.oversLimit ?? 20;
  const ballsLeft = Math.max(0, oversLimit * 6 - legalBalls);
  const crr = Number(calcCurrentRunRate(runs, legalBalls));

  const numericVals = Object.values(inputs)
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));
  const paramA = numericVals[0] ?? 8;
  const paramB = numericVals[1] ?? 4;
  const mult = Number.isFinite(config.multiplier) && config.multiplier > 0 ? config.multiplier : 1;

  if (config.mode === 'nrr_delta') {
    const isPhaseRuns = paramA > 22 || paramB > 22;
    const effectiveRpo = isPhaseRuns
      ? Math.max(4, Number(((crr * 2 + paramA / 6) / 3).toFixed(2)))
      : Math.max(1, paramA);
    const projectedScore = Math.round(runs + (effectiveRpo * ballsLeft) / 6);
    const runSwing = isPhaseRuns
      ? paramA - paramB
      : Math.round((paramA - crr) * (ballsLeft / 6));
    const nrrDelta = Number(
      ((runSwing / Math.max(1, oversLimit)) * mult).toFixed(3)
    );
    return {
      primaryMetric: `${nrrDelta >= 0 ? '+' : ''}${nrrDelta} ${config.unit || 'NRR'}`,
      secondaryMetric: `Projected ${projectedScore}/${wickets} (${formatOvers(legalBalls)}/${oversLimit} ov)`,
      recommendationEn: isPhaseRuns
        ? `At ${paramA} vs par ${paramB} runs (${effectiveRpo} RPO pace), projected NRR shift is ${nrrDelta >= 0 ? '+' : ''}${nrrDelta}.`
        : `At ${effectiveRpo} RPO over remaining ${(ballsLeft / 6).toFixed(1)} overs, projected NRR shift is ${nrrDelta >= 0 ? '+' : ''}${nrrDelta}.`,
      recommendationUr: isPhaseRuns
        ? `${paramA} رنز بمقابلہ ${paramB} پار اسکور (${effectiveRpo} رن ریٹ) سے نیٹ رن ریٹ میں ${nrrDelta >= 0 ? '+' : ''}${nrrDelta} تبدیلی متوقع ہے۔`
        : `باقی ${(ballsLeft / 6).toFixed(1)} اوورز میں ${effectiveRpo} رن ریٹ سے نیٹ رن ریٹ میں ${nrrDelta >= 0 ? '+' : ''}${nrrDelta} تبدیلی متوقع ہے۔`,
      computedAt: new Date().toISOString(),
    };
  }

  if (config.mode === 'pressure_score') {
    const recent = inn?.ballHistory.slice(-12) ?? [];
    const dots = recent.filter((b) => b.runsOffBat === 0 && !b.isWicket).length;
    const rawScore = Math.min(
      100,
      Math.max(10, Math.round((dots * 6 + wickets * 5 + paramA * 2 - paramB * 3) * mult))
    );
    return {
      primaryMetric: `${rawScore}/100 ${config.unit || 'Index'}`,
      secondaryMetric: `CRR ${crr.toFixed(2)} · Wickets Lost ${wickets}`,
      recommendationEn:
        rawScore >= 65
          ? `High bowling pressure (${rawScore}/100). Rotate strike immediately to break dot-ball sequence.`
          : `Controlled batting tempo (${rawScore}/100). Attack pace variations in the next ${Math.min(3, Math.ceil(ballsLeft / 6))} overs.`,
      recommendationUr:
        rawScore >= 65
          ? `باؤلنگ دباؤ زیادہ ہے (${rawScore}/100)۔ سنگلز لے کر اسکور بورڈ حرکت میں رکھیں۔`
          : `بلے بازی پر کنٹرول مضبوط ہے (${rawScore}/100)۔ اگلے اوورز میں باؤنڈریز کا موقع موجود ہے۔`,
      computedAt: new Date().toISOString(),
    };
  }

  if (config.mode === 'bowler_matchup') {
    const bowler = inn?.bowlers.find((b) => b.playerId === inn.bowlerId);
    const striker = inn?.batters.find((b) => b.playerId === inn.strikerId);
    const topBowler = [...players].sort((a, b) => b.wickets - a.wickets)[0];
    const threatScore = Math.min(
      99,
      Math.max(20, Math.round((50 + (bowler?.wickets ?? 1) * 12 + paramA * 1.5 - paramB) * mult))
    );
    return {
      primaryMetric: `${threatScore}% ${config.unit || 'Control'}`,
      secondaryMetric: `${bowler?.name ?? topBowler?.name ?? 'Bowler'} vs ${striker?.name ?? 'Striker'}`,
      recommendationEn: `Matchup control ${threatScore}% for ${bowler?.name ?? 'current bowler'}. Keep deep square-leg and long-on protection active.`,
      recommendationUr: `${bowler?.name ?? 'موجودہ باؤلر'} کا میچ اپ کنٹرول ${threatScore}% ہے؛ ڈیپ اسکوئر لیگ اور لانگ آن پر فیلڈر تعینات رکھیں۔`,
      computedAt: new Date().toISOString(),
    };
  }

  if (config.mode === 'target_chase_advisor') {
    const hasExplicitNeed = !match?.targetScore && paramA >= 12;
    const effectiveBallsLeft =
      hasExplicitNeed && paramB >= 6
        ? Math.min(300, Math.round(paramB))
        : ballsLeft;
    const needed = hasExplicitNeed
      ? Math.max(0, Math.round(paramA))
      : Math.max(0, (match?.targetScore ?? Math.round(runs + paramA * 4)) - runs);
    const rrr =
      effectiveBallsLeft > 0
        ? Number(((needed * 6) / effectiveBallsLeft).toFixed(2))
        : 0;
    const confidence = Math.min(
      96,
      Math.max(8, Math.round((58 + (crr - rrr) * 6 + (10 - wickets) * 2.2) * mult))
    );
    return {
      primaryMetric: `${confidence}% ${config.unit || 'Win Edge'}`,
      secondaryMetric: `Need ${needed} off ${effectiveBallsLeft} balls (RRR ${rrr})`,
      recommendationEn: `Chase confidence at ${confidence}% with ${10 - wickets} wickets left; target ${Math.max(1, Math.ceil(rrr + 0.5))} runs per over.`,
      recommendationUr: `${10 - wickets} وکٹوں کے ساتھ ہدف حاصل کرنے کا اعتماد ${confidence}% ہے؛ فی اوور ${Math.max(1, Math.ceil(rrr + 0.5))} رنز درکار ہیں۔`,
      computedAt: new Date().toISOString(),
    };
  }

  // run_rate_projection
  const boostRpo = Math.max(4, crr + (paramA - paramB) * 0.25);
  const projected = Math.round((runs + (boostRpo * ballsLeft) / 6) * mult);
  return {
    primaryMetric: `${projected} ${config.unit || 'Runs'}`,
    secondaryMetric: `CRR ${crr.toFixed(2)} → Pace ${boostRpo.toFixed(2)} RPO`,
    recommendationEn: `Projected final score ${projected}/${wickets} at ${boostRpo.toFixed(2)} RPO across remaining ${formatOvers(ballsLeft)} overs.`,
    recommendationUr: `موجودہ ${boostRpo.toFixed(2)} رن ریٹ کی رفتار سے متوقع فائنل اسکور ${projected}/${wickets} ہے۔`,
    computedAt: new Date().toISOString(),
  };
}

export function generateBackendExtensionSource(
  bp: FullStackUpgradeBlueprint
): string {
  const safeFields = JSON.stringify(bp.inputFields, null, 2);
  const safeComp = JSON.stringify(bp.computation, null, 2);
  return `import type { AppStore } from '../src/types/cricket';
import { executeEvolvedBackendLogic } from '../src/utils/selfEvolutionEngine';

export const extensionMeta = {
  slug: ${JSON.stringify(bp.slug)},
  title: ${JSON.stringify(bp.title)},
  endpoint: ${JSON.stringify(`/api/ext/${bp.slug}`)},
  inputFields: ${safeFields},
  computation: ${safeComp},
} as const;

export function handleExtensionRequest(
  store: AppStore,
  input: Record<string, number | string>
) {
  const activeMatch = store.matches.find((m) => m.id === store.activeMatchId);
  return executeEvolvedBackendLogic(
    extensionMeta.computation,
    activeMatch,
    store.players,
    input
  );
}
`;
}

export function generateFrontendExtensionSource(
  bp: FullStackUpgradeBlueprint
): string {
  const componentName = toPascalCase(bp.slug);
  const safeFields = JSON.stringify(bp.inputFields, null, 2);
  return `import React, { useState } from 'react';
import type { LanguageMode, MatchState } from '../types/cricket';

interface ${componentName}Props {
  match?: MatchState;
  language: LanguageMode;
}

const INPUT_FIELDS = ${safeFields} as const;

export const ${componentName}: React.FC<${componentName}Props> = ({
  language,
}) => {
  const [values, setValues] = useState<Record<string, number | string>>(() =>
    Object.fromEntries(INPUT_FIELDS.map((f) => [f.key, f.defaultValue]))
  );
  const [result, setResult] = useState<{
    primaryMetric: string;
    secondaryMetric: string;
    recommendationEn: string;
    recommendationUr: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const runBackendEndpoint = async () => {
    setLoading(true);
    try {
      const res = await fetch(${JSON.stringify(`/api/ext/${bp.slug}`)}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inputs: values }),
      });
      if (res.ok) {
        setResult(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <h4 className="font-display text-base font-semibold text-slate-900">
        {language === 'ur' ? ${JSON.stringify(bp.titleUr)} : ${JSON.stringify(bp.title)}}
      </h4>
      <p className="mt-1 text-xs text-slate-600">
        {language === 'ur' ? ${JSON.stringify(bp.summaryUr)} : ${JSON.stringify(bp.summary)}}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {INPUT_FIELDS.map((field) => (
          <label key={field.key} className="block text-xs text-slate-700">
            <span>{language === 'ur' ? field.labelUr : field.label}</span>
            <input
              type={field.type}
              value={values[field.key] ?? ''}
              onChange={(e) =>
                setValues((prev) => ({
                  ...prev,
                  [field.key]:
                    field.type === 'number'
                      ? Number(e.target.value) || 0
                      : e.target.value,
                }))
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs"
            />
          </label>
        ))}
      </div>
      <button
        type="button"
        onClick={runBackendEndpoint}
        disabled={loading}
        className="mt-3 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white"
      >
        {loading
          ? '...'
          : language === 'ur'
            ? ${JSON.stringify(bp.actionLabelUr)}
            : ${JSON.stringify(bp.actionLabel)}}
      </button>
      {result && (
        <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
          <div className="font-mono font-bold text-emerald-900">
            {result.primaryMetric}
          </div>
          <div className="text-slate-700">{result.secondaryMetric}</div>
          <p className="mt-1 text-emerald-900">
            {language === 'ur'
              ? result.recommendationUr
              : result.recommendationEn}
          </p>
        </div>
      )}
    </section>
  );
};
`;
}

export function generateBackendRegistrySource(slugs: string[]): string {
  const unique = Array.from(new Set(slugs)).filter(Boolean);
  if (unique.length === 0) {
    return `import type { AppStore } from '../src/types/cricket';

export type EvolvedBackendHandler = (
  store: AppStore,
  input: Record<string, number | string>
) => Record<string, unknown>;

export const backendExtensionRegistry: Record<string, EvolvedBackendHandler> = {};
`;
  }
  const imports = unique
    .map(
      (s, idx) =>
        `import { extensionMeta as meta_${idx}, handleExtensionRequest as handle_${idx} } from './${s}';`
    )
    .join('\n');
  const entries = unique
    .map((_, idx) => `  [meta_${idx}.slug]: handle_${idx},`)
    .join('\n');
  return `import type { AppStore } from '../src/types/cricket';
${imports}

export type EvolvedBackendHandler = (
  store: AppStore,
  input: Record<string, number | string>
) => Record<string, unknown>;

export const backendExtensionRegistry: Record<string, EvolvedBackendHandler> = {
${entries}
};
`;
}

export function generateFrontendRegistrySource(slugs: string[]): string {
  const unique = Array.from(new Set(slugs)).filter(Boolean);
  if (unique.length === 0) {
    return `import type React from 'react';
import type { LanguageMode, MatchState } from '../types/cricket';

export type EvolvedFrontendComponent = React.FC<{
  match?: MatchState;
  language: LanguageMode;
}>;

export const frontendExtensionRegistry: Record<string, EvolvedFrontendComponent> = {};
`;
  }
  const imports = unique
    .map((s) => `import { ${toPascalCase(s)} } from './${s}';`)
    .join('\n');
  const entries = unique
    .map((s) => `  ${JSON.stringify(s)}: ${toPascalCase(s)},`)
    .join('\n');
  return `import type React from 'react';
import type { LanguageMode, MatchState } from '../types/cricket';
${imports}

export type EvolvedFrontendComponent = React.FC<{
  match?: MatchState;
  language: LanguageMode;
}>;

export const frontendExtensionRegistry: Record<string, EvolvedFrontendComponent> = {
${entries}
};
`;
}

export function buildEvolutionMeta(
  bp: FullStackUpgradeBlueprint,
  tscVerified: boolean,
  backendCodePreview: string,
  frontendCodePreview: string
): FullStackEvolutionMeta {
  return {
    slug: bp.slug,
    componentName: toPascalCase(bp.slug),
    endpoint: `/api/ext/${bp.slug}`,
    backendFile: `server_extensions/${bp.slug}.ts`,
    frontendFile: `src/agent_extensions/${bp.slug}.tsx`,
    tscVerified,
    actionLabel: bp.actionLabel,
    actionLabelUr: bp.actionLabelUr,
    inputFields: bp.inputFields,
    computation: bp.computation,
    backendCodePreview: backendCodePreview.slice(0, 1200),
    frontendCodePreview: frontendCodePreview.slice(0, 1200),
  };
}

export function createDefaultUiConfig(): UiEvolutionConfig {
  return {
    isCustomized: false,
    consoleStyle: 'classic',
    consoleEaseMode: 'standard',
    accentColor: 'emerald',
    showAdvancedPanelsByDefault: true,
    compactHistory: false,
  };
}

export function isUiEvolutionCommand(command: string): boolean {
  const text = command.trim();
  if (!text) return false;
  const mentionsConsoleOrUi =
    /کمانڈ کنسول|کنسول|ڈیزائن|انٹرفیس|یو آئی|لے آؤٹ|تھیم|command\s*console|console\s*ui|ui\/ux|layout|theme|interface|dark\s*mode|light\s*mode/i.test(
      text
    );
  const mentionsRedesignIntent =
    /جدید|آسان|سادہ|بہتر|تبدیل|بدلو|نیا|ڈیزائن کرو|اپ\s?گریڈ|بناؤ|redesign|modern|easy|simple|simplify|clean|compact|minimal|upgrade|improve|change|style/i.test(
      text
    );
  return mentionsConsoleOrUi && mentionsRedesignIntent;
}

export function generateUiPolicyBackendSource(cfg: UiEvolutionConfig): string {
  return `import type { UiEvolutionConfig } from '../src/types/cricket';

export const activeUiPolicy: UiEvolutionConfig = ${JSON.stringify(cfg, null, 2)};

export function getActiveUiPolicy(): UiEvolutionConfig {
  return activeUiPolicy;
}
`;
}

export function generateUiConfigFrontendSource(cfg: UiEvolutionConfig): string {
  return `import type { UiEvolutionConfig } from '../types/cricket';

export const evolvedUiConfig: UiEvolutionConfig = ${JSON.stringify(cfg, null, 2)};
`;
}
