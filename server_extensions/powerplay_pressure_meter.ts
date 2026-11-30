import type { AppStore } from '../src/types/cricket';
import { executeEvolvedBackendLogic } from '../src/utils/selfEvolutionEngine';

export const extensionMeta = {
  slug: "powerplay_pressure_meter",
  title: "Powerplay Pressure Meter (Backend API & Frontend UIWidget) ",
  endpoint: "/api/ext/powerplay_pressure_meter",
  inputFields: [
  {
    "key": "dotballs",
    "label": "Dot Balls Faced (Overs 1-6)",
    "labelUr": "ڈاٹ بالز (اوورز 1 تا 6)",
    "type": "number",
    "defaultValue": 14
  },
  {
    "key": "wicketslost",
    "label": "Wickets Lost",
    "labelUr": "گری ہوئی وکٹیں",
    "type": "number",
    "defaultValue": 2
  }
],
  computation: {
  "mode": "pressure_score",
  "metricLabel": "Powerplay Pressure Index",
  "metricLabelUr": "پاور پلے پریشر انڈیکس",
  "unit": "pts",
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
