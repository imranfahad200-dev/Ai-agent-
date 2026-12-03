import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
  Loader2,
  Mic,
  Power,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Terminal,
  Tv,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
} from 'lucide-react';
import type {
  AgentCommandLog,
  AgentState,
  AgentTraceStep,
  CentralIntelligenceConfig,
  ChildAgentSpecialty,
  ClonedSubApp,
  ConnectedRepo,
  FocusStrictness,
  LanguageMode,
  LinkedApp,
  MatchState,
  MemoryFact,
} from '../types/cricket';
import { sanitizeDisplayHref } from '../utils/appConnectorHelpers';
import { calcCurrentRunRate, formatOvers } from '../utils/cricketEngine';
import { UI_COPY } from '../utils/i18n';
import { getActiveGoal } from '../utils/memoryEngine';
import {
  formatElapsedTime,
  getHeadlineTraceStep,
  upsertTraceStep,
} from '../utils/streamTraceHelpers';
import {
  formatRecordingDuration,
  normalizeTextForSpeech,
  pickSupportedRecordingMimeType,
} from '../utils/voiceHelpers';
import { AgentMemoryPanel } from './AgentMemoryPanel';
import { AgentSelfNeedsPanel } from './AgentSelfNeedsPanel';
import { CentralIntelligencePanel } from './CentralIntelligencePanel';
import { SelfHealingDebugPanel } from './SelfHealingDebugPanel';
import { SkillsStudioPanel } from './SkillsStudioPanel';
import { UpgradeWidgets } from './UpgradeWidgets';

interface AgentHubViewProps {
  agentState: AgentState;
  activeMatch: MatchState | undefined;
  linkedApps: LinkedApp[];
  connectedRepos: ConnectedRepo[];
  clonedSubApps?: ClonedSubApp[];
  language: LanguageMode;
  onExecuteCommand: (
    command: string,
    callbacks?: {
      onStep?: (step: AgentTraceStep) => void;
      onPreview?: (replyPreview: string, elapsedMs: number) => void;
    }
  ) => Promise<AgentCommandLog | undefined>;
  onInstallOrToggleUpgrade: (
    action: 'install' | 'toggle',
    upgradeId: string
  ) => Promise<void>;
  onSynthesizeUpgrade: (instruction: string) => Promise<void>;
  onRollbackUpgrade: (upgradeId: string) => Promise<void>;
  onResetUiConfig: () => Promise<void>;
  onScanAndFixDebug: () => Promise<void>;
  onAutoFixDebugError: (payload: {
    errorMessage?: string;
    simulate?: boolean;
  }) => Promise<void>;
  onToggleAutoFixDebug: (enabled: boolean) => Promise<void>;
  onClearDebugIncidents: () => Promise<void>;
  onDevelopSkill: (goal?: string) => Promise<void>;
  onToggleSkill: (skillId: string) => Promise<void>;
  onRunSkill: (skillId: string) => Promise<void>;
  onUpdateGoal: (payload: {
    action: 'set' | 'park' | 'activate' | 'complete' | 'delete';
    goalId?: string;
    title?: string;
    scopeNotes?: string;
  }) => Promise<void>;
  onUpdateFact: (payload: {
    action: 'add' | 'delete';
    factId?: string;
    content?: string;
    category?: MemoryFact['category'];
  }) => Promise<void>;
  onUpdateMemorySettings: (payload: {
    focusStrictness?: FocusStrictness;
    contextWindowLimit?: number;
    clearHistory?: boolean;
  }) => Promise<void>;
  onScanSelfNeeds: (deepAiAudit?: boolean) => Promise<void>;
  onBrowserResearch: (payload: {
    query?: string;
    targetUrl?: string;
    needId?: string;
    autoLink?: boolean;
  }) => Promise<void>;
  onLinkSelfNeed: (payload: {
    needId?: string;
    linkAs?: 'skill' | 'tool_upgrade' | 'app_url';
    customTitle?: string;
    sourceUrl?: string;
    researchLogId?: string;
  }) => Promise<void>;
  onDismissSelfNeed: (
    needId: string,
    status: 'dismissed' | 'needed'
  ) => Promise<void>;
  onUpdateCentralCore: (
    patch: Partial<CentralIntelligenceConfig>
  ) => Promise<void>;
  onEngineerApp: (payload: {
    appName?: string;
    prompt: string;
  }) => Promise<void>;
  onCreateChildAgent: (payload: {
    name?: string;
    role?: string;
    specialty?: ChildAgentSpecialty;
    instruction: string;
  }) => Promise<void>;
  onRunChildAgent: (payload: {
    agentId: string;
    prompt: string;
    language?: LanguageMode;
  }) => Promise<void>;
  onToggleChildAgent: (agentId: string) => Promise<void>;
  onDeleteChildAgent: (agentId: string) => Promise<void>;
  onNavigateTab: (tab: 'scorer' | 'broadcast' | 'players' | 'benchmarks') => void;
}

export const AgentHubView: React.FC<AgentHubViewProps> = ({
  agentState,
  activeMatch,
  linkedApps,
  connectedRepos,
  clonedSubApps = [],
  language,
  onExecuteCommand,
  onInstallOrToggleUpgrade,
  onSynthesizeUpgrade,
  onRollbackUpgrade,
  onResetUiConfig,
  onScanAndFixDebug,
  onAutoFixDebugError,
  onToggleAutoFixDebug,
  onClearDebugIncidents,
  onDevelopSkill,
  onToggleSkill,
  onRunSkill,
  onUpdateGoal,
  onUpdateFact,
  onUpdateMemorySettings,
  onScanSelfNeeds,
  onBrowserResearch,
  onLinkSelfNeed,
  onDismissSelfNeed,
  onUpdateCentralCore,
  onEngineerApp,
  onCreateChildAgent,
  onRunChildAgent,
  onToggleChildAgent,
  onDeleteChildAgent,
  onNavigateTab,
}) => {
  const copy = UI_COPY[language];
  const uiCfg = agentState.uiConfig;
  const isCustomizedUi = Boolean(uiCfg?.isCustomized);
  const consoleStyle = uiCfg?.consoleStyle ?? 'classic';
  const isEasyGuided = uiCfg?.consoleEaseMode === 'easy_guided';
  const isDarkConsole = consoleStyle === 'dark_pro';
  const isModernConsole = consoleStyle === 'modern_glass';

  const [commandInput, setCommandInput] = useState('');
  const [isRunningCommand, setIsRunningCommand] = useState(false);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [liveTraceSteps, setLiveTraceSteps] = useState<AgentTraceStep[]>([]);
  const [liveReplyPreview, setLiveReplyPreview] = useState('');
  const [liveElapsedMs, setLiveElapsedMs] = useState(0);
  const [isLiveTraceExpanded, setIsLiveTraceExpanded] = useState(false);
  const [expandedLogTraceIds, setExpandedLogTraceIds] = useState<
    Record<string, boolean>
  >({});
  const [showAllLogs, setShowAllLogs] = useState(!(uiCfg?.compactHistory ?? false));
  const [showAdvancedPanels, setShowAdvancedPanels] = useState(
    uiCfg?.showAdvancedPanelsByDefault ?? true
  );
  const [resettingUi, setResettingUi] = useState(false);

  const [upgradePrompt, setUpgradePrompt] = useState('');
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);

  const [voiceReplyEnabled, setVoiceReplyEnabled] = useState(true);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isTranscribingVoice, setIsTranscribingVoice] = useState(false);
  const [speakingLogId, setSpeakingLogId] = useState<string | null>(null);
  const [isGeneratingSpeech, setIsGeneratingSpeech] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);
  const commandStartMsRef = useRef<number>(0);

  useEffect(() => {
    setShowAdvancedPanels(uiCfg?.showAdvancedPanelsByDefault ?? true);
    setShowAllLogs(!(uiCfg?.compactHistory ?? false));
  }, [uiCfg?.updatedAt, uiCfg?.showAdvancedPanelsByDefault, uiCfg?.compactHistory]);

  useEffect(() => {
    if (!isRunningCommand) return;
    commandStartMsRef.current = Date.now();
    const timer = window.setInterval(() => {
      setLiveElapsedMs(Date.now() - commandStartMsRef.current);
    }, 100);
    return () => window.clearInterval(timer);
  }, [isRunningCommand]);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
      }
      if (activeAudioUrlRef.current) {
        URL.revokeObjectURL(activeAudioUrlRef.current);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const activeInn =
    activeMatch?.innings[activeMatch.currentInningsIndex];

  const defaultQuickCommands =
    language === 'ur'
      ? [
          'اسکور میں 4 رنز کا اضافہ کرو اور بابر اعظم کے اسٹیٹس اپ ڈیٹ کرو',
          'ایک مکمل اسمارٹ انوینٹری اور سیلز ویب ایپ بناؤ',
          'اپنے جیسا ایک نیا سکیورٹی آڈیٹر ایجنٹ بناؤ',
          'کوانٹم کمپیوٹنگ کیا ہے اور یہ جدید AI کو کیسے بدل رہی ہے؟',
          'CricClubs ایپ کا جائزہ لو اور بتاؤ اس میں کیا کمی ہے',
        ]
      : [
          'Score a 6 and update live broadcast ticker with milestone alert',
          'Build a Smart Expense & Budget Splitter web app with categories',
          'Create a new autonomous QA security auditor agent like yourself',
          'Explain how HTTP/3 QUIC works compared to TCP with latest standards',
          'Review Stumps cricket app and compare with our broadcast tools',
        ];

  const quickCommands =
    isCustomizedUi && language === 'ur' && uiCfg?.customQuickCommandsUr?.length
      ? uiCfg.customQuickCommandsUr
      : isCustomizedUi && language === 'en' && uiCfg?.customQuickCommandsEn?.length
        ? uiCfg.customQuickCommandsEn
        : defaultQuickCommands;

  const guidedActions =
    language === 'ur'
      ? [
          {
            label: 'اسکور اپ ڈیٹ',
            hint: 'چوکا یا چھکا شامل کریں',
            prompt: 'اسکور میں 4 رنز کا اضافہ کرو اور بابر اعظم کے اسٹیٹس اپ ڈیٹ کرو',
            icon: Zap,
          },
          {
            label: 'ٹی وی براڈکاسٹ',
            hint: 'لائیو پٹی تبدیل کریں',
            prompt: 'لائیو براڈکاسٹ ٹکر کو اردو اور انگلش میں اپ ڈیٹ کرو',
            icon: Tv,
          },
          {
            label: 'ایپ تجزیہ',
            hint: 'دوسری ایپس سے موازنہ',
            prompt: 'CricClubs ایپ کا جائزہ لو اور بتاؤ اس میں کیا کمی ہے',
            icon: BarChart2,
          },
          {
            label: 'خودکار اپ گریڈ',
            hint: 'نیا فیچر یا ڈیزائن بنائیں',
            prompt: 'خود کو اپ گریڈ کرو: بیک اینڈ API اور فرنٹ اینڈ UI کے ساتھ نیا پاور پلے پریشر میٹر بناؤ',
            icon: Sparkles,
          },
        ]
      : [
          {
            label: 'Score Ball',
            hint: 'Add runs & sync stats',
            prompt: 'Score a 6 and update live broadcast ticker with milestone alert',
            icon: Zap,
          },
          {
            label: 'TV Broadcast',
            hint: 'Update live ticker',
            prompt: 'Update live broadcast ticker with latest match momentum',
            icon: Tv,
          },
          {
            label: 'App Benchmark',
            hint: 'Compare cricket apps',
            prompt: 'Review Stumps cricket app and compare with our broadcast tools',
            icon: BarChart2,
          },
          {
            label: 'Upgrade System',
            hint: 'Add backend + UI tool',
            prompt: 'Upgrade yourself: add a backend API and frontend UI for Powerplay NRR Delta Lab',
            icon: Sparkles,
          },
        ];

  const handleResetUi = async () => {
    if (resettingUi) return;
    setResettingUi(true);
    try {
      await onResetUiConfig();
    } finally {
      setResettingUi(false);
    }
  };

  const stopSpeaking = () => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
      activeAudioRef.current = null;
    }
    if (activeAudioUrlRef.current) {
      URL.revokeObjectURL(activeAudioUrlRef.current);
      activeAudioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingLogId(null);
    setIsGeneratingSpeech(false);
  };

  const speakWithBrowserFallback = (
    logId: string,
    text: string,
    replyLanguage: LanguageMode
  ) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSpeakingLogId(null);
      return;
    }
    const cleanText = normalizeTextForSpeech(text);
    if (!cleanText) {
      setSpeakingLogId(null);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang =
      replyLanguage === 'ur' || /[\u0600-\u06FF]/.test(cleanText)
        ? 'ur-PK'
        : 'en-US';
    utterance.onend = () => setSpeakingLogId(null);
    utterance.onerror = () => setSpeakingLogId(null);
    setSpeakingLogId(logId);
    window.speechSynthesis.speak(utterance);
  };

  const speakReply = async (
    logId: string,
    text: string,
    replyLanguage: LanguageMode
  ) => {
    stopSpeaking();
    setVoiceError(null);
    setSpeakingLogId(logId);
    setIsGeneratingSpeech(true);

    try {
      const res = await fetch('/api/agent/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language: replyLanguage }),
      });
      const data = (await res.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };

      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Voice playback unavailable');
      }

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      const url = URL.createObjectURL(blob);
      activeAudioUrlRef.current = url;

      const audio = new Audio(url);
      activeAudioRef.current = audio;
      setIsGeneratingSpeech(false);

      audio.onended = () => {
        if (activeAudioUrlRef.current === url) {
          URL.revokeObjectURL(url);
          activeAudioUrlRef.current = null;
        }
        activeAudioRef.current = null;
        setSpeakingLogId(null);
      };
      audio.onerror = () => {
        speakWithBrowserFallback(logId, text, replyLanguage);
      };

      await audio.play();
    } catch {
      setIsGeneratingSpeech(false);
      speakWithBrowserFallback(logId, text, replyLanguage);
    }
  };

  const executeCommandText = async (rawCommand: string) => {
    const trimmed = rawCommand.trim();
    if (!trimmed || isRunningCommand) return;
    setIsRunningCommand(true);
    setCommandError(null);
    setVoiceError(null);
    setLiveTraceSteps([
      {
        id: 'step_init',
        phase: 'memory_context',
        status: 'active',
        labelEn: 'Understanding prompt & gathering context',
        labelUr: 'پرومٹ سمجھی جا رہی ہے اور معلومات اکٹھی ہو رہی ہیں',
        elapsedMs: 0,
      },
    ]);
    setLiveReplyPreview('');
    setLiveElapsedMs(0);

    try {
      const createdLog = await onExecuteCommand(trimmed, {
        onStep: (step) => {
          setLiveTraceSteps((prev) => upsertTraceStep(prev, step));
        },
        onPreview: (replyPreview) => {
          setLiveReplyPreview(replyPreview);
        },
      });
      setCommandInput('');
      if (voiceReplyEnabled && createdLog?.reply) {
        void speakReply(createdLog.id, createdLog.reply, createdLog.language);
      }
    } catch (err) {
      setCommandError(
        err instanceof Error ? err.message : 'Command execution failed'
      );
    } finally {
      setIsRunningCommand(false);
    }
  };

  const handleSubmitCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeCommandText(commandInput);
  };

  const startBrowserSpeechRecognitionFallback = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };

    const RecognitionCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      setVoiceError(
        language === 'ur'
          ? 'اس براؤزر یا ڈیوائس پر مائیکروفون دستیاب نہیں ہے۔'
          : 'Microphone input is not supported or permitted in this browser.'
      );
      return;
    }

    const rec = new RecognitionCtor();
    rec.lang = language === 'ur' ? 'ur-PK' : 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setIsRecordingVoice(true);

    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim() ?? '';
      setIsRecordingVoice(false);
      if (transcript) {
        setCommandInput(transcript);
        void executeCommandText(transcript);
      }
    };
    rec.onerror = () => {
      setIsRecordingVoice(false);
      setVoiceError(
        language === 'ur'
          ? 'مائیکروفون سے آواز ریکارڈ نہیں ہو سکی۔ براہِ کرم اجازت چیک کریں۔'
          : 'Could not capture voice. Please check microphone permissions.'
      );
    };
    rec.onend = () => setIsRecordingVoice(false);
    rec.start();
  };

  const stopRecordingAndTranscribe = () => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
  };

  const handleToggleVoiceInput = async () => {
    setVoiceError(null);
    if (isTranscribingVoice || isRunningCommand) return;

    if (isRecordingVoice) {
      stopRecordingAndTranscribe();
      return;
    }

    stopSpeaking();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      startBrowserSpeechRecognitionFallback();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = pickSupportedRecordingMimeType((m) =>
        MediaRecorder.isTypeSupported(m)
      );
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      setRecordingSeconds(0);
      setIsRecordingVoice(true);

      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 44) {
            stopRecordingAndTranscribe();
          }
          return prev + 1;
        });
      }, 1000);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        if (recordingTimerRef.current) {
          window.clearInterval(recordingTimerRef.current);
          recordingTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsRecordingVoice(false);

        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        if (audioBlob.size < 100) {
          setVoiceError(
            language === 'ur'
              ? 'آواز ریکارڈ نہیں ہو سکی، دوبارہ بولیں۔'
              : 'No audio captured. Please try speaking again.'
          );
          return;
        }

        setIsTranscribingVoice(true);
        try {
          const base64DataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () =>
              typeof reader.result === 'string'
                ? resolve(reader.result)
                : reject(new Error('Failed to read audio recording'));
            reader.onerror = () =>
              reject(new Error('Failed to read audio recording'));
            reader.readAsDataURL(audioBlob);
          });

          const res = await fetch('/api/agent/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64DataUrl,
              mimeType,
              language,
            }),
          });
          const data = (await res.json()) as {
            transcript?: string;
            error?: string;
          };

          if (!res.ok || !data.transcript?.trim()) {
            throw new Error(
              data.error ||
                (language === 'ur'
                  ? 'آواز سمجھنے میں مسئلہ آیا۔'
                  : 'Unable to transcribe voice command.')
            );
          }

          const transcript = data.transcript.trim();
          setCommandInput(transcript);
          await executeCommandText(transcript);
        } catch (err) {
          setVoiceError(
            err instanceof Error
              ? err.message
              : 'Voice command processing failed.'
          );
        } finally {
          setIsTranscribingVoice(false);
        }
      };

      recorder.start(250);
    } catch {
      startBrowserSpeechRecognitionFallback();
    }
  };

  const handleSynthesizeUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpgrading) return;
    setIsUpgrading(true);
    setUpgradeError(null);
    try {
      await onSynthesizeUpgrade(
        upgradePrompt.trim() ||
          'Analyze competitor cricket app gaps and synthesize the highest-value live scoring or broadcasting upgrade'
      );
      setUpgradePrompt('');
    } catch (err) {
      setUpgradeError(
        err instanceof Error ? err.message : 'Self-upgrade failed'
      );
    } finally {
      setIsUpgrading(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Live Match Snapshot + Agent Command Console */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left 7 cols: Command Console (dynamically styled by agentState.uiConfig) */}
        <section
          aria-label="Agent Command Console"
          data-console-style={consoleStyle}
          data-console-ease={uiCfg?.consoleEaseMode ?? 'standard'}
          className={`min-w-0 lg:col-span-7 overflow-hidden rounded-2xl border transition-all ${
            isDarkConsole
              ? 'border-emerald-500/40 bg-slate-950 text-white shadow-lg'
              : isModernConsole
                ? 'border-emerald-300 bg-white shadow-md'
                : 'border-slate-200 bg-white'
          }`}
        >
          {/* Modern Studio Header Strip when evolved */}
          {(isModernConsole || isDarkConsole) && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs ${
                isDarkConsole
                  ? 'border-b border-slate-800 bg-slate-900/90 text-emerald-300'
                  : 'bg-slate-900 text-white'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>
                  {language === 'ur'
                    ? 'جدید اور آسان کمانڈ کنسول فعال ہے'
                    : 'Modern Guided Command Console Active'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {uiCfg?.modifiedFiles && uiCfg.modifiedFiles.length > 0 && (
                  <span className="hidden sm:inline font-mono text-[11px] text-slate-300">
                    {uiCfg.modifiedFiles.length} TS files synced
                  </span>
                )}
                {isCustomizedUi && (
                  <button
                    type="button"
                    onClick={handleResetUi}
                    disabled={resettingUi}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-600 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-100 hover:bg-slate-700"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>{language === 'ur' ? 'پرانا ڈیزائن' : 'Reset Layout'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h1
                  className={`font-display text-2xl font-bold tracking-tight ${
                    isDarkConsole ? 'text-white' : 'text-slate-950'
                  }`}
                  style={{ textWrap: 'balance' }}
                >
                  {isCustomizedUi
                    ? language === 'ur'
                      ? uiCfg?.customTitleUr || 'کمانڈ کنسول — کرکٹ AI ایجنٹ'
                      : uiCfg?.customTitleEn || 'Command Console — Cricket AI Agent'
                    : language === 'ur'
                      ? 'کمانڈ کنسول — کرکٹ AI ایجنٹ'
                      : 'Command Console — Cricket AI Agent'}
                </h1>
                <p
                  className={`mt-1 text-sm ${
                    isDarkConsole ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  {isCustomizedUi
                    ? language === 'ur'
                      ? uiCfg?.customSubtitleUr
                      : uiCfg?.customSubtitleEn
                    : language === 'ur'
                      ? 'اردو یا انگریزی میں ہدایت دیں۔ ایجنٹ اسکورنگ، براڈکاسٹنگ، کھلاڑیوں کے اسٹیٹس اور خودکار اپ گریڈ خود انجام دیتا ہے۔'
                      : 'Issue instructions in Urdu or English. The agent executes scoring updates, broadcast changes, app audits, and self-upgrades directly.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={voiceReplyEnabled}
                  onClick={() => {
                    if (voiceReplyEnabled) stopSpeaking();
                    setVoiceReplyEnabled((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    voiceReplyEnabled
                      ? isDarkConsole
                        ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-300'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : isDarkConsole
                        ? 'border-slate-700 bg-slate-900 text-slate-400'
                        : 'border-slate-200 bg-slate-50 text-slate-500'
                  }`}
                >
                  {voiceReplyEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {voiceReplyEnabled
                      ? copy.voiceAutoReplyOn
                      : copy.voiceAutoReplyOff}
                  </span>
                </button>
                {isCustomizedUi && !isModernConsole && !isDarkConsole && (
                  <button
                    type="button"
                    onClick={handleResetUi}
                    disabled={resettingUi}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>{language === 'ur' ? 'ری سیٹ' : 'Reset'}</span>
                  </button>
                )}
                <div
                  className={`font-mono text-xs tabular-nums ${
                    isDarkConsole ? 'text-emerald-300' : 'text-slate-500'
                  }`}
                >
                  v{agentState.version} · {agentState.capabilities.length} modules
                </div>
              </div>
            </div>

            {/* Active Focus Goal & Memory Status Strip */}
            {(() => {
              const activeGoal = agentState.memory
                ? getActiveGoal(agentState.memory)
                : undefined;
              const memTurns = agentState.memory?.episodicTurns.length ?? 0;
              const memLimit = agentState.memory?.contextWindowLimit ?? 16;
              const memFacts = agentState.memory?.pinnedFacts.length ?? 0;
              return (
                <div
                  className={`mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                    activeGoal
                      ? isDarkConsole
                        ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                        : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                      : isDarkConsole
                        ? 'border-slate-800 bg-slate-900/70 text-slate-300'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-semibold">
                      {language === 'ur' ? 'فوکس:' : 'Focus:'}
                    </span>
                    <span className="truncate font-medium" dir="auto">
                      {activeGoal
                        ? activeGoal.title
                        : language === 'ur'
                          ? 'عمومی موڈ (مقصد لاک کرنے کے لیے نیچے دیکھیں)'
                          : 'General Mode (Lock a goal below to isolate scope)'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px]">
                    <span>
                      {memTurns}/{memLimit} turns · {memFacts} facts
                    </span>
                    <a
                      href="#agent-memory-focus-panel"
                      className={`font-sans font-semibold underline-offset-2 hover:underline ${
                        isDarkConsole ? 'text-emerald-300' : 'text-emerald-800'
                      }`}
                    >
                      {language === 'ur' ? 'میموری و فوکس' : 'Manage Focus'}
                    </a>
                  </div>
                </div>
              );
            })()}

            {/* Easy Guided Action Tiles (shown when consoleEaseMode === 'easy_guided') */}
            {isEasyGuided && (
              <div className="mt-5">
                <div
                  className={`text-xs font-semibold ${
                    isDarkConsole ? 'text-emerald-300' : 'text-emerald-800'
                  }`}
                >
                  {language === 'ur'
                    ? 'آسان ایک کلک آپشنز (منتخب کریں):'
                    : 'Easy 1-Click Actions:'}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {guidedActions.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => setCommandInput(item.prompt)}
                        className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition-colors ${
                          isDarkConsole
                            ? 'border-slate-800 bg-slate-900 text-white hover:border-emerald-500'
                            : 'border-slate-200 bg-slate-50/80 text-slate-900 hover:border-emerald-600 hover:bg-emerald-50/50'
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 ${
                            isDarkConsole ? 'text-emerald-400' : 'text-emerald-700'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold">{item.label}</span>
                        <span
                          className={`text-[11px] leading-tight ${
                            isDarkConsole ? 'text-slate-400' : 'text-slate-500'
                          }`}
                        >
                          {item.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmitCommand} className="mt-5 space-y-3">
              <label htmlFor="agent-command-input" className="sr-only">
                Agent Command
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1 min-w-0">
                  <Terminal
                    className={`pointer-events-none absolute top-3.5 h-4 w-4 ${
                      language === 'ur' ? 'right-3' : 'left-3'
                    } ${
                      isDarkConsole ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <input
                    id="agent-command-input"
                    type="text"
                    value={commandInput}
                    onChange={(e) => setCommandInput(e.target.value)}
                    placeholder={copy.commandPlaceholder}
                    dir="auto"
                    className={`w-full min-h-[46px] rounded-xl border py-2 text-sm focus:outline-none ${
                      language === 'ur' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                    } ${
                      isDarkConsole
                        ? 'border-slate-700 bg-slate-900 text-white placeholder:text-slate-400 focus:border-emerald-500'
                        : 'border-slate-300 bg-slate-50 text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white'
                    }`}
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleVoiceInput}
                    disabled={isTranscribingVoice || isRunningCommand}
                    aria-label={
                      isRecordingVoice
                        ? copy.voiceListening
                        : copy.voiceCommandLabel
                    }
                    className={`inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isRecordingVoice
                        ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
                        : isDarkConsole
                          ? 'border-slate-700 bg-slate-900 text-emerald-300 hover:border-emerald-500'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                    } disabled:opacity-50`}
                  >
                    {isRecordingVoice ? (
                      <>
                        <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                        <span>
                          {copy.voiceListening} ({formatRecordingDuration(recordingSeconds)})
                        </span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {isTranscribingVoice
                            ? copy.voiceTranscribing
                            : copy.voiceCommandLabel}
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="submit"
                    disabled={isRunningCommand || !commandInput.trim()}
                    className="inline-flex flex-1 sm:flex-initial min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>{isRunningCommand ? 'Running...' : copy.runCommand}</span>
                  </button>
                </div>
              </div>
            </form>

            {(isRecordingVoice || isTranscribingVoice || speakingLogId) && (
              <div
                aria-live="polite"
                className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
                  isRecordingVoice
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : isDarkConsole
                      ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-200'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                <div className="flex items-center gap-2">
                  {isRecordingVoice ? (
                    <Mic className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                  )}
                  <span>
                    {isRecordingVoice
                      ? language === 'ur'
                        ? `آواز ریکارڈ ہو رہی ہے (${formatRecordingDuration(recordingSeconds)}) — بولنے کے بعد "رکیں اور بھیجیں" دبائیں`
                        : `Listening (${formatRecordingDuration(recordingSeconds)}) — speak your command and tap Stop & Send`
                      : isTranscribingVoice
                        ? copy.voiceTranscribing
                        : isGeneratingSpeech
                          ? language === 'ur'
                            ? 'وائس جواب تیار ہو رہا ہے...'
                            : 'Preparing spoken reply...'
                          : copy.voiceSpeaking}
                  </span>
                </div>
                {speakingLogId && (
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="inline-flex items-center gap-1 rounded-md border border-current/30 px-2 py-0.5 text-[11px] font-semibold hover:bg-black/5"
                  >
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span>{copy.voiceStop}</span>
                  </button>
                )}
              </div>
            )}

            {/* Google Gemini-Style Compact Live Processing Shortcut & Streaming Preview */}
            {isRunningCommand && (
              <div
                id="agent-live-processing-bar"
                role="status"
                aria-live="polite"
                className={`mt-3 rounded-xl border transition-all ${
                  isDarkConsole
                    ? 'border-emerald-500/40 bg-slate-900/90 text-slate-100'
                    : 'border-emerald-200 bg-emerald-50/70 text-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Loader2
                      className="h-3.5 w-3.5 shrink-0 animate-spin text-emerald-600"
                      aria-hidden="true"
                    />
                    <span
                      className="truncate text-xs font-medium"
                      dir="auto"
                    >
                      {getHeadlineTraceStep(liveTraceSteps, language)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isDarkConsole ? 'text-emerald-300' : 'text-emerald-800'
                      }`}
                    >
                      {formatElapsedTime(liveElapsedMs)}
                    </span>
                    <button
                      type="button"
                      aria-expanded={isLiveTraceExpanded}
                      onClick={() => setIsLiveTraceExpanded((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                        isDarkConsole
                          ? 'border-slate-700 bg-slate-800 text-slate-200 hover:border-emerald-500'
                          : 'border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50'
                      }`}
                    >
                      <span>{language === 'ur' ? 'تفصیل' : 'Steps'}</span>
                      {isLiveTraceExpanded ? (
                        <ChevronUp className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3 w-3" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {isLiveTraceExpanded && liveTraceSteps.length > 0 && (
                  <div
                    className={`border-t px-3.5 py-2 space-y-1.5 text-xs ${
                      isDarkConsole
                        ? 'border-slate-800 bg-slate-950/60'
                        : 'border-emerald-200/70 bg-white/80'
                    }`}
                  >
                    {liveTraceSteps.map((step) => (
                      <div
                        key={step.id}
                        className="flex items-start justify-between gap-2"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          {step.status === 'done' ? (
                            <CheckCircle2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                              aria-hidden="true"
                            />
                          ) : (
                            <Loader2
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-emerald-600"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0" dir="auto">
                            <span className="font-semibold">
                              {language === 'ur' ? step.labelUr : step.labelEn}
                            </span>
                            {(language === 'ur' ? step.detailUr : step.detailEn) && (
                              <span
                                className={`ml-1.5 text-[11px] ${
                                  isDarkConsole ? 'text-slate-400' : 'text-slate-600'
                                }`}
                              >
                                — {language === 'ur' ? step.detailUr : step.detailEn}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                          {formatElapsedTime(step.elapsedMs)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {liveReplyPreview && (
                  <div
                    className={`border-t px-3.5 py-2.5 text-sm leading-relaxed ${
                      isDarkConsole
                        ? 'border-slate-800 bg-slate-950/80 text-emerald-100'
                        : 'border-emerald-200/70 bg-white text-slate-800'
                    }`}
                    dir="auto"
                  >
                    {liveReplyPreview}
                    <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-emerald-600 align-middle" />
                  </div>
                )}
              </div>
            )}

            {(commandError || voiceError) && (
              <div
                role="alert"
                dir="auto"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 break-words"
              >
                {voiceError || commandError}
              </div>
            )}

            {/* Quick Command Prompts */}
            <div className="mt-4">
              <div
                className={`text-xs font-medium ${
                  isDarkConsole ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {language === 'ur' ? 'فوری کمانڈز:' : 'Quick Commands:'}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {quickCommands.map((qc) => (
                  <button
                    key={qc}
                    type="button"
                    onClick={() => setCommandInput(qc)}
                    className={`rounded-lg border px-3 py-1.5 text-left text-xs transition-colors ${
                      isDarkConsole
                        ? 'border-slate-800 bg-slate-900 text-slate-200 hover:border-emerald-500'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-600 hover:bg-emerald-50/40'
                    }`}
                    dir="auto"
                  >
                    {qc}
                  </button>
                ))}
              </div>
            </div>

            {/* Recent Agent Execution Logs */}
            <div
              className={`mt-6 border-t pt-4 ${
                isDarkConsole ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  className={`text-xs font-semibold uppercase tracking-wide ${
                    isDarkConsole ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {language === 'ur'
                    ? 'حالیہ کمانڈ ریکارڈ'
                    : 'Recent Executed Commands'}
                </h2>
                {agentState.commandLogs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowAllLogs((v) => !v)}
                    className={`text-xs font-medium ${
                      isDarkConsole
                        ? 'text-emerald-400 hover:text-emerald-300'
                        : 'text-emerald-700 hover:text-emerald-800'
                    }`}
                  >
                    {showAllLogs
                      ? language === 'ur'
                        ? 'مختصر کریں'
                        : 'Show Latest Only'
                      : language === 'ur'
                        ? `سب دیکھیں (${agentState.commandLogs.slice(0, 4).length})`
                        : `Show All (${agentState.commandLogs.slice(0, 4).length})`}
                  </button>
                )}
              </div>
              <div
                className={`mt-3 divide-y ${
                  isDarkConsole ? 'divide-slate-800' : 'divide-slate-100'
                }`}
              >
                {(showAllLogs
                  ? agentState.commandLogs.slice(0, 4)
                  : agentState.commandLogs.slice(0, 1)
                ).map((log) => (
                  <div key={log.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <p
                        className={`text-xs font-semibold ${
                          isDarkConsole ? 'text-white' : 'text-slate-900'
                        }`}
                        dir="auto"
                      >
                        {log.command}
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            speakingLogId === log.id
                              ? stopSpeaking()
                              : void speakReply(log.id, log.reply, log.language)
                          }
                          aria-label={
                            speakingLogId === log.id
                              ? `${copy.voiceStop} ${log.command}`
                              : `${copy.voiceListen} ${log.command}`
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            speakingLogId === log.id
                              ? 'border-emerald-600 bg-emerald-700 text-white'
                              : isDarkConsole
                                ? 'border-slate-700 bg-slate-900 text-emerald-300 hover:border-emerald-500'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-emerald-600 hover:text-emerald-800'
                          }`}
                        >
                          {speakingLogId === log.id ? (
                            <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                          ) : (
                            <Volume2 className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>
                            {speakingLogId === log.id
                              ? copy.voiceStop
                              : copy.voiceListen}
                          </span>
                        </button>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {new Date(log.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>
                    <p
                      className={`mt-1.5 text-sm leading-relaxed whitespace-pre-line ${
                        log.status === 'error'
                          ? 'text-red-500'
                          : isDarkConsole
                            ? 'text-slate-200'
                            : 'text-slate-700'
                      }`}
                      dir="auto"
                    >
                      {log.reply}
                    </p>
                    {log.sources && log.sources.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {log.sources.map((src, sIdx) => {
                          const safeHref = sanitizeDisplayHref(src.url);
                          if (!safeHref) return null;
                          return (
                            <a
                              key={`${log.id}_src_${sIdx}`}
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                isDarkConsole
                                  ? 'border-slate-700 bg-slate-900 text-emerald-300 hover:border-emerald-500'
                                  : 'border-slate-200 bg-slate-50 text-emerald-800 hover:border-emerald-600'
                              }`}
                            >
                              <span>{src.title}</span>
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          );
                        })}
                      </div>
                    )}
                    {log.executedActions.length > 0 && (
                      <div
                        className={`mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs ${
                          isDarkConsole ? 'text-emerald-400' : 'text-emerald-800'
                        }`}
                      >
                        {log.intentBadge && (
                          <span className="font-mono text-[11px] opacity-80">
                            [{log.intentBadge}]
                          </span>
                        )}
                        {log.executedActions.map((act, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1">
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>{act}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {log.traceSteps && log.traceSteps.length > 0 && (
                      <div className="mt-2">
                        <button
                          type="button"
                          aria-expanded={Boolean(expandedLogTraceIds[log.id])}
                          onClick={() =>
                            setExpandedLogTraceIds((prev) => ({
                              ...prev,
                              [log.id]: !prev[log.id],
                            }))
                          }
                          className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                            isDarkConsole
                              ? 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-500'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-600 hover:text-emerald-800'
                          }`}
                        >
                          <Zap className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                          <span>
                            {language === 'ur'
                              ? `${log.durationMs !== undefined ? `${formatElapsedTime(log.durationMs)} · ` : ''}${log.traceSteps.length} مراحل (اکٹھی کی گئی معلومات)`
                              : `${log.durationMs !== undefined ? `${formatElapsedTime(log.durationMs)} · ` : ''}${log.traceSteps.length} gathered steps`}
                          </span>
                          {expandedLogTraceIds[log.id] ? (
                            <ChevronUp className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>

                        {expandedLogTraceIds[log.id] && (
                          <div
                            className={`mt-1.5 rounded-lg border px-3 py-2 space-y-1 text-[11px] ${
                              isDarkConsole
                                ? 'border-slate-800 bg-slate-900/70 text-slate-300'
                                : 'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                          >
                            {log.traceSteps.map((st) => (
                              <div
                                key={st.id}
                                className="flex items-start justify-between gap-2"
                              >
                                <div className="flex items-start gap-1.5 min-w-0" dir="auto">
                                  <CheckCircle2
                                    className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    <strong>
                                      {language === 'ur' ? st.labelUr : st.labelEn}
                                    </strong>
                                    {(language === 'ur' ? st.detailUr : st.detailEn)
                                      ? ` — ${language === 'ur' ? st.detailUr : st.detailEn}`
                                      : ''}
                                  </span>
                                </div>
                                <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                                  {formatElapsedTime(st.elapsedMs)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right 5 cols: Active Match Summary & Quick Launch */}
        <aside className="min-w-0 lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>{activeMatch?.format ?? 'T20'} · {activeMatch?.venue}</span>
              <span className="font-semibold text-emerald-700">
                {activeMatch?.status === 'live' ? 'LIVE' : activeMatch?.status?.toUpperCase()}
              </span>
            </div>

            <h2 className="mt-2 font-display text-lg font-bold text-slate-950">
              {activeMatch?.title ?? 'No Active Match'}
            </h2>

            {activeInn && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <div className="flex items-baseline justify-between">
                  <div>
                    <div className="text-xs font-medium text-slate-500">
                      {activeInn.battingTeam}
                    </div>
                    <div className="mt-0.5 font-mono text-3xl font-bold text-slate-950 tabular-nums">
                      {activeInn.runs}/{activeInn.wickets}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-sm font-semibold text-slate-800 tabular-nums">
                      {formatOvers(activeInn.legalBalls)} / {activeMatch?.oversLimit} ov
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                      CRR {calcCurrentRunRate(activeInn.runs, activeInn.legalBalls)}
                    </div>
                  </div>
                </div>

                {activeInn.ballHistory.length > 0 && (
                  <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
                    <span className="text-xs text-slate-500 mr-1 shrink-0">
                      Recent:
                    </span>
                    {activeInn.ballHistory.slice(-6).map((b) => (
                      <span
                        key={b.id}
                        className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-md px-1.5 font-mono text-xs font-semibold tabular-nums ${
                          b.isWicket
                            ? 'bg-red-100 text-red-800'
                            : b.runsOffBat === 4 || b.runsOffBat === 6
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateTab('scorer')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
              >
                <span>Open Live Scorer</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('broadcast')}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              >
                <span>Broadcast Studio</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Linked Apps & Connected Repositories Summary Card */}
          <section
            aria-label="Linked Apps Summary"
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  {language === 'ur'
                    ? `لنکڈ ایپس (${linkedApps.length}) · ریپوزٹریز (${connectedRepos.length})`
                    : `Apps (${linkedApps.length}) · Repos (${connectedRepos.length})`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('benchmarks')}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
              >
                <span>{language === 'ur' ? 'ایپ / ریپوزٹری' : 'Connect'}</span>
                <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>

            {linkedApps.length === 0 && connectedRepos.length === 0 ? (
              <p className="mt-2.5 text-xs leading-relaxed text-slate-500">
                {language === 'ur'
                  ? 'ابھی کوئی ایپ یا ریپوزٹری منسلک نہیں ہے۔ GitHub ریپوزٹری، کوڈ فائلز یا ایپ URL جوڑنے کے لیے "ایپ / ریپوزٹری" دبائیں۔'
                  : 'No external apps or repositories connected yet. Click Connect to link a GitHub repository, source code, or app URL.'}
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {connectedRepos.slice(0, 4).map((repo) => (
                  <li
                    key={repo.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-emerald-100 bg-emerald-50/40 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {repo.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {repo.filesCount}{' '}
                        {language === 'ur' ? 'فائلیں' : 'files'} ·{' '}
                        {repo.functions.length}{' '}
                        {language === 'ur' ? 'فنکشنز' : 'fns'} ·{' '}
                        {repo.workingRelations?.length ?? 0}{' '}
                        {language === 'ur' ? 'ریلیشنز' : 'relations'}
                      </div>
                    </div>
                    <span className="rounded border border-emerald-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 shrink-0">
                      {language === 'ur' ? 'الگ والٹ' : 'Isolated'}
                    </span>
                  </li>
                ))}
                {linkedApps.slice(0, 4).map((app) => (
                  <li
                    key={app.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {app.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {app.appFunctions?.length ?? app.detectedFeatures.length}{' '}
                        {language === 'ur' ? 'فنکشنز' : 'fns'} ·{' '}
                        {app.workingRelations?.length ?? 0}{' '}
                        {language === 'ur' ? 'ریلیشنز' : 'relations'} ·{' '}
                        {app.memoryNotes?.length ?? 0}{' '}
                        {language === 'ur' ? 'نوٹس' : 'notes'}
                      </div>
                    </div>
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 shrink-0">
                      {language === 'ur' ? 'الگ والٹ' : app.connectionType}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {clonedSubApps.length > 0 && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">
                    {language === 'ur'
                      ? `${clonedSubApps.length} کلون شدہ سب ایپس چل رہی ہیں`
                      : `${clonedSubApps.length} Cloned Sub-App(s) Running`}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {clonedSubApps.map((s) => s.name).join(', ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('benchmarks')}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100 shrink-0"
                >
                  {language === 'ur' ? 'چلائیں' : 'Open'}
                </button>
              </div>
            )}
          </section>

          {/* Core Capabilities List */}
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Agent Capabilities · v{agentState.version}
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              {agentState.capabilities.map((cap, i) => (
                <li key={i} className="flex items-start gap-2">
                  <Check
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden="true"
                  />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* Universal Central Intelligence, Software Engineer Studio & Child Agents Fleet */}
      <CentralIntelligencePanel
        centralCore={agentState.centralCore}
        spawnedAgents={agentState.spawnedAgents ?? []}
        engineeredApps={agentState.engineeredApps ?? []}
        language={language}
        onUpdateCoreConfig={onUpdateCentralCore}
        onEngineerApp={onEngineerApp}
        onCreateChildAgent={onCreateChildAgent}
        onRunChildAgent={onRunChildAgent}
        onToggleChildAgent={onToggleChildAgent}
        onDeleteChildAgent={onDeleteChildAgent}
        onOpenLiveRunner={() => {
          onNavigateTab('benchmarks');
          window.setTimeout(() => {
            document
              .getElementById('subapp-runner-section')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }}
      />

      {/* Expanded Multi-Tier Context Memory & Goal Focus Control */}
      <AgentMemoryPanel
        memory={agentState.memory}
        language={language}
        onUpdateGoal={onUpdateGoal}
        onUpdateFact={onUpdateFact}
        onUpdateMemorySettings={onUpdateMemorySettings}
      />

      {/* Agent Self-Needs Discovery, Browser Research & Tool Linking */}
      <AgentSelfNeedsPanel
        selfNeedsState={agentState.selfNeedsState}
        language={language}
        onScanNeeds={onScanSelfNeeds}
        onBrowserResearch={onBrowserResearch}
        onLinkNeed={onLinkSelfNeed}
        onDismissNeed={onDismissSelfNeed}
      />

      {/* Advanced System Tools Toggle when simplified UI mode hides clutter */}
      {!showAdvancedPanels ? (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-5 py-3.5">
          <div className="text-sm font-medium text-slate-700">
            {language === 'ur'
              ? 'آسان موڈ فعال ہے — سسٹم ڈی بگ، سکلز اور کوڈ اپ گریڈ پینلز مختصر کر دیے گئے ہیں'
              : 'Simplified mode active — Debug, Skills, and Code Evolution panels are tucked away'}
          </div>
          <button
            type="button"
            aria-expanded={false}
            onClick={() => setShowAdvancedPanels(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 shrink-0"
          >
            <span>
              {language === 'ur' ? 'ایڈوانس پینلز کھولیں' : 'Show System Tools'}
            </span>
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          {uiCfg?.showAdvancedPanelsByDefault === false && (
            <div className="flex justify-end">
              <button
                type="button"
                aria-expanded={true}
                onClick={() => setShowAdvancedPanels(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <span>
                  {language === 'ur' ? 'ایڈوانس پینلز چھپائیں' : 'Hide System Tools'}
                </span>
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Autonomous Self-Healing Debugging & Auto-Fix System */}
          <SelfHealingDebugPanel
            debugState={agentState.debugState}
            language={language}
            onScanAndFix={onScanAndFixDebug}
            onAutoFixError={onAutoFixDebugError}
            onToggleAutoFix={onToggleAutoFixDebug}
            onClearIncidents={onClearDebugIncidents}
          />

          {/* Agent Skills & Autonomous Self-Development System */}
          <SkillsStudioPanel
            skills={agentState.skills ?? []}
            agentVersion={agentState.version}
            language={language}
            onDevelopSkill={onDevelopSkill}
            onToggleSkill={onToggleSkill}
            onRunSkill={onRunSkill}
          />

          {/* Self-Upgrade Engine */}
      <section
        aria-label={copy.selfUpgradeTitle}
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agent Evolution · Current Version v{agentState.version}</span>
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-slate-950">
              {copy.selfUpgradeTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {copy.selfUpgradeSubtitle}
            </p>
          </div>

          <form
            onSubmit={handleSynthesizeUpgrade}
            className="flex w-full flex-col gap-2 sm:flex-row md:w-auto md:min-w-[440px]"
          >
            <label htmlFor="self-upgrade-input" className="sr-only">
              Custom Upgrade Instruction
            </label>
            <input
              id="self-upgrade-input"
              type="text"
              value={upgradePrompt}
              onChange={(e) => setUpgradePrompt(e.target.value)}
              placeholder={
                language === 'ur'
                  ? 'نیا فیچر لکھیں (مثلاً: پارٹنرشپ پریشر میٹر)'
                  : 'Describe new capability to add...'
              }
              dir="auto"
              className="flex-1 min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={isUpgrading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <span>{isUpgrading ? 'Upgrading...' : copy.proposeUpgrade}</span>
            </button>
          </form>
        </div>

        {upgradeError && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
          >
            {upgradeError}
          </div>
        )}

        {/* Available & Installed Upgrade Modules */}
        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
          {agentState.upgrades.map((upg) => (
            <div
              key={upg.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-600 tabular-nums">
                      v{upg.version}
                    </span>
                    {upg.evolution && (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                        Backend + Frontend
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-medium ${
                      upg.installed && upg.enabled
                        ? 'text-emerald-700'
                        : upg.installed
                          ? 'text-amber-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {upg.installed
                      ? upg.enabled
                        ? 'Active'
                        : 'Paused'
                      : 'Available'}
                  </span>
                </div>
                <h3 className="mt-2 font-display text-base font-semibold text-slate-900">
                  {language === 'ur' ? upg.titleUr : upg.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {language === 'ur' ? upg.summaryUr : upg.summary}
                </p>
                {upg.evolution && (
                  <div className="mt-2 font-mono text-[11px] text-emerald-800 truncate">
                    {upg.evolution.endpoint} · {upg.evolution.frontendFile}
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200/80">
                {!upg.installed ? (
                  <button
                    type="button"
                    onClick={() => onInstallOrToggleUpgrade('install', upg.id)}
                    className="w-full min-h-[40px] rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                  >
                    Install &amp; Upgrade Agent
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onInstallOrToggleUpgrade('toggle', upg.id)}
                    className={`inline-flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      upg.enabled
                        ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                        : 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{upg.enabled ? 'Disable Module' : 'Enable Module'}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
        </>
      )}

      {/* Live Working Widgets Unlocked by Self-Upgrades */}
      <div className="space-y-3">
        <h3 className="font-display text-lg font-bold text-slate-950">
          {copy.installedModules}
        </h3>
        <UpgradeWidgets
          upgrades={agentState.upgrades}
          match={activeMatch}
          language={language}
          onRollbackUpgrade={onRollbackUpgrade}
        />
      </div>
    </div>
  );
};
