import type { AppStore } from '../src/types/cricket';
import { executeEvolvedBackendLogic } from '../src/utils/selfEvolutionEngine';

export const extensionMeta = {
  slug: "target_chase_advisor",
  title: "Target Chase Advisor",
  endpoint: "/api/ext/target_chase_advisor",
  inputFields: [
  {
    "key": "runsrequired",
    "label": "Runs Required",
    "labelUr": "درکار رنز",
    "type": "number",
    "defaultValue": 50
  },
  {
    "key": "ballsremaining",
    "label": "Balls Remaining",
    "labelUr": "باقی گیندیں",
    "type": "number",
    "defaultValue": 30
  }
],
  computation: {
  "mode": "target_chase_advisor",
  "metricLabel": "Required Run Rate",
  "metricLabelUr": "مطلوبہ رن ریٹ",
  "unit": "RR",
  "multiplier": 1
},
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
