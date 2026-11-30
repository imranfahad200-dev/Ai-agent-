import type { UiEvolutionConfig } from '../src/types/cricket';

export const activeUiPolicy: UiEvolutionConfig = {
  "isCustomized": true,
  "consoleStyle": "modern_glass",
  "consoleEaseMode": "easy_guided",
  "accentColor": "indigo",
  "showAdvancedPanelsByDefault": false,
  "compactHistory": true,
  "customTitleEn": "CricAgent Hub",
  "customTitleUr": "کرک ایجنٹ ہب",
  "customSubtitleEn": "Your smart cricket command center",
  "customSubtitleUr": "آپ کا سمارٹ کرکٹ کمانڈ سینٹر",
  "customQuickCommandsEn": [
    "Analyze match",
    "Generate strategy",
    "Get stats"
  ],
  "customQuickCommandsUr": [
    "میچ کا تجزیہ",
    "حکمت عملی بنائیں",
    "شماریات دکھائیں"
  ],
  "rationaleEn": "Transitioned to a modern glass aesthetic with hidden advanced tools and guided, compact navigation to prioritize clarity and ease of use.",
  "rationaleUr": "ایک جدید گلاس جمالیات کی طرف منتقلی کی گئی ہے جس میں پیچیدہ ٹولز کو چھپا کر اور سادہ، کمپیکٹ نیویگیشن شامل کی گئی ہے تاکہ استعمال میں آسانی اور وضاحت کو ترجیح دی جا سکے۔",
  "modifiedFiles": [
    "server_extensions/ui_evolution_policy.ts",
    "src/agent_extensions/ui_evolution_config.ts"
  ],
  "updatedAt": "2026-11-30T08:28:30.925Z"
};

export function getActiveUiPolicy(): UiEvolutionConfig {
  return activeUiPolicy;
}
