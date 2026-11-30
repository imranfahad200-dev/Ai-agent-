import type { AppStore } from '../src/types/cricket';
import { extensionMeta as meta_0, handleExtensionRequest as handle_0 } from './target_chase_advisor';
import { extensionMeta as meta_1, handleExtensionRequest as handle_1 } from './powerplay_pressure_meter';

export type EvolvedBackendHandler = (
  store: AppStore,
  input: Record<string, number | string>
) => Record<string, unknown>;

export const backendExtensionRegistry: Record<string, EvolvedBackendHandler> = {
  [meta_0.slug]: handle_0,
  [meta_1.slug]: handle_1,
};
