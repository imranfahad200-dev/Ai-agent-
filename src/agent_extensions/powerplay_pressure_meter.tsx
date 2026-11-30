import React, { useState } from 'react';
import type { LanguageMode, MatchState } from '../types/cricket';

interface PowerplayPressureMeterExtensionProps {
  match?: MatchState;
  language: LanguageMode;
}

const INPUT_FIELDS = [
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
] as const;

export const PowerplayPressureMeterExtension: React.FC<PowerplayPressureMeterExtensionProps> = ({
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
      const res = await fetch("/api/ext/powerplay_pressure_meter", {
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
        {language === 'ur' ? "پاور پلے پریشر میٹر (بیک اینڈ API اور فرنٹ اینڈ UI ویجیٹ) " : "Powerplay Pressure Meter (Backend API & Frontend UIWidget) "}
      </h4>
      <p className="mt-1 text-xs text-slate-600">
        {language === 'ur' ? "پہلے چھ اوورز میں ڈاٹ بالز اور گری ہوئی وکٹوں کی بنیاد پر پاور پلے پریشر انڈیکس کا حساب لگاتا ہے۔" : "Calculates batting and bowling pressure index during overs 1-6 using dot balls and wickets lost."}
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
            ? "پاور پلے پریشر چیک کریں"
            : "Calculate Powerplay Pressure"}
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
