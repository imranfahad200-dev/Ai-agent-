import React, { useState } from 'react';
import {
  Cpu,
  Play,
  Power,
  Sparkles,
} from 'lucide-react';
import type { AgentSkill, LanguageMode } from '../types/cricket';

interface SkillsStudioPanelProps {
  skills: AgentSkill[];
  agentVersion: string;
  language: LanguageMode;
  onDevelopSkill: (goal?: string) => Promise<void>;
  onToggleSkill: (skillId: string) => Promise<void>;
  onRunSkill: (skillId: string) => Promise<void>;
}

const categoryColors: Record<AgentSkill['category'], string> = {
  scoring: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  broadcast: 'bg-amber-50 text-amber-800 border-amber-200',
  analytics: 'bg-sky-50 text-sky-800 border-sky-200',
  coaching: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  automation: 'bg-slate-100 text-slate-800 border-slate-300',
};

export const SkillsStudioPanel: React.FC<SkillsStudioPanelProps> = ({
  skills,
  agentVersion,
  language,
  onDevelopSkill,
  onToggleSkill,
  onRunSkill,
}) => {
  const [goalInput, setGoalInput] = useState('');
  const [isDeveloping, setIsDeveloping] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const activeCount = skills.filter((s) => s.enabled).length;
  const selfBuiltCount = skills.filter((s) => s.autoDeveloped).length;

  const handleDevelop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDeveloping) return;
    setIsDeveloping(true);
    setStatusMsg(null);
    try {
      await onDevelopSkill(goalInput.trim() || undefined);
      setGoalInput('');
      setStatusMsg(
        language === 'ur'
          ? 'ایجنٹ نے نئی سکل خود تیار کر کے فعال کر دی ہے۔'
          : 'Agent developed and activated a new executable skill.'
      );
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Skill development failed'
      );
    } finally {
      setIsDeveloping(false);
    }
  };

  const handleAutoDevelop = async () => {
    if (isDeveloping) return;
    setIsDeveloping(true);
    setStatusMsg(null);
    try {
      await onDevelopSkill();
      setStatusMsg(
        language === 'ur'
          ? 'ایجنٹ نے خودکار طریقے سے اپنی صلاحیتوں کا جائزہ لے کر نئی سکل ڈویلپ کر لی ہے۔'
          : 'Agent analyzed cricket app gaps and self-developed a new skill.'
      );
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Auto-development failed'
      );
    } finally {
      setIsDeveloping(false);
    }
  };

  const handleRun = async (skillId: string) => {
    if (runningId) return;
    setRunningId(skillId);
    try {
      await onRunSkill(skillId);
    } finally {
      setRunningId(null);
    }
  };

  return (
    <section
      aria-label={
        language === 'ur'
          ? 'ایجنٹ سکلز اور خودکار ڈویلپمنٹ سسٹم'
          : 'Agent Skills & Self-Development System'
      }
      className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-700">
            <Cpu className="h-4 w-4" aria-hidden="true" />
            <span>
              {language === 'ur'
                ? `سکلز رجسٹری · v${agentVersion}`
                : `Skills & Self-Development · v${agentVersion}`}
            </span>
          </div>
          <h2 className="font-display text-xl font-bold text-slate-950">
            {language === 'ur'
              ? 'نئی سکلز اور خودکار ڈویلپمنٹ انجن'
              : 'Agent Skills & Self-Development Studio'}
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl" dir="auto">
            {language === 'ur'
              ? 'ایجنٹ کو نئی کرکٹ سکل بنانے کی ہدایت دیں یا اسے خودکار ڈویلپمنٹ پر لگائیں تاکہ وہ خود نئے ٹولز اور تجزیاتی فارمولے تیار کرے۔'
              : 'Train new cricket skills on demand or trigger autonomous self-development to synthesize, test, and register new executable agent capabilities.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-center">
            <div className="text-[11px] font-medium text-slate-500">
              {language === 'ur' ? 'فعال سکلز' : 'Active Skills'}
            </div>
            <div className="font-mono text-base font-bold text-emerald-700 tabular-nums">
              {activeCount}/{skills.length}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-center">
            <div className="text-[11px] font-medium text-slate-500">
              {language === 'ur' ? 'خود تیار کردہ' : 'Self-Built'}
            </div>
            <div className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {selfBuiltCount}
            </div>
          </div>
        </div>
      </div>

      {/* Self-Development Form */}
      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center">
        <form onSubmit={handleDevelop} className="flex flex-1 flex-col gap-2 sm:flex-row">
          <label htmlFor="skill-goal-input" className="sr-only">
            New skill goal or instruction
          </label>
          <input
            id="skill-goal-input"
            type="text"
            value={goalInput}
            onChange={(e) => setGoalInput(e.target.value)}
            placeholder={
              language === 'ur'
                ? 'نئی سکل لکھیں (مثلاً: باؤلنگ میچ اپ انجن)...'
                : 'Describe a skill to develop (e.g. "Powerplay Field Optimizer")...'
            }
            dir={language === 'ur' ? 'rtl' : 'ltr'}
            className="flex-1 min-h-[44px] rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={isDeveloping || !goalInput.trim()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isDeveloping
                ? language === 'ur'
                  ? 'تیار ہو رہی ہے...'
                  : 'Developing...'
                : language === 'ur'
                  ? 'نئی سکل بنائیں'
                  : 'Develop Skill'}
            </span>
          </button>
        </form>

        <button
          type="button"
          onClick={handleAutoDevelop}
          disabled={isDeveloping}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {isDeveloping
              ? language === 'ur'
                ? 'خودکار ڈویلپمنٹ...'
                : 'Building...'
              : language === 'ur'
                ? 'خودکار نئی سکل تیار کریں'
                : 'Auto-Develop Next Skill'}
          </span>
        </button>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900"
          dir="auto"
        >
          {statusMsg}
        </div>
      )}

      {/* Skills Grid */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        {skills.map((skill) => {
          const outputText =
            language === 'ur' ? skill.lastRunOutputUr : skill.lastRunOutputEn;
          return (
            <article
              key={skill.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                        categoryColors[skill.category]
                      }`}
                    >
                      {skill.category}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      v{skill.version}
                    </span>
                    {skill.autoDeveloped && (
                      <span className="text-[11px] font-semibold text-emerald-700">
                        · {language === 'ur' ? 'خود تیار کردہ' : 'Self-Developed'}
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {language === 'ur'
                      ? `استعمال: ${skill.usageCount}`
                      : `Runs: ${skill.usageCount}`}
                  </span>
                </div>

                <h3
                  className="mt-2 font-display text-base font-semibold text-slate-950"
                  dir="auto"
                >
                  {language === 'ur' ? skill.nameUr : skill.name}
                </h3>
                <p
                  className="mt-1 text-xs leading-relaxed text-slate-600"
                  dir="auto"
                >
                  {language === 'ur' ? skill.descriptionUr : skill.description}
                </p>

                {outputText && (
                  <div
                    className="mt-3 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-900 leading-relaxed"
                    dir="auto"
                  >
                    {outputText}
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center gap-2 border-t border-slate-200/80 pt-3">
                <button
                  type="button"
                  onClick={() => handleRun(skill.id)}
                  disabled={!skill.enabled || runningId === skill.id}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {runningId === skill.id
                      ? language === 'ur'
                        ? 'چل رہی ہے...'
                        : 'Running...'
                      : language === 'ur'
                        ? 'لائیو میچ پر چلائیں'
                        : 'Run on Live Match'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleSkill(skill.id)}
                  className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    skill.enabled
                      ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      : 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
                  }`}
                >
                  <Power className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {skill.enabled
                      ? language === 'ur'
                        ? 'بند کریں'
                        : 'Disable'
                      : language === 'ur'
                        ? 'فعال کریں'
                        : 'Enable'}
                  </span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
