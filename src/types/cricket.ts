export type LanguageMode = 'en' | 'ur';

export type DismissalType =
  | 'bowled'
  | 'caught'
  | 'lbw'
  | 'run_out'
  | 'stumped';

export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';

export interface PlayerProfile {
  id: string;
  name: string;
  nameUr: string;
  team: string;
  role: 'Batter' | 'Bowler' | 'All-Rounder' | 'Wicket-Keeper';
  battingStyle: string;
  bowlingStyle: string;
  matches: number;
  innings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  highScore: number;
  notOuts: number;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  bestBowlingWickets: number;
  bestBowlingRuns: number;
}

export interface BatterMatchLine {
  playerId: string;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  isOut: boolean;
  dismissalText: string;
}

export interface BowlerMatchLine {
  playerId: string;
  name: string;
  legalBalls: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: number;
  overs: string;
  batterName: string;
  dismissalText: string;
}

export interface PlayerStatDelta {
  playerId: string;
  runs?: number;
  ballsFaced?: number;
  fours?: number;
  sixes?: number;
  isOutAdded?: number;
  prevHighScore?: number;
  wickets?: number;
  ballsBowled?: number;
  runsConceded?: number;
  prevBestWickets?: number;
  prevBestRuns?: number;
}

export interface BallEvent {
  id: string;
  overNumber: number; // 0-indexed over
  ballInOver: number; // 1-indexed legal ball or extra
  label: string; // "0", "4", "6", "W", "1wd", "2nb", etc.
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  isLegal: boolean;
  isWicket: boolean;
  dismissalType?: DismissalType;
  batterId: string;
  batterName: string;
  nonStrikerId: string;
  bowlerId: string;
  bowlerName: string;
  commentaryEn: string;
  commentaryUr: string;
  shotAngleDeg?: number; // 0-359 for wagon wheel
  shotDistancePct?: number; // 20-100
  timestamp: string;
  prevStrikerId: string;
  prevNonStrikerId: string;
  prevBowlerId: string;
  prevBatterLine: BatterMatchLine;
  prevBowlerLine: BowlerMatchLine;
  playerDeltas: PlayerStatDelta[];
}

export interface InningsState {
  inningsNumber: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  strikerId: string;
  nonStrikerId: string;
  bowlerId: string;
  batters: BatterMatchLine[];
  bowlers: BowlerMatchLine[];
  fallOfWickets: FallOfWicket[];
  ballHistory: BallEvent[];
}

export interface MatchState {
  id: string;
  title: string;
  venue: string;
  format: 'T20' | 'ODI' | 'T10';
  oversLimit: number;
  status: 'live' | 'scheduled' | 'completed';
  teamA: string;
  teamAShort: string;
  teamB: string;
  teamBShort: string;
  teamAPlayers: string[];
  teamBPlayers: string[];
  currentInningsIndex: 0 | 1;
  innings: InningsState[];
  targetScore?: number;
  resultText?: string;
}

export interface BenchmarkApp {
  id: string;
  appName: string;
  category: string;
  liveScoringScore: number;
  broadcastScore: number;
  analyticsScore: number;
  statsAutomationScore: number;
  strengths: string[];
  gaps: string[];
  verdictEn: string;
  verdictUr: string;
  analyzedAt: string;
}

export type UpgradeWidgetType =
  | 'dls_calculator'
  | 'super_over_sim'
  | 'run_predictor'
  | 'custom_insight'
  | 'fullstack_module';

export interface EvolvedFieldSpec {
  key: string;
  label: string;
  labelUr: string;
  type: 'number' | 'text';
  defaultValue: number | string;
}

export interface EvolvedComputationConfig {
  mode:
    | 'run_rate_projection'
    | 'nrr_delta'
    | 'pressure_score'
    | 'bowler_matchup'
    | 'target_chase_advisor';
  metricLabel: string;
  metricLabelUr: string;
  unit: string;
  multiplier: number;
}

export interface FullStackEvolutionMeta {
  slug: string;
  componentName: string;
  endpoint: string;
  backendFile: string;
  frontendFile: string;
  tscVerified: boolean;
  actionLabel: string;
  actionLabelUr: string;
  inputFields: EvolvedFieldSpec[];
  computation: EvolvedComputationConfig;
  backendCodePreview?: string;
  frontendCodePreview?: string;
}

export interface AgentUpgrade {
  id: string;
  version: string;
  title: string;
  titleUr: string;
  summary: string;
  summaryUr: string;
  widgetType: UpgradeWidgetType;
  promptRule: string;
  installed: boolean;
  enabled: boolean;
  installedAt?: string;
  customConfig?: {
    formulaHint?: string;
    metricLabel?: string;
    parameters?: string[];
  };
  evolution?: FullStackEvolutionMeta;
}

export interface AgentTraceStep {
  id: string;
  phase:
    | 'memory_context'
    | 'intent_routing'
    | 'match_telemetry'
    | 'external_sources'
    | 'ai_reasoning'
    | 'action_execution'
    | 'finalizing';
  status: 'active' | 'done' | 'error';
  labelEn: string;
  labelUr: string;
  detailEn?: string;
  detailUr?: string;
  elapsedMs: number;
}

export interface AgentCommandLog {
  id: string;
  command: string;
  language: LanguageMode;
  reply: string;
  executedActions: string[];
  timestamp: string;
  status: 'success' | 'error';
  durationMs?: number;
  traceSteps?: AgentTraceStep[];
  sources?: BrowserResearchSource[];
  intentBadge?: string;
}

export interface BroadcastConfig {
  theme: 'emerald' | 'slate' | 'amber';
  sponsorText: string;
  tickerText: string;
  showWinProbability: boolean;
  showLastSixBalls: boolean;
  showTicker: boolean;
  showCommentaryPill: boolean;
}

export interface TournamentStanding {
  team: string;
  shortName: string;
  played: number;
  won: number;
  lost: number;
  nrr: number;
  points: number;
}

export interface DebugIncident {
  id: string;
  source: 'runtime' | 'api' | 'state_integrity' | 'render' | 'manual';
  severity: 'critical' | 'warning' | 'info';
  errorMessage: string;
  context?: string;
  diagnosisEn: string;
  diagnosisUr: string;
  fixAppliedEn: string;
  fixAppliedUr: string;
  status: 'auto_fixed' | 'resolved' | 'detected';
  timestamp: string;
}

export interface DebugSystemState {
  autoFixEnabled: boolean;
  lastScanAt: string | null;
  totalAutoFixed: number;
  healthScore: number;
  incidents: DebugIncident[];
}

export type SkillCategory =
  | 'scoring'
  | 'broadcast'
  | 'analytics'
  | 'coaching'
  | 'automation';

export type SkillFormulaType =
  | 'win_probability_pro'
  | 'partnership_pressure_index'
  | 'death_over_strike_lab'
  | 'talent_scout_matcher'
  | 'custom_calculator';

export interface AgentSkill {
  id: string;
  slug: string;
  name: string;
  nameUr: string;
  category: SkillCategory;
  version: string;
  description: string;
  descriptionUr: string;
  systemPromptRule: string;
  triggerKeywords: string[];
  formulaType: SkillFormulaType;
  enabled: boolean;
  autoDeveloped: boolean;
  usageCount: number;
  lastRunOutputEn?: string;
  lastRunOutputUr?: string;
  createdAt: string;
}

export type ConsoleThemeStyle =
  | 'classic'
  | 'modern_glass'
  | 'minimal_clean'
  | 'dark_pro';

export type ConsoleEaseMode = 'standard' | 'easy_guided';

export interface UiEvolutionConfig {
  isCustomized: boolean;
  consoleStyle: ConsoleThemeStyle;
  consoleEaseMode: ConsoleEaseMode;
  accentColor: 'emerald' | 'indigo' | 'amber' | 'slate';
  showAdvancedPanelsByDefault: boolean;
  compactHistory: boolean;
  customTitleEn?: string;
  customTitleUr?: string;
  customSubtitleEn?: string;
  customSubtitleUr?: string;
  customQuickCommandsEn?: string[];
  customQuickCommandsUr?: string[];
  rationaleEn?: string;
  rationaleUr?: string;
  modifiedFiles?: string[];
  updatedAt?: string;
}

export type LinkedAppType = 'url' | 'screenshot' | 'api_feed';

export interface AppFunctionRecord {
  id: string;
  name: string;
  category: string;
  purposeEn: string;
  purposeUr: string;
  locationOrEndpoint?: string;
}

export interface AppWorkingRelation {
  source: string;
  relation: string;
  target: string;
  descriptionEn: string;
  descriptionUr: string;
}

export interface LinkedApp {
  id: string;
  name: string;
  connectionType: LinkedAppType;
  sourceUrl?: string;
  category: string;
  status: 'linked' | 'sync_error';
  isolatedNamespace?: string;
  understoodSummaryEn: string;
  understoodSummaryUr: string;
  architectureNotesEn?: string;
  architectureNotesUr?: string;
  detectedFeatures: string[];
  appFunctions?: AppFunctionRecord[];
  workingRelations?: AppWorkingRelation[];
  memoryNotes?: string[];
  gapsVsUs: string[];
  sampleDataPreview?: string;
  lastSyncedAt: string;
}

export type FocusStrictness = 'strict' | 'balanced';

export interface AgentGoalItem {
  id: string;
  title: string;
  scopeNotes?: string;
  status: 'active' | 'parked' | 'completed';
  createdAt: string;
  updatedAt: string;
}

export interface MemoryFact {
  id: string;
  content: string;
  category: 'rule' | 'preference' | 'decision' | 'context';
  createdAt: string;
}

export interface MemoryTurn {
  id: string;
  command: string;
  reply: string;
  language: LanguageMode;
  actions: string[];
  goalTitle?: string;
  timestamp: string;
}

export interface AgentMemoryState {
  focusStrictness: FocusStrictness;
  contextWindowLimit: number;
  goals: AgentGoalItem[];
  pinnedFacts: MemoryFact[];
  episodicTurns: MemoryTurn[];
  rollingSummary: string;
  lastCompactedAt: string | null;
}

export type RepoSourceType = 'github' | 'uploaded_files';

export interface RepoFunctionInfo {
  id: string;
  name: string;
  kind: 'function' | 'arrow' | 'method' | 'class';
  filePath: string;
  line: number;
  params: string;
  exported: boolean;
  preview: string;
}

export interface RepoComparisonReport {
  goal: string;
  summaryEn: string;
  summaryUr: string;
  repoStrengths: string[];
  repoGaps: string[];
  recommendedUpdates: string[];
  analyzedAt: string;
}

export interface RepoUpdateRecord {
  id: string;
  goal: string;
  filePath: string;
  summaryEn: string;
  summaryUr: string;
  beforePreview: string;
  afterPreview: string;
  appliedAt: string;
}

export interface ConnectedRepo {
  id: string;
  name: string;
  sourceType: RepoSourceType;
  repoUrl?: string;
  owner?: string;
  repoName?: string;
  branch: string;
  isolatedNamespace?: string;
  filesCount: number;
  filePaths: string[];
  functions: RepoFunctionInfo[];
  workingRelations?: AppWorkingRelation[];
  architectureNotesEn?: string;
  architectureNotesUr?: string;
  memoryNotes?: string[];
  lastComparison?: RepoComparisonReport;
  updates: RepoUpdateRecord[];
  lastSyncedAt: string;
}

export type AgentNeedCategory =
  | 'skill'
  | 'tool_upgrade'
  | 'web_knowledge'
  | 'data_feed'
  | 'integration';

export type AgentNeedPriority = 'high' | 'medium' | 'low';

export type AgentNeedStatus = 'needed' | 'researching' | 'linked' | 'dismissed';

export interface BrowserResearchSource {
  title: string;
  url: string;
}

export interface AgentSelfNeed {
  id: string;
  title: string;
  titleUr: string;
  category: AgentNeedCategory;
  priority: AgentNeedPriority;
  status: AgentNeedStatus;
  reasonEn: string;
  reasonUr: string;
  recommendedActionType: 'skill' | 'tool_upgrade' | 'web_research' | 'app_link';
  searchQuery: string;
  linkedItemId?: string;
  linkedItemName?: string;
  researchSummaryEn?: string;
  researchSummaryUr?: string;
  sourceUrls?: BrowserResearchSource[];
  origin?: 'system' | 'ai';
  updatedAt: string;
}

export interface BrowserResearchLog {
  id: string;
  query: string;
  targetUrl?: string;
  needId?: string;
  summaryEn: string;
  summaryUr: string;
  keyFindings: string[];
  recommendedSkillsOrTools: string[];
  sources: BrowserResearchSource[];
  linkedResultLabel?: string;
  researchedAt: string;
}

export interface AgentSelfNeedsState {
  readinessScore: number;
  lastAnalyzedAt: string | null;
  browserEnabled: boolean;
  needs: AgentSelfNeed[];
  researchLogs: BrowserResearchLog[];
}

export type CorePersonaMode =
  | 'universal_architect'
  | 'software_engineer'
  | 'cricket_specialist';

export type CoreReasoningDepth = 'adaptive' | 'fast' | 'deep';

export type CommandIntentTarget =
  | 'cricket_ops'
  | 'world_knowledge'
  | 'software_engineer_app'
  | 'create_child_agent'
  | 'delegate_child_agent'
  | 'code_repo_ops'
  | 'self_evolution'
  | 'memory_or_goal';

export interface IntentClassificationResult {
  intentType: CommandIntentTarget;
  targetEntity?: string;
  needsLiveWorldSearch: boolean;
  recommendedThinkingDepth: 'low' | 'high';
  confidence: number;
  goalSummaryEn: string;
  goalSummaryUr: string;
  cleanQuery: string;
}

export interface CentralIntelligenceConfig {
  coreName: string;
  personaMode: CorePersonaMode;
  reasoningDepth: CoreReasoningDepth;
  universalSearchGrounding: boolean;
  autoSoftwareEngineer: boolean;
  lastClassifiedIntent?: {
    intentType: CommandIntentTarget;
    targetEntity?: string;
    goalSummaryEn: string;
    goalSummaryUr: string;
    confidence: number;
    classifiedAt: string;
  };
  updatedAt: string;
}

export type ChildAgentSpecialty =
  | 'software_engineer'
  | 'research_analyst'
  | 'qa_security'
  | 'product_architect'
  | 'cricket_tactician'
  | 'custom';

export type ChildAgentTool =
  | 'google_search'
  | 'app_builder'
  | 'code_architect'
  | 'sub_agent_spawner';

export interface ChildAgentRunLog {
  id: string;
  prompt: string;
  reply: string;
  language: LanguageMode;
  sources?: BrowserResearchSource[];
  createdSubAppId?: string;
  executedAt: string;
}

export interface SpawnedAgent {
  id: string;
  name: string;
  nameUr: string;
  role: string;
  roleUr: string;
  specialty: ChildAgentSpecialty;
  status: 'active' | 'paused';
  isolatedNamespace: string;
  systemInstruction: string;
  toolsEnabled: ChildAgentTool[];
  pinnedKnowledge: string[];
  parentAgentVersion: string;
  createdAt: string;
  lastRunAt?: string;
  runLogs: ChildAgentRunLog[];
}

export interface EngineeredFileSpec {
  path: string;
  language: 'typescript' | 'tsx' | 'json' | 'markdown';
  purposeEn: string;
  purposeUr: string;
  code: string;
}

export interface SoftwareBlueprintArtifact {
  id: string;
  appName: string;
  appNameUr: string;
  taglineEn: string;
  taglineUr: string;
  techStack: string[];
  architectureSummaryEn: string;
  architectureSummaryUr: string;
  files: EngineeredFileSpec[];
  linkedSubAppId?: string;
  createdByAgentName: string;
  createdAt: string;
}

export interface AgentState {
  version: string;
  capabilities: string[];
  upgrades: AgentUpgrade[];
  commandLogs: AgentCommandLog[];
  debugState?: DebugSystemState;
  skills?: AgentSkill[];
  uiConfig?: UiEvolutionConfig;
  memory?: AgentMemoryState;
  selfNeedsState?: AgentSelfNeedsState;
  centralCore?: CentralIntelligenceConfig;
  spawnedAgents?: SpawnedAgent[];
  engineeredApps?: SoftwareBlueprintArtifact[];
}

export type SubAppSourceKind = 'linked_app' | 'connected_repo' | 'custom_prompt';

export type SubAppScreenLayout = 'overview' | 'records' | 'tools';

export interface SubAppFieldSpec {
  key: string;
  labelEn: string;
  labelUr: string;
  type: 'text' | 'number' | 'boolean';
  defaultValue: string | number | boolean;
}

export interface SubAppRecord {
  id: string;
  values: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface SubAppCollection {
  key: string;
  labelEn: string;
  labelUr: string;
  fields: SubAppFieldSpec[];
  rows: SubAppRecord[];
}

export interface SubAppMetric {
  key: string;
  labelEn: string;
  labelUr: string;
  value: number;
  unit?: string;
}

export interface SubAppActionSpec {
  id: string;
  labelEn: string;
  labelUr: string;
  descriptionEn: string;
  descriptionUr: string;
  kind: 'compute_formula' | 'increment_metric' | 'sync_source_api';
  targetMetricKey?: string;
  delta?: number;
  formulaExpression?: string;
  resultUnit?: string;
  inputFields?: SubAppFieldSpec[];
  lastOutput?: string;
}

export interface SubAppScreen {
  id: string;
  titleEn: string;
  titleUr: string;
  layout: SubAppScreenLayout;
  summaryEn: string;
  summaryUr: string;
}

export interface ClonedSubApp {
  id: string;
  name: string;
  nameUr: string;
  taglineEn: string;
  taglineUr: string;
  sourceKind: SubAppSourceKind;
  sourceId?: string;
  sourceName?: string;
  sourceUrl?: string;
  isolatedNamespace: string;
  accentColor: 'emerald' | 'slate' | 'amber' | 'indigo';
  screens: SubAppScreen[];
  metrics: SubAppMetric[];
  collections: SubAppCollection[];
  actions: SubAppActionSpec[];
  workingWorkflowSummaryEn: string;
  workingWorkflowSummaryUr: string;
  initialSnapshotJson: string;
  createdAt: string;
  lastRunAt: string;
}

export interface AppStore {
  matches: MatchState[];
  activeMatchId: string;
  players: PlayerProfile[];
  benchmarks: BenchmarkApp[];
  linkedApps: LinkedApp[];
  connectedRepos: ConnectedRepo[];
  clonedSubApps?: ClonedSubApp[];
  agentState: AgentState;
  broadcastConfig: BroadcastConfig;
  standings: TournamentStanding[];
}
