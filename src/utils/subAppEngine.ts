import type {
  ClonedSubApp,
  ConnectedRepo,
  LanguageMode,
  LinkedApp,
  SubAppActionSpec,
  SubAppCollection,
  SubAppFieldSpec,
  SubAppMetric,
  SubAppRecord,
  SubAppScreen,
} from '../types/cricket';
import { buildIsolatedNamespace } from './appMemoryVault';

export interface ClonedSubAppBlueprint {
  name?: string;
  nameUr?: string;
  taglineEn?: string;
  taglineUr?: string;
  accentColor?: 'emerald' | 'slate' | 'amber' | 'indigo';
  workingWorkflowSummaryEn?: string;
  workingWorkflowSummaryUr?: string;
  metrics?: Array<{
    key: string;
    labelEn: string;
    labelUr: string;
    value: number;
    unit?: string;
  }>;
  collections?: Array<{
    key: string;
    labelEn: string;
    labelUr: string;
    fields: SubAppFieldSpec[];
    initialRows?: Array<Record<string, string | number | boolean>>;
  }>;
  actions?: Array<{
    id?: string;
    labelEn: string;
    labelUr: string;
    descriptionEn?: string;
    descriptionUr?: string;
    kind: 'compute_formula' | 'increment_metric' | 'sync_source_api';
    targetMetricKey?: string;
    delta?: number;
    formulaExpression?: string;
    resultUnit?: string;
    inputFields?: SubAppFieldSpec[];
  }>;
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'id'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

function tokenizeFormula(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i];
        i += 1;
      }
      const parsed = Number(numStr);
      if (Number.isFinite(parsed)) {
        tokens.push({ type: 'num', value: parsed });
      }
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        id += expr[i];
        i += 1;
      }
      tokens.push({ type: 'id', value: id });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%') {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }
    i += 1;
  }
  return tokens;
}

/**
 * Safe deterministic arithmetic evaluator (no eval / no Function).
 * Supports +, -, *, /, %, parentheses, variable lookup, and min/max/round/abs.
 */
export function evaluateSafeFormula(
  expression: string,
  vars: Record<string, number>
): number {
  const tokens = tokenizeFormula(expression);
  if (tokens.length === 0) return 0;
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (true) {
      const t = peek();
      if (t?.type === 'op' && (t.value === '+' || t.value === '-')) {
        consume();
        const right = parseTerm();
        left = t.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (true) {
      const t = peek();
      if (
        t?.type === 'op' &&
        (t.value === '*' || t.value === '/' || t.value === '%')
      ) {
        consume();
        const right = parseFactor();
        if (t.value === '*') left *= right;
        else if (t.value === '/') left = right === 0 ? 0 : left / right;
        else left = right === 0 ? 0 : left % right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseFactor(): number {
    const t = peek();
    if (!t) return 0;
    if (t.type === 'op' && t.value === '-') {
      consume();
      return -parseFactor();
    }
    if (t.type === 'op' && t.value === '+') {
      consume();
      return parseFactor();
    }
    if (t.type === 'num') {
      consume();
      return t.value;
    }
    if (t.type === 'id') {
      consume();
      const next = peek();
      if (next?.type === 'paren' && next.value === '(') {
        consume();
        const args: number[] = [];
        while (true) {
          const cur = peek();
          if (!cur || (cur.type === 'paren' && cur.value === ')')) break;
          args.push(parseExpression());
          if (peek()?.type === 'comma') consume();
          else break;
        }
        const closeFn = peek();
        if (closeFn?.type === 'paren' && closeFn.value === ')') consume();
        const fnName = t.value.toLowerCase();
        if (args.length === 0) return 0;
        if (fnName === 'min') return Math.min(...args);
        if (fnName === 'max') return Math.max(...args);
        if (fnName === 'round') return Math.round(args[0]);
        if (fnName === 'abs') return Math.abs(args[0]);
        return args[0];
      }
      const val = vars[t.value];
      return typeof val === 'number' && Number.isFinite(val) ? val : 0;
    }
    if (t.type === 'paren' && t.value === '(') {
      consume();
      const val = parseExpression();
      const closeParen = peek();
      if (closeParen?.type === 'paren' && closeParen.value === ')') {
        consume();
      }
      return val;
    }
    consume();
    return 0;
  }

  const out = parseExpression();
  if (!Number.isFinite(out)) return 0;
  return Number(out.toFixed(3));
}

function sanitizeKey(raw: string, fallback: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  return clean || fallback;
}

function createInitialScreens(appName: string): SubAppScreen[] {
  return [
    {
      id: 'screen_overview',
      titleEn: 'Overview',
      titleUr: 'جائزہ ڈیش بورڈ',
      layout: 'overview',
      summaryEn: `Live operational dashboard cloned from ${appName}.`,
      summaryUr: `${appName} کا کلون شدہ لائیو ڈیش بورڈ اور میٹرکس۔`,
    },
    {
      id: 'screen_records',
      titleEn: 'Data & Records',
      titleUr: 'ڈیٹا اور ریکارڈز',
      layout: 'records',
      summaryEn: `Isolated persistent storage and CRUD records for ${appName}.`,
      summaryUr: `${appName} کی الگ مستقل اسٹوریج اور ریکارڈز مینجمنٹ۔`,
    },
    {
      id: 'screen_tools',
      titleEn: 'Functions & Tools',
      titleUr: 'فنکشنز اور ٹولز',
      layout: 'tools',
      summaryEn: `Interactive functions and live workflow calculators replicated from ${appName}.`,
      summaryUr: `${appName} کے کلون شدہ فنکشنز اور ورک فلو ٹولز۔`,
    },
  ];
}

function normalizeBlueprintCollections(
  rawCollections: ClonedSubAppBlueprint['collections'],
  fallbackLabelEn: string,
  fallbackLabelUr: string,
  fallbackRows: Array<Record<string, string | number | boolean>>
): SubAppCollection[] {
  const now = new Date().toISOString();
  if (Array.isArray(rawCollections) && rawCollections.length > 0) {
    return rawCollections.slice(0, 4).map((col, cIdx) => {
      const fields: SubAppFieldSpec[] = (col.fields ?? [])
        .slice(0, 6)
        .map((f, fIdx) => ({
          key: sanitizeKey(f.key || f.labelEn || `col_${fIdx + 1}`, `field_${fIdx + 1}`),
          labelEn: (f.labelEn || f.key || `Field ${fIdx + 1}`).slice(0, 48),
          labelUr: (f.labelUr || f.labelEn || `فیلڈ ${fIdx + 1}`).slice(0, 48),
          type:
            f.type === 'number' || f.type === 'boolean' ? f.type : 'text',
          defaultValue:
            f.defaultValue !== undefined
              ? f.defaultValue
              : f.type === 'number'
                ? 0
                : f.type === 'boolean'
                  ? false
                  : '',
        }));

      const safeFields: SubAppFieldSpec[] =
        fields.length > 0
          ? fields
          : [
              {
                key: 'title',
                labelEn: 'Title',
                labelUr: 'عنوان',
                type: 'text',
                defaultValue: '',
              },
              {
                key: 'value',
                labelEn: 'Value',
                labelUr: 'قدر',
                type: 'number',
                defaultValue: 1,
              },
              {
                key: 'active',
                labelEn: 'Completed',
                labelUr: 'مکمل',
                type: 'boolean',
                defaultValue: false,
              },
            ];

      const rows: SubAppRecord[] = (col.initialRows ?? [])
        .slice(0, 12)
        .map((rowObj, rIdx) => {
          const cleanVals: Record<string, string | number | boolean> = {};
          for (const field of safeFields) {
            const rawVal = rowObj?.[field.key];
            if (field.type === 'number') {
              cleanVals[field.key] = Number.isFinite(Number(rawVal))
                ? Number(rawVal)
                : Number(field.defaultValue) || 0;
            } else if (field.type === 'boolean') {
              cleanVals[field.key] = Boolean(rawVal);
            } else {
              cleanVals[field.key] =
                rawVal !== undefined ? String(rawVal).slice(0, 180) : '';
            }
          }
          return {
            id: `rec_${cIdx}_${rIdx}_${Date.now().toString().slice(-4)}`,
            values: cleanVals,
            createdAt: now,
          };
        });

      return {
        key: sanitizeKey(col.key || col.labelEn || `items_${cIdx + 1}`, `items_${cIdx + 1}`),
        labelEn: (col.labelEn || fallbackLabelEn).slice(0, 60),
        labelUr: (col.labelUr || fallbackLabelUr).slice(0, 60),
        fields: safeFields,
        rows,
      };
    });
  }

  const defaultFields: SubAppFieldSpec[] = [
    { key: 'item', labelEn: 'Module / Item', labelUr: 'آئٹم / ماڈیول', type: 'text', defaultValue: '' },
    { key: 'category', labelEn: 'Category', labelUr: 'قسم', type: 'text', defaultValue: 'core' },
    { key: 'metric_value', labelEn: 'Value', labelUr: 'ویلیو', type: 'number', defaultValue: 10 },
    { key: 'verified', labelEn: 'Active', labelUr: 'فعال', type: 'boolean', defaultValue: true },
  ];

  const seededRows: SubAppRecord[] = fallbackRows.slice(0, 10).map((r, idx) => ({
    id: `rec_seed_${idx}`,
    values: {
      item: String(r.item ?? `Record ${idx + 1}`).slice(0, 120),
      category: String(r.category ?? 'core').slice(0, 48),
      metric_value: Number.isFinite(Number(r.metric_value)) ? Number(r.metric_value) : 10,
      verified: typeof r.verified === 'boolean' ? r.verified : true,
    },
    createdAt: now,
  }));

  return [
    {
      key: 'records',
      labelEn: fallbackLabelEn,
      labelUr: fallbackLabelUr,
      fields: defaultFields,
      rows: seededRows,
    },
  ];
}

function normalizeBlueprintActions(
  rawActions: ClonedSubAppBlueprint['actions'],
  fallbackActions: SubAppActionSpec[]
): SubAppActionSpec[] {
  if (!Array.isArray(rawActions) || rawActions.length === 0) {
    return fallbackActions;
  }
  return rawActions.slice(0, 6).map((act, idx) => ({
    id: sanitizeKey(act.id || act.labelEn || `act_${idx + 1}`, `act_${idx + 1}`),
    labelEn: (act.labelEn || `Run Tool ${idx + 1}`).slice(0, 60),
    labelUr: (act.labelUr || act.labelEn || `ٹول چلائیں ${idx + 1}`).slice(0, 60),
    descriptionEn: (act.descriptionEn || act.labelEn || 'Execute cloned action').slice(0, 180),
    descriptionUr: (act.descriptionUr || act.labelUr || 'کلون شدہ ایکشن چلائیں').slice(0, 180),
    kind:
      act.kind === 'increment_metric' || act.kind === 'sync_source_api'
        ? act.kind
        : 'compute_formula',
    ...(act.targetMetricKey ? { targetMetricKey: sanitizeKey(act.targetMetricKey, 'runs') } : {}),
    ...(typeof act.delta === 'number' && Number.isFinite(act.delta) ? { delta: act.delta } : {}),
    formulaExpression: act.formulaExpression?.trim() || 'a + b',
    resultUnit: act.resultUnit?.trim().slice(0, 24) || 'pts',
    inputFields:
      Array.isArray(act.inputFields) && act.inputFields.length > 0
        ? act.inputFields.slice(0, 4).map((f, fIdx) => ({
            key: sanitizeKey(f.key || `in_${fIdx + 1}`, `in_${fIdx + 1}`),
            labelEn: (f.labelEn || f.key || `Input ${fIdx + 1}`).slice(0, 48),
            labelUr: (f.labelUr || f.labelEn || `ان پٹ ${fIdx + 1}`).slice(0, 48),
            type: 'number',
            defaultValue: Number.isFinite(Number(f.defaultValue)) ? Number(f.defaultValue) : 10,
          }))
        : [
            { key: 'a', labelEn: 'Primary Input', labelUr: 'پہلا ان پٹ', type: 'number', defaultValue: 10 },
            { key: 'b', labelEn: 'Secondary Factor', labelUr: 'دوسرا عنصر', type: 'number', defaultValue: 5 },
          ],
  }));
}

function finalizeClonedSubApp(base: Omit<ClonedSubApp, 'initialSnapshotJson'>): ClonedSubApp {
  const initialSnapshotJson = JSON.stringify({
    metrics: base.metrics,
    collections: base.collections,
    actions: base.actions,
  });
  return {
    ...base,
    initialSnapshotJson,
  };
}

export function buildSubAppFromLinkedApp(
  app: LinkedApp,
  blueprint?: ClonedSubAppBlueprint
): ClonedSubApp {
  const now = new Date().toISOString();
  const id = `subapp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const name = blueprint?.name?.trim() || `${app.name} Clone`;
  const nameUr = blueprint?.nameUr?.trim() || `${app.name} ایپ`;

  const fallbackRows: Array<Record<string, string | number | boolean>> = (
    app.appFunctions ?? []
  )
    .slice(0, 8)
    .map((fn, idx) => ({
      item: `${fn.name} — ${fn.purposeEn}`.slice(0, 120),
      category: fn.category || 'feature',
      metric_value: (idx + 1) * 10,
      verified: true,
    }));

  if (fallbackRows.length === 0 && app.detectedFeatures.length > 0) {
    app.detectedFeatures.slice(0, 6).forEach((feat, idx) => {
      fallbackRows.push({
        item: feat,
        category: app.connectionType,
        metric_value: (idx + 1) * 10,
        verified: true,
      });
    });
  }

  const collections = normalizeBlueprintCollections(
    blueprint?.collections,
    `${app.name} Records`,
    `${app.name} ریکارڈز`,
    fallbackRows
  );

  const metrics: SubAppMetric[] =
    blueprint?.metrics && blueprint.metrics.length > 0
      ? blueprint.metrics.slice(0, 4).map((m, i) => ({
          key: sanitizeKey(m.key || `metric_${i + 1}`, `metric_${i + 1}`),
          labelEn: m.labelEn.slice(0, 40),
          labelUr: (m.labelUr || m.labelEn).slice(0, 40),
          value: Number.isFinite(Number(m.value)) ? Number(m.value) : 0,
          unit: m.unit?.slice(0, 16),
        }))
      : [
          {
            key: 'total_records',
            labelEn: 'Active Records',
            labelUr: 'فعال ریکارڈز',
            value: collections[0]?.rows.length ?? 0,
          },
          {
            key: 'functions_active',
            labelEn: 'Cloned Functions',
            labelUr: 'کلون فنکشنز',
            value: app.appFunctions?.length ?? app.detectedFeatures.length,
          },
          {
            key: 'action_runs',
            labelEn: 'Workflow Runs',
            labelUr: 'ایکشن رنز',
            value: 0,
          },
        ];

  const fallbackActions: SubAppActionSpec[] = [
    ...(app.sourceUrl && app.connectionType === 'api_feed'
      ? [
          {
            id: 'sync_live_feed',
            labelEn: `Sync Live ${app.name} API`,
            labelUr: `${app.name} لائیو API سنک کریں`,
            descriptionEn: `Fetch fresh JSON data from ${app.sourceUrl} directly into this sub-app.`,
            descriptionUr: `${app.name} کے لائیو API سے نیا ڈیٹا براہِ راست اس ایپ میں لائیں۔`,
            kind: 'sync_source_api' as const,
            targetMetricKey: 'total_records',
          },
        ]
      : []),
    {
      id: 'compute_efficiency',
      labelEn: `Run ${app.name} Metric Calculator`,
      labelUr: `${app.name} حساب کتاب چلائیں`,
      descriptionEn: `Calculate live workflow index inside ${name}.`,
      descriptionUr: `${name} کے اندر لائیو اسکور یا انڈیکس کیلکولیٹ کریں۔`,
      kind: 'compute_formula',
      formulaExpression: '(primary * 100) / max(1, secondary)',
      resultUnit: 'score',
      inputFields: [
        { key: 'primary', labelEn: 'Primary Value', labelUr: 'بنیادی قدر', type: 'number', defaultValue: 45 },
        { key: 'secondary', labelEn: 'Base / Divisor', labelUr: 'بنیادی حد', type: 'number', defaultValue: 30 },
      ],
    },
    {
      id: 'log_activity_pulse',
      labelEn: 'Increment Workflow Counter',
      labelUr: 'ورک فلو کاؤنٹر بڑھائیں',
      descriptionEn: 'Record an executed workflow cycle inside this sub-app.',
      descriptionUr: 'اس ایپ میں ایک مکمل عمل درج کریں۔',
      kind: 'increment_metric',
      targetMetricKey: metrics[metrics.length - 1]?.key || 'action_runs',
      delta: 1,
    },
  ];

  const actions = normalizeBlueprintActions(blueprint?.actions, fallbackActions);
  if (
    app.sourceUrl &&
    app.connectionType === 'api_feed' &&
    !actions.some((a) => a.kind === 'sync_source_api')
  ) {
    actions.unshift({
      id: 'sync_live_feed',
      labelEn: `Sync Live ${app.name} API`,
      labelUr: `${app.name} لائیو API سنک کریں`,
      descriptionEn: `Fetch latest live records from ${app.sourceUrl}.`,
      descriptionUr: `${app.name} کے لائیو اینڈ پوائنٹ سے تازہ ڈیٹا لائیں۔`,
      kind: 'sync_source_api',
      targetMetricKey: metrics[0]?.key || 'total_records',
    });
  }

  return finalizeClonedSubApp({
    id,
    name,
    nameUr,
    taglineEn:
      blueprint?.taglineEn?.trim() || app.understoodSummaryEn.slice(0, 140),
    taglineUr:
      blueprint?.taglineUr?.trim() || app.understoodSummaryUr.slice(0, 140),
    sourceKind: 'linked_app',
    sourceId: app.id,
    sourceName: app.name,
    ...(app.sourceUrl ? { sourceUrl: app.sourceUrl } : {}),
    isolatedNamespace: buildIsolatedNamespace('app', `${name}_sub`, id),
    accentColor: blueprint?.accentColor || 'emerald',
    screens: createInitialScreens(name),
    metrics,
    collections,
    actions,
    workingWorkflowSummaryEn:
      blueprint?.workingWorkflowSummaryEn ||
      app.architectureNotesEn ||
      `Cloned ${app.appFunctions?.length ?? 0} functions and ${app.workingRelations?.length ?? 0} working relations from ${app.name}.`,
    workingWorkflowSummaryUr:
      blueprint?.workingWorkflowSummaryUr ||
      app.architectureNotesUr ||
      `${app.name} کے ${app.appFunctions?.length ?? 0} فنکشنز اور ${app.workingRelations?.length ?? 0} ورکنگ ریلیشنز سے چلنے والی مکمل منی ایپ۔`,
    createdAt: now,
    lastRunAt: now,
  });
}

export function buildSubAppFromConnectedRepo(
  repo: ConnectedRepo,
  blueprint?: ClonedSubAppBlueprint
): ClonedSubApp {
  const now = new Date().toISOString();
  const id = `subapp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const name = blueprint?.name?.trim() || `${repo.name} App`;
  const nameUr = blueprint?.nameUr?.trim() || `${repo.name} منی ایپ`;

  const fallbackRows: Array<Record<string, string | number | boolean>> =
    repo.functions.slice(0, 10).map((fn, idx) => ({
      item: `${fn.name}(${fn.params})`,
      category: fn.filePath,
      metric_value: fn.line || idx + 1,
      verified: fn.exported,
    }));

  const collections = normalizeBlueprintCollections(
    blueprint?.collections,
    `${repo.name} Modules & Records`,
    `${repo.name} ماڈیولز اور ریکارڈز`,
    fallbackRows
  );

  const metrics: SubAppMetric[] =
    blueprint?.metrics && blueprint.metrics.length > 0
      ? blueprint.metrics.slice(0, 4).map((m, i) => ({
          key: sanitizeKey(m.key || `metric_${i + 1}`, `metric_${i + 1}`),
          labelEn: m.labelEn.slice(0, 40),
          labelUr: (m.labelUr || m.labelEn).slice(0, 40),
          value: Number.isFinite(Number(m.value)) ? Number(m.value) : 0,
          unit: m.unit?.slice(0, 16),
        }))
      : [
          {
            key: 'total_functions',
            labelEn: 'Repo Functions',
            labelUr: 'ریپو فنکشنز',
            value: repo.functions.length,
          },
          {
            key: 'relations_count',
            labelEn: 'Working Relations',
            labelUr: 'ورکنگ ریلیشنز',
            value: repo.workingRelations?.length ?? 0,
          },
          {
            key: 'action_runs',
            labelEn: 'Executions',
            labelUr: 'عمل درآمد',
            value: 0,
          },
        ];

  const fallbackActions: SubAppActionSpec[] = [
    {
      id: 'simulate_repo_pipeline',
      labelEn: `Execute ${repo.name} Logic`,
      labelUr: `${repo.name} لاجک چلائیں`,
      descriptionEn: `Run interactive calculation modeled after ${repo.functions[0]?.name || repo.name}.`,
      descriptionUr: `${repo.functions[0]?.name || repo.name} کی طرز پر لائیو حساب کتاب چلائیں۔`,
      kind: 'compute_formula',
      formulaExpression: '(runs * 100) / max(1, balls)',
      resultUnit: 'rate',
      inputFields: [
        { key: 'runs', labelEn: 'Primary Input (Runs/Qty)', labelUr: 'بنیادی مقدار', type: 'number', defaultValue: 48 },
        { key: 'balls', labelEn: 'Denominator (Balls/Units)', labelUr: 'تقسیم کنندہ مقدار', type: 'number', defaultValue: 32 },
      ],
    },
    {
      id: 'bump_exec_count',
      labelEn: 'Log Execution Step',
      labelUr: 'نیا ایگزیکیوشن درج کریں',
      descriptionEn: 'Increment live execution counter in this sub-app.',
      descriptionUr: 'اس منی ایپ میں ایگزیکیوشن کاؤنٹر بڑھائیں۔',
      kind: 'increment_metric',
      targetMetricKey: metrics[metrics.length - 1]?.key || 'action_runs',
      delta: 1,
    },
  ];

  const actions = normalizeBlueprintActions(blueprint?.actions, fallbackActions);

  return finalizeClonedSubApp({
    id,
    name,
    nameUr,
    taglineEn:
      blueprint?.taglineEn?.trim() ||
      `Interactive sub-app synthesized from repository ${repo.name} (${repo.functions.length} functions).`,
    taglineUr:
      blueprint?.taglineUr?.trim() ||
      `ریپوزٹری ${repo.name} کے ${repo.functions.length} فنکشنز اور ورکنگ ریلیشنز سے تیار کردہ چلتی ہوئی منی ایپ۔`,
    sourceKind: 'connected_repo',
    sourceId: repo.id,
    sourceName: repo.name,
    ...(repo.repoUrl ? { sourceUrl: repo.repoUrl } : {}),
    isolatedNamespace: buildIsolatedNamespace('repo', `${name}_sub`, id),
    accentColor: blueprint?.accentColor || 'slate',
    screens: createInitialScreens(name),
    metrics,
    collections,
    actions,
    workingWorkflowSummaryEn:
      blueprint?.workingWorkflowSummaryEn ||
      repo.architectureNotesEn ||
      `${repo.name} repository logic (${repo.filePaths.length} files, ${repo.workingRelations?.length ?? 0} working relations).`,
    workingWorkflowSummaryUr:
      blueprint?.workingWorkflowSummaryUr ||
      repo.architectureNotesUr ||
      `${repo.name} ریپوزٹری کی ${repo.filePaths.length} فائلوں اور ${repo.workingRelations?.length ?? 0} ورکنگ ریلیشنز پر مبنی ورک فلو۔`,
    createdAt: now,
    lastRunAt: now,
  });
}

export function buildSubAppFromCustomPrompt(
  promptTitle: string,
  blueprint?: ClonedSubAppBlueprint
): ClonedSubApp {
  const now = new Date().toISOString();
  const id = `subapp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const name = blueprint?.name?.trim() || promptTitle.slice(0, 48) || 'Custom Sub-App';
  const nameUr = blueprint?.nameUr?.trim() || name;

  const collections = normalizeBlueprintCollections(
    blueprint?.collections,
    `${name} Records`,
    `${name} ریکارڈز`,
    [{ item: 'Initial Entry', category: 'general', metric_value: 100, verified: true }]
  );

  const metrics: SubAppMetric[] =
    blueprint?.metrics && blueprint.metrics.length > 0
      ? blueprint.metrics.slice(0, 4).map((m, i) => ({
          key: sanitizeKey(m.key || `metric_${i + 1}`, `metric_${i + 1}`),
          labelEn: m.labelEn.slice(0, 40),
          labelUr: (m.labelUr || m.labelEn).slice(0, 40),
          value: Number.isFinite(Number(m.value)) ? Number(m.value) : 0,
          unit: m.unit?.slice(0, 16),
        }))
      : [
          {
            key: 'items_count',
            labelEn: 'Stored Items',
            labelUr: 'محفوظ آئٹمز',
            value: collections[0]?.rows.length ?? 1,
          },
          {
            key: 'action_runs',
            labelEn: 'Actions Run',
            labelUr: 'چلائے گئے ایکشنز',
            value: 0,
          },
        ];

  const actions = normalizeBlueprintActions(blueprint?.actions, [
    {
      id: 'calculate_custom_metric',
      labelEn: `Calculate ${name} Index`,
      labelUr: `${name} انڈیکس نکالیں`,
      descriptionEn: `Compute live result from inputs inside ${name}.`,
      descriptionUr: `${name} کے ان پٹس سے فوری نتیجہ نکالیں۔`,
      kind: 'compute_formula',
      formulaExpression: 'a * b',
      resultUnit: 'total',
      inputFields: [
        { key: 'a', labelEn: 'Quantity / Input A', labelUr: 'مقدار A', type: 'number', defaultValue: 12 },
        { key: 'b', labelEn: 'Rate / Input B', labelUr: 'شرح B', type: 'number', defaultValue: 4 },
      ],
    },
  ]);

  return finalizeClonedSubApp({
    id,
    name,
    nameUr,
    taglineEn:
      blueprint?.taglineEn?.trim() || `Custom interactive sub-app built for "${promptTitle.slice(0, 80)}".`,
    taglineUr:
      blueprint?.taglineUr?.trim() || `"${promptTitle.slice(0, 80)}" کے مطابق تیار کردہ مکمل منی ایپ۔`,
    sourceKind: 'custom_prompt',
    sourceName: promptTitle.slice(0, 60),
    isolatedNamespace: buildIsolatedNamespace('app', `${name}_custom`, id),
    accentColor: blueprint?.accentColor || 'indigo',
    screens: createInitialScreens(name),
    metrics,
    collections,
    actions,
    workingWorkflowSummaryEn:
      blueprint?.workingWorkflowSummaryEn || `Standalone multi-screen workspace for ${name}.`,
    workingWorkflowSummaryUr:
      blueprint?.workingWorkflowSummaryUr || `${name} کے لیے الگ ملٹی اسکرین ورک اسپیس۔`,
    createdAt: now,
    lastRunAt: now,
  });
}

export type SubAppMutationInput =
  | {
      type: 'add_record';
      collectionKey: string;
      values: Record<string, string | number | boolean>;
    }
  | {
      type: 'toggle_record';
      collectionKey: string;
      recordId: string;
      fieldKey: string;
    }
  | {
      type: 'delete_record';
      collectionKey: string;
      recordId: string;
    }
  | {
      type: 'run_action';
      actionId: string;
      inputs?: Record<string, number>;
    }
  | {
      type: 'reset_state';
    };

export function executeSubAppMutation(
  subApp: ClonedSubApp,
  mutation: SubAppMutationInput
): {
  nextSubApp: ClonedSubApp;
  outputMessageEn: string;
  outputMessageUr: string;
} {
  const now = new Date().toISOString();

  if (mutation.type === 'reset_state') {
    try {
      const parsed = JSON.parse(subApp.initialSnapshotJson) as {
        metrics?: SubAppMetric[];
        collections?: SubAppCollection[];
        actions?: SubAppActionSpec[];
      };
      return {
        nextSubApp: {
          ...subApp,
          metrics: parsed.metrics ?? subApp.metrics,
          collections: parsed.collections ?? subApp.collections,
          actions: parsed.actions ?? subApp.actions,
          lastRunAt: now,
        },
        outputMessageEn: `Reset ${subApp.name} state to its initial cloned snapshot.`,
        outputMessageUr: `${subApp.name} کو ابتدائی کلون حالت پر بحال کر دیا گیا۔`,
      };
    } catch {
      return {
        nextSubApp: { ...subApp, lastRunAt: now },
        outputMessageEn: `Refreshed ${subApp.name}.`,
        outputMessageUr: `${subApp.name} ری فریش ہو گیا۔`,
      };
    }
  }

  if (mutation.type === 'add_record') {
    const collections = subApp.collections.map((col) => {
      if (col.key !== mutation.collectionKey) return col;
      const cleanValues: Record<string, string | number | boolean> = {};
      for (const f of col.fields) {
        const raw = mutation.values?.[f.key];
        if (f.type === 'number') {
          cleanValues[f.key] = Number.isFinite(Number(raw))
            ? Number(raw)
            : Number(f.defaultValue) || 0;
        } else if (f.type === 'boolean') {
          cleanValues[f.key] = raw !== undefined ? Boolean(raw) : Boolean(f.defaultValue);
        } else {
          cleanValues[f.key] = raw !== undefined ? String(raw).trim().slice(0, 180) : '';
        }
      }
      const nextRow: SubAppRecord = {
        id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        values: cleanValues,
        createdAt: now,
      };
      return { ...col, rows: [nextRow, ...col.rows].slice(0, 60) };
    });

    const totalRows = collections.reduce((acc, c) => acc + c.rows.length, 0);
    const metrics = subApp.metrics.map((m, idx) =>
      idx === 0 || m.key.includes('record') || m.key.includes('item')
        ? { ...m, value: totalRows }
        : m
    );

    return {
      nextSubApp: { ...subApp, collections, metrics, lastRunAt: now },
      outputMessageEn: `Added new record inside ${subApp.name}.`,
      outputMessageUr: `${subApp.name} میں نیا ریکارڈ محفوظ کر دیا گیا۔`,
    };
  }

  if (mutation.type === 'toggle_record') {
    const collections = subApp.collections.map((col) => {
      if (col.key !== mutation.collectionKey) return col;
      return {
        ...col,
        rows: col.rows.map((r) =>
          r.id === mutation.recordId
            ? {
                ...r,
                values: {
                  ...r.values,
                  [mutation.fieldKey]: !Boolean(r.values[mutation.fieldKey]),
                },
              }
            : r
        ),
      };
    });

    return {
      nextSubApp: { ...subApp, collections, lastRunAt: now },
      outputMessageEn: `Updated record state in ${subApp.name}.`,
      outputMessageUr: `${subApp.name} کا ریکارڈ اپ ڈیٹ ہو گیا۔`,
    };
  }

  if (mutation.type === 'delete_record') {
    const collections = subApp.collections.map((col) => {
      if (col.key !== mutation.collectionKey) return col;
      return {
        ...col,
        rows: col.rows.filter((r) => r.id !== mutation.recordId),
      };
    });
    const totalRows = collections.reduce((acc, c) => acc + c.rows.length, 0);
    const metrics = subApp.metrics.map((m, idx) =>
      idx === 0 || m.key.includes('record') || m.key.includes('item')
        ? { ...m, value: totalRows }
        : m
    );
    return {
      nextSubApp: { ...subApp, collections, metrics, lastRunAt: now },
      outputMessageEn: `Removed record from ${subApp.name}.`,
      outputMessageUr: `${subApp.name} سے ریکارڈ حذف کر دیا گیا۔`,
    };
  }

  // run_action
  const action = subApp.actions.find((a) => a.id === mutation.actionId);
  if (!action) {
    return {
      nextSubApp: { ...subApp, lastRunAt: now },
      outputMessageEn: 'Action not found in sub-app.',
      outputMessageUr: 'اس سب ایپ میں یہ ایکشن موجود نہیں۔',
    };
  }

  if (action.kind === 'increment_metric') {
    const delta = typeof action.delta === 'number' ? action.delta : 1;
    const targetKey = action.targetMetricKey || subApp.metrics[0]?.key;
    let updatedValue = delta;
    const metrics = subApp.metrics.map((m) => {
      if (m.key !== targetKey) return m;
      updatedValue = Number((m.value + delta).toFixed(2));
      return { ...m, value: updatedValue };
    });
    const actions = subApp.actions.map((a) =>
      a.id === action.id ? { ...a, lastOutput: `${updatedValue}` } : a
    );
    return {
      nextSubApp: { ...subApp, metrics, actions, lastRunAt: now },
      outputMessageEn: `${action.labelEn}: updated to ${updatedValue}.`,
      outputMessageUr: `${action.labelUr}: نئی قدر ${updatedValue} ہوگئی۔`,
    };
  }

  // compute_formula
  const vars: Record<string, number> = {};
  for (const field of action.inputFields ?? []) {
    const supplied = mutation.inputs?.[field.key];
    vars[field.key] = Number.isFinite(Number(supplied))
      ? Number(supplied)
      : Number(field.defaultValue) || 0;
  }
  const computed = evaluateSafeFormula(action.formulaExpression || '0', vars);
  const formatted = `${computed}${action.resultUnit ? ` ${action.resultUnit}` : ''}`;
  const actions = subApp.actions.map((a) =>
    a.id === action.id ? { ...a, lastOutput: formatted } : a
  );
  const metrics = subApp.metrics.map((m) =>
    m.key === 'action_runs' || m.key === action.targetMetricKey
      ? { ...m, value: m.value + 1 }
      : m
  );

  return {
    nextSubApp: { ...subApp, actions, metrics, lastRunAt: now },
    outputMessageEn: `${action.labelEn} → ${formatted}`,
    outputMessageUr: `${action.labelUr} → ${formatted}`,
  };
}

export function applySyncedFeedToSubApp(
  subApp: ClonedSubApp,
  parsedJson: unknown
): ClonedSubApp {
  const now = new Date().toISOString();
  const col = subApp.collections[0];
  if (!col) return { ...subApp, lastRunAt: now };

  const newRows: SubAppRecord[] = [];
  if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
    const entries = Object.entries(parsedJson as Record<string, unknown>).slice(0, 10);
    entries.forEach(([k, v], idx) => {
      const f0 = col.fields[0]?.key || 'item';
      const f1 = col.fields[1]?.key || 'category';
      const f2 = col.fields[2]?.key || 'metric_value';
      const f3 = col.fields[3]?.key || 'verified';
      const valStr =
        typeof v === 'object' ? JSON.stringify(v).slice(0, 90) : String(v);
      const values: Record<string, string | number | boolean> = {
        [f0]: `${k}: ${valStr}`.slice(0, 140),
        [f1]: typeof v,
        [f2]: typeof v === 'number' ? v : idx + 1,
        [f3]: true,
      };
      newRows.push({
        id: `sync_${idx}_${Date.now().toString().slice(-4)}`,
        values,
        createdAt: now,
      });
    });
  } else if (Array.isArray(parsedJson)) {
    parsedJson.slice(0, 10).forEach((item, idx) => {
      const f0 = col.fields[0]?.key || 'item';
      const f1 = col.fields[1]?.key || 'category';
      const f2 = col.fields[2]?.key || 'metric_value';
      const f3 = col.fields[3]?.key || 'verified';
      const label =
        item && typeof item === 'object'
          ? JSON.stringify(item).slice(0, 140)
          : String(item);
      newRows.push({
        id: `sync_${idx}_${Date.now().toString().slice(-4)}`,
        values: {
          [f0]: label,
          [f1]: 'feed_item',
          [f2]: idx + 1,
          [f3]: true,
        },
        createdAt: now,
      });
    });
  }

  const nextCollections = subApp.collections.map((c, idx) =>
    idx === 0 ? { ...c, rows: newRows.length > 0 ? newRows : c.rows } : c
  );
  const nextMetrics = subApp.metrics.map((m, idx) =>
    idx === 0
      ? { ...m, value: nextCollections[0]?.rows.length ?? m.value }
      : m.key === 'action_runs'
        ? { ...m, value: m.value + 1 }
        : m
  );
  const nextActions = subApp.actions.map((a) =>
    a.kind === 'sync_source_api'
      ? { ...a, lastOutput: `${newRows.length} live entries synced` }
      : a
  );

  return {
    ...subApp,
    collections: nextCollections,
    metrics: nextMetrics,
    actions: nextActions,
    lastRunAt: now,
  };
}

export function detectSubAppCommandIntent(
  command: string,
  linkedApps: LinkedApp[],
  connectedRepos: ConnectedRepo[],
  clonedSubApps: ClonedSubApp[]
):
  | { type: 'none' }
  | { type: 'list_subapps' }
  | { type: 'clone_linked_app'; app: LinkedApp }
  | { type: 'clone_connected_repo'; repo: ConnectedRepo }
  | { type: 'clone_custom'; title: string } {
  const c = command.trim();
  const lower = c.toLowerCase();

  const wantsList =
    /(کلون\s*شدہ\s*(سب\s*)?ایپس|سب\s*ایپس\s*دکھاؤ|چلنے\s*والی\s*ایپس|list\s+cloned|show\s+sub[- ]?apps)/i.test(
      c
    );
  if (wantsList) {
    return { type: 'list_subapps' };
  }

  const wantsClone =
    /(سٹرکچر\s*کاپی|کاپی\s*کر\s*کے.*بنا|کلون\s*کر|سب\s*ایپ\s*بنا|ایپ\s*کی\s*شکل\s*میں\s*بنا|اپنے\s*اندر.*ایپ.*چلا|clone\s+.*(app|repo|structure)|build\s+.*sub[- ]?app|copy\s+structure\s+and\s+run)/i.test(
      c
    );

  if (!wantsClone) {
    return { type: 'none' };
  }

  for (const app of linkedApps) {
    if (lower.includes(app.name.toLowerCase())) {
      return { type: 'clone_linked_app', app };
    }
  }

  for (const repo of connectedRepos) {
    if (
      lower.includes(repo.name.toLowerCase()) ||
      (repo.repoName && lower.includes(repo.repoName.toLowerCase()))
    ) {
      return { type: 'clone_connected_repo', repo };
    }
  }

  if (linkedApps.length > 0 && /(لنکڈ\s*ایپ|linked\s+app)/i.test(c)) {
    return { type: 'clone_linked_app', app: linkedApps[0] };
  }
  if (connectedRepos.length > 0 && /(ریپو|repo)/i.test(c)) {
    return { type: 'clone_connected_repo', repo: connectedRepos[0] };
  }

  if (clonedSubApps.length > 0 && /اسے\s*دوبارہ/.test(c)) {
    const first = clonedSubApps[0];
    const matchedApp = linkedApps.find((a) => a.id === first.sourceId);
    if (matchedApp) return { type: 'clone_linked_app', app: matchedApp };
  }

  return { type: 'clone_custom', title: c.slice(0, 64) };
}

export function formatSubAppsListReply(
  subApps: ClonedSubApp[],
  language: LanguageMode
): string {
  if (subApps.length === 0) {
    return language === 'ur'
      ? 'ابھی کوئی کلون شدہ سب ایپ نہیں بنی۔ آپ "Benchmarks / App Studio" میں جا کر کسی بھی لنکڈ ایپ یا ریپوزٹری کو کلون کر کے چلا سکتے ہیں۔'
      : 'No cloned sub-apps exist yet. Open Benchmarks & App Studio to clone and run any linked app or repository inside CricAgent.';
  }
  const summary = subApps
    .map((s) =>
      language === 'ur'
        ? `${s.nameUr || s.name} (${s.screens.length} اسکرینز، ${s.collections[0]?.rows.length ?? 0} ریکارڈز)`
        : `${s.name} (${s.screens.length} screens, ${s.collections[0]?.rows.length ?? 0} records)`
    )
    .join(language === 'ur' ? '، ' : ', ');

  return language === 'ur'
    ? `اس وقت ${subApps.length} ڈائنامک سب ایپس چلنے کے لیے تیار ہیں: ${summary}۔`
    : `${subApps.length} dynamic cloned sub-app(s) running inside CricAgent: ${summary}.`;
}
