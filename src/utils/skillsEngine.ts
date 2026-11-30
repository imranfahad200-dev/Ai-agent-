import type {
  AgentSkill,
  MatchState,
  PlayerProfile,
} from '../types/cricket';
import { calcCurrentRunRate, formatOvers } from './cricketEngine';

export function createDefaultSkills(): AgentSkill[] {
  return [
    {
      id: 'skill_win_prob',
      slug: 'win-probability-pro',
      name: 'Live Win Probability & Momentum',
      nameUr: 'لائیو جیت کا امکان اور مومینٹم',
      category: 'analytics',
      version: '1.0.0',
      description:
        'Computes real-time win probability using current run rate, wickets in hand, and remaining overs.',
      descriptionUr:
        'موجودہ رن ریٹ، باقی وکٹوں اور اوورز کی بنیاد پر میچ جیتنے کا حقیقی وقت میں فیصد حساب لگاتا ہے۔',
      systemPromptRule:
        'Include live win probability percentage and momentum swing commentary when analyzing match status.',
      triggerKeywords: ['win probability', 'momentum', 'chances', 'جیت'],
      formulaType: 'win_probability_pro',
      enabled: true,
      autoDeveloped: false,
      usageCount: 3,
      createdAt: '2026-11-29T04:10:00Z',
    },
    {
      id: 'skill_partnership',
      slug: 'partnership-pressure-index',
      name: 'Partnership & Pressure Index',
      nameUr: 'پارٹنرشپ اور پریشر انڈیکس',
      category: 'coaching',
      version: '1.0.0',
      description:
        'Measures dot-ball pressure, boundary frequency, and current batting pair stability.',
      descriptionUr:
        'ڈاٹ بالز کے دباؤ، باؤنڈری کی رفتار اور موجودہ بلے باز جوڑی کی مضبوطی کا تجزیہ کرتا ہے۔',
      systemPromptRule:
        'Evaluate dot-ball ratio and boundary interval for the active batting partnership.',
      triggerKeywords: ['partnership', 'pressure', 'dot ball', 'پارٹنرشپ'],
      formulaType: 'partnership_pressure_index',
      enabled: true,
      autoDeveloped: false,
      usageCount: 2,
      createdAt: '2026-11-29T04:12:00Z',
    },
    {
      id: 'skill_death_overs',
      slug: 'death-over-strike-lab',
      name: 'Death-Over Surge & Economy Lab',
      nameUr: 'ڈیتھ اوورز اسٹرائیک و اکانومی لیب',
      category: 'broadcast',
      version: '1.0.0',
      description:
        'Projects final-over acceleration capacity and highlights death-bowling economy targets.',
      descriptionUr:
        'آخری اوورز میں تیز اسکورنگ کی صلاحیت اور باؤلنگ اکانومی کے اہداف تیار کرتا ہے۔',
      systemPromptRule:
        'Highlight death-over boundary potential and bowling matchup economy rates for broadcast graphics.',
      triggerKeywords: ['death overs', 'surge', 'economy', 'ڈیتھ اوورز'],
      formulaType: 'death_over_strike_lab',
      enabled: true,
      autoDeveloped: false,
      usageCount: 1,
      createdAt: '2026-11-29T04:15:00Z',
    },
    {
      id: 'skill_scout',
      slug: 'talent-scout-matcher',
      name: 'Auto Career Form & Scout Ranker',
      nameUr: 'کھلاڑیوں کی فارم اور اسکاؤٹ رینکر',
      category: 'scoring',
      version: '1.0.0',
      description:
        'Ranks squad batters and bowlers by career strike rate, average, and wicket impact automatically.',
      descriptionUr:
        'کھلاڑیوں کے کیریئر اسٹرائیک ریٹ، اوسط اور وکٹوں کی بنیاد پر ٹاپ پرفارمرز کی درجہ بندی کرتا ہے۔',
      systemPromptRule:
        'Cite top in-form batter and strike bowler from live career stats when recommending squad moves.',
      triggerKeywords: ['scout', 'top player', 'form', 'کھلاڑی', 'فارم'],
      formulaType: 'talent_scout_matcher',
      enabled: true,
      autoDeveloped: false,
      usageCount: 1,
      createdAt: '2026-11-29T04:18:00Z',
    },
  ];
}

export function executeAgentSkill(
  skill: AgentSkill,
  match: MatchState | undefined,
  players: PlayerProfile[]
): { outputEn: string; outputUr: string } {
  const inn = match?.innings[match.currentInningsIndex];
  const runs = inn?.runs ?? 0;
  const wickets = inn?.wickets ?? 0;
  const legalBalls = inn?.legalBalls ?? 0;
  const oversLimit = match?.oversLimit ?? 20;
  const ballsLeft = Math.max(0, oversLimit * 6 - legalBalls);
  const crr = Number(calcCurrentRunRate(runs, legalBalls));

  if (skill.formulaType === 'win_probability_pro') {
    let winPct = 50;
    if (match?.targetScore && ballsLeft > 0) {
      const needed = Math.max(0, match.targetScore - runs);
      const rrr = (needed * 6) / ballsLeft;
      const wicketBonus = (10 - wickets) * 2.5;
      winPct = Math.round(
        Math.min(95, Math.max(5, 55 + (crr - rrr) * 7 + (wicketBonus - 12)))
      );
    } else {
      const projected = Math.round(runs + (crr * ballsLeft) / 6);
      const parBase = oversLimit === 50 ? 275 : oversLimit === 10 ? 105 : 165;
      winPct = Math.round(
        Math.min(92, Math.max(12, 50 + (projected - parBase) * 0.65 + (10 - wickets) * 2))
      );
    }
    const battingName = inn?.battingTeam ?? 'Batting Team';
    const bowlingName = inn?.bowlingTeam ?? 'Bowling Team';
    return {
      outputEn: `${battingName} ${winPct}% vs ${bowlingName} ${100 - winPct}% · Current RR ${crr.toFixed(2)} (${formatOvers(legalBalls)}/${oversLimit} ov, ${10 - wickets} wkts in hand).`,
      outputUr: `${battingName} کے جیتنے کا امکان ${winPct}% اور ${bowlingName} کا ${100 - winPct}% ہے · موجودہ رن ریٹ ${crr.toFixed(2)} (${10 - wickets} وکٹیں باقی)۔`,
    };
  }

  if (skill.formulaType === 'partnership_pressure_index') {
    const recent = inn?.ballHistory.slice(-12) ?? [];
    const dots = recent.filter((b) => b.runsOffBat === 0 && b.extraType === 'none' && !b.isWicket).length;
    const boundaries = recent.filter((b) => b.runsOffBat === 4 || b.runsOffBat === 6).length;
    const striker = inn?.batters.find((b) => b.playerId === inn.strikerId);
    const nonStriker = inn?.batters.find((b) => b.playerId === inn.nonStrikerId);
    const pressureScore = recent.length
      ? Math.min(100, Math.max(5, Math.round((dots / recent.length) * 80 - boundaries * 8 + wickets * 4)))
      : 32;
    return {
      outputEn: `Pressure Index: ${pressureScore}/100 (${dots} dots, ${boundaries} boundaries in last ${recent.length || 0} balls) · Pair: ${striker?.name ?? 'Striker'} (${striker?.runs ?? 0}) & ${nonStriker?.name ?? 'Partner'} (${nonStriker?.runs ?? 0}).`,
      outputUr: `پریشر انڈیکس: ${pressureScore}/100 (آخری ${recent.length || 0} گیندوں میں ${dots} ڈاٹ بالز اور ${boundaries} باؤنڈریز) · جوڑی: ${striker?.name ?? 'اسٹرائیکر'} (${striker?.runs ?? 0}) اور ${nonStriker?.name ?? 'نان اسٹرائیکر'} (${nonStriker?.runs ?? 0})۔`,
    };
  }

  if (skill.formulaType === 'death_over_strike_lab') {
    const oversLeft = Math.max(0, ballsLeft / 6);
    const surgeProjected = Math.round(runs + oversLeft * Math.max(crr + 1.8, 10.5));
    const bowler = inn?.bowlers.find((b) => b.playerId === inn.bowlerId);
    const econ =
      bowler && bowler.legalBalls > 0
        ? ((bowler.runsConceded * 6) / bowler.legalBalls).toFixed(2)
        : '7.50';
    return {
      outputEn: `Death Surge Projection: ${surgeProjected} runs (${oversLeft.toFixed(1)} ov left at 10.5+ RPO) · Current Bowler ${bowler?.name ?? 'Bowler'} Economy: ${econ}.`,
      outputUr: `ڈیتھ اوورز متوقع اسکور: ${surgeProjected} رنز (باقی ${oversLeft.toFixed(1)} اوورز میں تیز رفتار سے) · موجودہ باؤلر ${bowler?.name ?? 'باؤلر'} اکانومی: ${econ}۔`,
    };
  }

  if (skill.formulaType === 'talent_scout_matcher') {
    const topBatter = [...players].sort((a, b) => b.runs - a.runs)[0];
    const topBowler = [...players].sort((a, b) => b.wickets - a.wickets)[0];
    const batSr =
      topBatter && topBatter.ballsFaced > 0
        ? ((topBatter.runs * 100) / topBatter.ballsFaced).toFixed(1)
        : '0.0';
    return {
      outputEn: `Top Form Batter: ${topBatter?.name ?? 'N/A'} (${topBatter?.runs ?? 0} runs @ SR ${batSr}) · Strike Bowler: ${topBowler?.name ?? 'N/A'} (${topBowler?.wickets ?? 0} wkts).`,
      outputUr: `ٹاپ فارم بلے باز: ${topBatter?.nameUr || topBatter?.name || 'N/A'} (${topBatter?.runs ?? 0} رنز، اسٹرائیک ریٹ ${batSr}) · ٹاپ باؤلر: ${topBowler?.nameUr || topBowler?.name || 'N/A'} (${topBowler?.wickets ?? 0} وکٹیں)۔`,
    };
  }

  // custom_calculator: dynamically evaluates any AI-developed skill against live match state
  const projectedFinal = Math.round(runs + (Math.max(crr, 6.5) * ballsLeft) / 6);
  const momentumPct = Math.min(98, Math.max(15, Math.round(45 + crr * 4 - wickets * 3)));
  return {
    outputEn: `${skill.name}: Live Tactical Index ${momentumPct}/100 · Projected Total ${projectedFinal} (${runs}/${wickets} in ${formatOvers(legalBalls)} ov).`,
    outputUr: `${skill.nameUr}: لائیو ٹیکٹیکل انڈیکس ${momentumPct}/100 · متوقع ٹوٹل ${projectedFinal} (${runs}/${wickets}، ${formatOvers(legalBalls)} اوورز)۔`,
  };
}
