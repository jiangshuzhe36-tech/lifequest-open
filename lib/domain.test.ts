import { describe, expect, it } from 'vitest';
import { createDefaultState } from './defaults';
import {
  balance,
  completeAdventure,
  createRun,
  dayXp,
  levelProgress,
  localDate,
  matchAdventure,
  streak,
  taskComplete,
  taskProgress,
  taskStructureLocked,
  toggleTask,
} from './domain';

describe('local date and progression', () => {
  it('uses the browser local calendar date instead of UTC slicing', () => {
    const localMidnight = new Date(2026, 7, 30, 0, 30, 0);
    expect(localDate(localMidnight)).toBe('2026-08-30');
  });

  it('calculates progressive levels', () => {
    expect(levelProgress(0)).toMatchObject({ level: 1, current: 0, needed: 100 });
    expect(levelProgress(100)).toMatchObject({ level: 2, current: 0, needed: 125 });
    expect(levelProgress(240)).toMatchObject({ level: 3, current: 15, needed: 150 });
  });
});

describe('task ledger', () => {
  it('rewards a daily task once and reverses with a matching ledger entry', () => {
    const now = new Date(2026, 7, 30, 9, 0);
    const initial = createDefaultState(now);
    const first = toggleTask(initial, 'task_main_seed', now);
    expect(taskComplete(first.state.tasks.find((task) => task.id === 'task_main_seed')!, '2026-08-30')).toBe(true);
    expect(balance(first.state.ledger)).toEqual({ xp: 50, coins: 5 });

    const undone = toggleTask(first.state, 'task_main_seed', new Date(2026, 7, 30, 9, 1));
    expect(balance(undone.state.ledger)).toEqual({ xp: 0, coins: 0 });
    expect(undone.state.ledger).toHaveLength(2);

    const redone = toggleTask(undone.state, 'task_main_seed', new Date(2026, 7, 30, 9, 2));
    expect(balance(redone.state.ledger)).toEqual({ xp: 50, coins: 5 });
    expect(redone.state.ledger.filter((entry) => entry.kind === 'task_reward')).toHaveLength(2);
  });

  it('only pays a weekly reward after reaching the target', () => {
    const now = new Date(2026, 7, 31, 10, 0);
    let state = createDefaultState(now);
    const taskId = 'task_weekly_seed';

    state = toggleTask(state, taskId, now).state;
    expect(taskProgress(state.tasks.find((task) => task.id === taskId)!, '2026-08-31')).toBe(1);
    expect(balance(state.ledger)).toEqual({ xp: 0, coins: 0 });

    state = toggleTask(state, taskId, new Date(2026, 7, 31, 11, 0)).state;
    state = toggleTask(state, taskId, new Date(2026, 7, 31, 12, 0)).state;
    expect(balance(state.ledger)).toEqual({ xp: 60, coins: 8 });
  });

  it('blocks a reversal when its coins have already been spent', () => {
    const now = new Date(2026, 7, 30, 9, 0);
    const earned = toggleTask(createDefaultState(now), 'task_main_seed', now).state;
    const spent = {
      ...earned,
      ledger: [
        {
          id: 'spend',
          sourceKey: 'redemption:test',
          kind: 'redemption' as const,
          xpDelta: 0,
          coinDelta: -5,
          note: '兑换',
          createdAt: now.toISOString(),
          localDate: '2026-08-30',
        },
        ...earned.ledger,
      ],
    };
    const result = toggleTask(spent, 'task_main_seed', new Date(2026, 7, 30, 10, 0));
    expect(result.error).toBe('insufficient_coins');
    expect(balance(result.state.ledger).coins).toBe(0);
    expect(taskComplete(result.state.tasks.find((task) => task.id === 'task_main_seed')!, '2026-08-30')).toBe(true);
  });

  it('locks cadence and target after a task has action or ledger history', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 9, 0));
    const task = state.tasks.find((item) => item.id === 'task_main_seed')!;
    expect(taskStructureLocked(task, state.ledger)).toBe(false);

    const completed = toggleTask(state, task.id, new Date(2026, 7, 30, 9, 1)).state;
    expect(taskStructureLocked(completed.tasks.find((item) => item.id === task.id)!, completed.ledger)).toBe(true);

    const undone = toggleTask(completed, task.id, new Date(2026, 7, 30, 9, 2)).state;
    expect(undone.tasks.find((item) => item.id === task.id)!.checkIns).toHaveLength(0);
    expect(taskStructureLocked(undone.tasks.find((item) => item.id === task.id)!, undone.ledger)).toBe(true);
  });
});

describe('micro adventures', () => {
  it('matches a short no-phone card in escape mode', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 8, 0));
    const result = matchAdventure(state, {
      minutes: 2,
      energy: 'low',
      context: 'any',
      deckId: 'all',
      mode: 'escape',
    });
    expect(result).not.toBeNull();
    expect(result!.card.minutes).toBeLessThanOrEqual(2);
    expect(result!.card.noPhone).toBe(true);
  });

  it('settles a drawn card only once', () => {
    const initial = createDefaultState(new Date(2026, 7, 30, 8, 0));
    const card = initial.cards[0];
    const run = createRun(card, '测试匹配', 'escape', new Date(2026, 7, 30, 8, 1));
    const withRun = { ...initial, adventureRuns: [run] };
    const first = completeAdventure(withRun, run.id, new Date(2026, 7, 30, 8, 3));
    const second = completeAdventure(first.state, run.id, new Date(2026, 7, 30, 8, 4));
    expect(second.error).toBe('settled');
    expect(balance(second.state.ledger)).toEqual({ xp: card.xp, coins: card.coins });
  });

  it('keeps the escape deck out of learning mode', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 8, 0));
    const result = matchAdventure(state, {
      minutes: 15,
      energy: 'any',
      context: 'any',
      deckId: 'all',
      mode: 'learn',
    });
    expect(result).not.toBeNull();
    expect(result!.card.deckId).not.toBe('deck_escape');

    state.decks = state.decks.map((deck) => ({ ...deck, enabled: deck.id === 'deck_escape' }));
    expect(matchAdventure(state, {
      minutes: 15,
      energy: 'any',
      context: 'any',
      deckId: 'all',
      mode: 'learn',
    })).toBeNull();
  });
});

describe('streaks', () => {
  it('continues from yesterday before the first action today', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 8, 0));
    state.ledger = [
      { id: 'a', sourceKey: 'a', kind: 'task_reward', xpDelta: 10, coinDelta: 1, note: 'a', createdAt: '2026-08-29T08:00:00.000Z', localDate: '2026-08-29' },
      { id: 'b', sourceKey: 'b', kind: 'task_reward', xpDelta: 10, coinDelta: 1, note: 'b', createdAt: '2026-08-28T08:00:00.000Z', localDate: '2026-08-28' },
    ];
    expect(streak(state.ledger, '2026-08-30')).toBe(2);
  });

  it('does not count a reward that has been reversed', () => {
    const ledger = [
      { id: 'reverse-a', sourceKey: 'task:a', kind: 'reversal' as const, xpDelta: -10, coinDelta: -1, note: '撤销', createdAt: '2026-08-29T09:00:00.000Z', localDate: '2026-08-29', reversesId: 'reward-a' },
      { id: 'reward-a', sourceKey: 'task:a', kind: 'task_reward' as const, xpDelta: 10, coinDelta: 1, note: '完成', createdAt: '2026-08-29T08:00:00.000Z', localDate: '2026-08-29' },
      { id: 'reward-b', sourceKey: 'task:b', kind: 'task_reward' as const, xpDelta: 10, coinDelta: 1, note: '完成', createdAt: '2026-08-28T08:00:00.000Z', localDate: '2026-08-28' },
      { id: 'reward-c', sourceKey: 'task:c', kind: 'task_reward' as const, xpDelta: 10, coinDelta: 1, note: '完成', createdAt: '2026-08-30T08:00:00.000Z', localDate: '2026-08-30' },
    ];
    expect(streak(ledger, '2026-08-30')).toBe(1);
  });

  it('calculates daily XP independently of newest-first ledger ordering', () => {
    const ledger = [
      { id: 'reverse-a', sourceKey: 'task:a', kind: 'reversal' as const, xpDelta: -50, coinDelta: -5, note: '撤销', createdAt: '2026-08-30T09:01:00.000Z', localDate: '2026-08-30', reversesId: 'reward-a' },
      { id: 'reward-a', sourceKey: 'task:a', kind: 'task_reward' as const, xpDelta: 50, coinDelta: 5, note: '完成', createdAt: '2026-08-30T09:00:00.000Z', localDate: '2026-08-30' },
    ];
    expect(dayXp(ledger, '2026-08-30')).toBe(0);
    expect(dayXp([...ledger].reverse(), '2026-08-30')).toBe(0);
  });
});
