import type { LanguageMode } from '../types/cricket';

export const UI_COPY: Record<
  LanguageMode,
  {
    brand: string;
    navAgent: string;
    navScorer: string;
    navBroadcast: string;
    navPlayers: string;
    navBenchmarks: string;
    newMatch: string;
    activeMatch: string;
    commandPlaceholder: string;
    runCommand: string;
    voiceCommandLabel: string;
    voiceListening: string;
    voiceTranscribing: string;
    voiceAutoReplyOn: string;
    voiceAutoReplyOff: string;
    voiceListen: string;
    voiceStop: string;
    voiceSpeaking: string;
    selfUpgradeTitle: string;
    selfUpgradeSubtitle: string;
    proposeUpgrade: string;
    installedModules: string;
    liveScorerTitle: string;
    broadcastStudioTitle: string;
    playersTitle: string;
    benchmarksTitle: string;
  }
> = {
  en: {
    brand: 'CricAgent Studio',
    navAgent: 'Agent Hub',
    navScorer: 'Live Scorer',
    navBroadcast: 'Broadcast',
    navPlayers: 'Players & Stats',
    navBenchmarks: 'Benchmarks',
    newMatch: 'New Match',
    activeMatch: 'Active Match',
    commandPlaceholder:
      'Command in Urdu or English (e.g. "Review CricClubs", "Score a 6")...',
    runCommand: 'Execute',
    voiceCommandLabel: 'Voice Command',
    voiceListening: 'Stop & Send',
    voiceTranscribing: 'Transcribing...',
    voiceAutoReplyOn: 'Voice Reply: ON',
    voiceAutoReplyOff: 'Voice Reply: OFF',
    voiceListen: 'Listen',
    voiceStop: 'Stop',
    voiceSpeaking: 'Speaking reply...',
    selfUpgradeTitle: 'Self-Upgrade Engine',
    selfUpgradeSubtitle:
      'Inspect active modules or command the AI Agent to write, verify, and deploy real Backend API + Frontend UI upgrades inside itself.',
    proposeUpgrade: 'Synthesize Upgrade',
    installedModules: 'Active Upgrade Modules',
    liveScorerTitle: 'Live Match Scorer',
    broadcastStudioTitle: 'TV Broadcast Studio',
    playersTitle: 'Players & Career Stats',
    benchmarksTitle: 'Cricket App Benchmarks',
  },
  ur: {
    brand: 'کرک ایجنٹ اسٹوڈیو',
    navAgent: 'ایجنٹ ہب',
    navScorer: 'لائیو اسکورر',
    navBroadcast: 'براڈکاسٹ',
    navPlayers: 'کھلاڑی و اعداد',
    navBenchmarks: 'ایپس کا جائزہ',
    newMatch: 'نیا میچ',
    activeMatch: 'فعال میچ',
    commandPlaceholder:
      'اردو یا انگریزی میں کمانڈ دیں (مثلاً: "لائیو کمنٹری بناؤ"، "CricClubs کا جائزہ لو"، "خود کو اپ گریڈ کرو")...',
    runCommand: 'عمل کریں',
    voiceCommandLabel: 'وائس کمانڈ',
    voiceListening: 'رکیں اور بھیجیں',
    voiceTranscribing: 'آواز سمجھی جا رہی ہے...',
    voiceAutoReplyOn: 'وائس جواب: آن',
    voiceAutoReplyOff: 'وائس جواب: آف',
    voiceListen: 'سنیں',
    voiceStop: 'روکیں',
    voiceSpeaking: 'وائس جواب چل رہا ہے...',
    selfUpgradeTitle: 'خودکار فل-اسٹیک اپ گریڈ انجن',
    selfUpgradeSubtitle:
      'موجودہ صلاحیتیں دیکھیں یا ایجنٹ کو حکم دیں کہ وہ بیک اینڈ API اور فرنٹ اینڈ UI دونوں میں خودکار تبدیلیاں کر کے خود کو اپ گریڈ کرے۔',
    proposeUpgrade: 'نیا اپ گریڈ بنائیں',
    installedModules: 'فعال اپ گریڈ ماڈیولز',
    liveScorerTitle: 'لائیو میچ اسکورنگ',
    broadcastStudioTitle: 'ٹی وی براڈکاسٹ اسٹوڈیو',
    playersTitle: 'کھلاڑیوں کے اعدادوشمار',
    benchmarksTitle: 'کرکٹ ایپس کا جائزہ',
  },
};
