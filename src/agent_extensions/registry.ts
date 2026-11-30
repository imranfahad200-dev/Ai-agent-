import type React from 'react';
import type { LanguageMode, MatchState } from '../types/cricket';
import { TargetChaseAdvisorExtension } from './target_chase_advisor';
import { PowerplayPressureMeterExtension } from './powerplay_pressure_meter';

export type EvolvedFrontendComponent = React.FC<{
  match?: MatchState;
  language: LanguageMode;
}>;

export const frontendExtensionRegistry: Record<string, EvolvedFrontendComponent> = {
  "target_chase_advisor": TargetChaseAdvisorExtension,
  "powerplay_pressure_meter": PowerplayPressureMeterExtension,
};
