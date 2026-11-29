import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcCurrentRunRate,
  calcEconomy,
  calcStrikeRate,
  computeDlsTarget,
  formatOvers,
  scoreBall,
  undoLastBall,
} from './cricketEngine';
import type { MatchState, PlayerProfile } from '../types/cricket';

function createFixture(): { match: MatchState; players: PlayerProfile[] } {
  const players: PlayerProfile[] = [
    {
      id: 'p1',
      name: 'Babar Azam',
      nameUr: 'بابر اعظم',
      team: 'Lahore',
      role: 'Batter',
      battingStyle: 'Right-hand bat',
      bowlingStyle: 'Right-arm offbreak',
      matches: 10,
      innings: 10,
      runs: 400,
      ballsFaced: 300,
      fours: 40,
      sixes: 10,
      highScore: 85,
      notOuts: 2,
      wickets: 0,
      ballsBowled: 0,
      runsConceded: 0,
      bestBowlingWickets: 0,
      bestBowlingRuns: 0,
    },
    {
      id: 'p2',
      name: 'Fakhar Zaman',
      nameUr: 'فخر زمان',
      team: 'Lahore',
      role: 'Batter',
      battingStyle: 'Left-hand bat',
      bowlingStyle: 'Slow left-arm',
      matches: 10,
      innings: 10,
      runs: 350,
      ballsFaced: 240,
      fours: 30,
      sixes: 18,
      highScore: 92,
      notOuts: 1,
      wickets: 0,
      ballsBowled: 0,
      runsConceded: 0,
      bestBowlingWickets: 0,
      bestBowlingRuns: 0,
    },
    {
      id: 'p3',
      name: 'Mohammad Rizwan',
      nameUr: 'محمد رضوان',
      team: 'Lahore',
      role: 'Wicket-Keeper',
      battingStyle: 'Right-hand bat',
      bowlingStyle: '-',
      matches: 10,
      innings: 10,
      runs: 380,
      ballsFaced: 280,
      fours: 32,
      sixes: 8,
      highScore: 78,
      notOuts: 3,
      wickets: 0,
      ballsBowled: 0,
      runsConceded: 0,
      bestBowlingWickets: 0,
      bestBowlingRuns: 0,
    },
    {
      id: 'b1',
      name: 'Shaheen Afridi',
      nameUr: 'شاہین آفریدی',
      team: 'Karachi',
      role: 'Bowler',
      battingStyle: 'Left-hand bat',
      bowlingStyle: 'Left-arm fast',
      matches: 10,
      innings: 4,
      runs: 40,
      ballsFaced: 30,
      fours: 3,
      sixes: 2,
      highScore: 18,
      notOuts: 2,
      wickets: 15,
      ballsBowled: 240,
      runsConceded: 290,
      bestBowlingWickets: 3,
      bestBowlingRuns: 22,
    },
  ];

  const match: MatchState = {
    id: 'm1',
    title: 'Lahore vs Karachi',
    venue: 'Gaddafi Stadium',
    format: 'T20',
    oversLimit: 20,
    status: 'live',
    teamA: 'Lahore',
    teamAShort: 'LHR',
    teamB: 'Karachi',
    teamBShort: 'KHI',
    teamAPlayers: ['p1', 'p2', 'p3'],
    teamBPlayers: ['b1'],
    currentInningsIndex: 0,
    innings: [
      {
        inningsNumber: 1,
        battingTeam: 'Lahore',
        bowlingTeam: 'Karachi',
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
        strikerId: 'p1',
        nonStrikerId: 'p2',
        bowlerId: 'b1',
        batters: [
          {
            playerId: 'p1',
            name: 'Babar Azam',
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            isOut: false,
            dismissalText: 'not out',
          },
          {
            playerId: 'p2',
            name: 'Fakhar Zaman',
            runs: 0,
            balls: 0,
            fours: 0,
            sixes: 0,
            isOut: false,
            dismissalText: 'not out',
          },
        ],
        bowlers: [
          {
            playerId: 'b1',
            name: 'Shaheen Afridi',
            legalBalls: 0,
            maidens: 0,
            runsConceded: 0,
            wickets: 0,
            wides: 0,
            noBalls: 0,
          },
        ],
        fallOfWickets: [],
        ballHistory: [],
      },
    ],
  };

  return { match, players };
}

test('formatOvers and rate helpers compute accurately', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(11), '1.5');
  assert.equal(calcStrikeRate(50, 25), '200.00');
  assert.equal(calcEconomy(24, 24), '6.00');
  assert.equal(calcCurrentRunRate(45, 30), '9.00');
});

test('scoreBall updates match score, rotates strike, and syncs career player stats', () => {
  const { match, players } = createFixture();

  // Ball 1: 4 runs by Babar
  const r1 = scoreBall(match, { runs: 4 }, players);
  assert.equal(r1.nextMatch.innings[0].runs, 4);
  assert.equal(r1.nextMatch.innings[0].legalBalls, 1);
  assert.equal(r1.nextMatch.innings[0].strikerId, 'p1');
  const babar1 = r1.nextPlayers.find((p) => p.id === 'p1')!;
  assert.equal(babar1.runs, 404);
  assert.equal(babar1.fours, 41);
  assert.equal(babar1.ballsFaced, 301);

  // Ball 2: 1 run -> rotates strike to Fakhar (p2)
  const r2 = scoreBall(r1.nextMatch, { runs: 1 }, r1.nextPlayers);
  assert.equal(r2.nextMatch.innings[0].runs, 5);
  assert.equal(r2.nextMatch.innings[0].strikerId, 'p2');

  // Ball 3: Wide -> 1 extra, legalBalls stays 2, strike stays p2
  const r3 = scoreBall(
    r2.nextMatch,
    { runs: 0, extraType: 'wide' },
    r2.nextPlayers
  );
  assert.equal(r3.nextMatch.innings[0].runs, 6);
  assert.equal(r3.nextMatch.innings[0].legalBalls, 2);
  assert.equal(r3.nextMatch.innings[0].extras.wides, 1);
  assert.equal(r3.nextMatch.innings[0].strikerId, 'p2');
});

test('scoreBall handles wicket promotion and undoLastBall restores exact state', () => {
  const { match, players } = createFixture();

  const r1 = scoreBall(match, { runs: 6 }, players);
  const r2 = scoreBall(
    r1.nextMatch,
    { runs: 0, isWicket: true, dismissalType: 'bowled' },
    r1.nextPlayers
  );

  assert.equal(r2.nextMatch.innings[0].wickets, 1);
  assert.equal(r2.nextMatch.innings[0].fallOfWickets.length, 1);
  assert.equal(r2.nextMatch.innings[0].strikerId, 'p3');
  const shaheenAfterWicket = r2.nextPlayers.find((p) => p.id === 'b1')!;
  assert.equal(shaheenAfterWicket.wickets, 16);

  // Undo wicket
  const undone = undoLastBall(r2.nextMatch, r2.nextPlayers);
  assert.equal(undone.nextMatch.innings[0].wickets, 0);
  assert.equal(undone.nextMatch.innings[0].fallOfWickets.length, 0);
  assert.equal(undone.nextMatch.innings[0].strikerId, 'p1');
  const shaheenAfterUndo = undone.nextPlayers.find((p) => p.id === 'b1')!;
  assert.equal(shaheenAfterUndo.wickets, 15);
  assert.equal(shaheenAfterUndo.ballsBowled, 241);
});

test('computeDlsTarget calculates reduced over target cleanly', () => {
  const res = computeDlsTarget(180, 20, 10, 2);
  assert.ok(res.parScore > 70 && res.parScore < 120);
  assert.equal(res.revisedTarget, res.parScore + 1);
});
