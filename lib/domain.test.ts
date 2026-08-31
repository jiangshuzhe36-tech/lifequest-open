import { describe, expect, it } from 'vitest';
import { createDefaultState } from './defaults';
import {
  balance,
  completeAdventure,
  createRun,
  dayXp,
  dueLearningCount,
  levelProgress,
  localDate,
  matchAdventure,
  rateLearningRun,
  sourceActive,
  streak,
  taskComplete,
  taskProgress,
  taskStructureLocked,
  toggleTask,
  undoTaskProgress,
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

  it('undoes weekly progress one step at a time before completion', () => {
    const now = new Date(2026, 7, 31, 10, 0);
    const taskId = 'task_weekly_seed';
    let state = createDefaultState(now);

    state = toggleTask(state, taskId, now).state;
    state = undoTaskProgress(state, taskId, new Date(2026, 7, 31, 10, 1)).state;
    expect(taskProgress(state.tasks.find((task) => task.id === taskId)!, '2026-08-31')).toBe(0);
    expect(state.ledger).toHaveLength(0);

    state = toggleTask(state, taskId, new Date(2026, 7, 31, 10, 2)).state;
    state = toggleTask(state, taskId, new Date(2026, 7, 31, 10, 3)).state;
    state = undoTaskProgress(state, taskId, new Date(2026, 7, 31, 10, 4)).state;
    expect(taskProgress(state.tasks.find((task) => task.id === taskId)!, '2026-08-31')).toBe(1);
    expect(state.ledger).toHaveLength(0);
  });

  it('reverses and restores a weekly reward without duplicating the active source', () => {
    const now = new Date(2026, 7, 31, 10, 0);
    const taskId = 'task_weekly_seed';
    let state = createDefaultState(now);
    for (let index = 0; index < 3; index += 1) {
      state = toggleTask(state, taskId, new Date(2026, 7, 31, 10 + index)).state;
    }
    expect(balance(state.ledger)).toEqual({ xp: 60, coins: 8 });

    state = undoTaskProgress(state, taskId, new Date(2026, 7, 31, 13, 0)).state;
    expect(taskProgress(state.tasks.find((task) => task.id === taskId)!, '2026-08-31')).toBe(2);
    expect(balance(state.ledger)).toEqual({ xp: 0, coins: 0 });

    state = toggleTask(state, taskId, new Date(2026, 7, 31, 14, 0)).state;
    expect(balance(state.ledger)).toEqual({ xp: 60, coins: 8 });
    expect(state.ledger.filter((entry) => entry.kind === 'task_reward')).toHaveLength(2);
    expect(sourceActive(state.ledger, 'task:task_weekly_seed:2026-08-31')).toBe(true);
  });

  it('keeps the reward when undoing excess weekly progress that remains complete', () => {
    const taskId = 'task_weekly_seed';
    let state = createDefaultState(new Date(2026, 7, 31, 9, 0));
    for (let index = 0; index < 3; index += 1) {
      state = toggleTask(state, taskId, new Date(2026, 7, 31, 9 + index)).state;
    }
    state = {
      ...state,
      tasks: state.tasks.map((task) => task.id === taskId
        ? { ...task, checkIns: [...task.checkIns, new Date(2026, 7, 31, 12, 0).toISOString()] }
        : task),
    };

    const stillComplete = undoTaskProgress(state, taskId, new Date(2026, 7, 31, 13, 0));
    expect(taskComplete(stillComplete.state.tasks.find((task) => task.id === taskId)!, '2026-08-31')).toBe(true);
    expect(balance(stillComplete.state.ledger)).toEqual({ xp: 60, coins: 8 });
    expect(stillComplete.state.ledger.filter((entry) => entry.kind === 'reversal')).toHaveLength(0);

    const belowTarget = undoTaskProgress(stillComplete.state, taskId, new Date(2026, 7, 31, 14, 0));
    expect(taskComplete(belowTarget.state.tasks.find((task) => task.id === taskId)!, '2026-08-31')).toBe(false);
    expect(balance(belowTarget.state.ledger)).toEqual({ xp: 0, coins: 0 });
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

  it('keeps reversal timestamps monotonic when the system clock moves backwards', () => {
    const earnedAt = new Date(2026, 7, 30, 10, 0);
    const earned = toggleTask(createDefaultState(earnedAt), 'task_main_seed', earnedAt).state;
    const reward = earned.ledger.find((entry) => entry.kind === 'task_reward')!;
    const undone = undoTaskProgress(earned, 'task_main_seed', new Date(2026, 7, 30, 9, 0));
    const reversal = undone.state.ledger.find((entry) => entry.kind === 'reversal')!;
    expect(Date.parse(reversal.createdAt)).toBeGreaterThanOrEqual(Date.parse(reward.createdAt));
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

  it('only treats a valid, unreversed reward as an active source', () => {
    const reward = { id: 'reward', sourceKey: 'task:test:once', kind: 'task_reward' as const, xpDelta: 20, coinDelta: 2, note: '完成', createdAt: '2026-08-30T08:00:00.000Z', localDate: '2026-08-30' };
    const unrelated = { id: 'legacy', sourceKey: reward.sourceKey, kind: 'legacy' as const, xpDelta: 20, coinDelta: 2, note: '期初', createdAt: '2026-08-30T07:00:00.000Z', localDate: '2026-08-30' };
    const malformed = { id: 'bad-reversal', sourceKey: 'task:other:once', kind: 'reversal' as const, xpDelta: -20, coinDelta: -2, note: '错误撤销', createdAt: '2026-08-30T09:00:00.000Z', localDate: '2026-08-30', reversesId: reward.id };
    const valid = { ...malformed, id: 'valid-reversal', sourceKey: reward.sourceKey };

    expect(sourceActive([unrelated], reward.sourceKey)).toBe(false);
    expect(sourceActive([malformed, reward], reward.sourceKey)).toBe(true);
    expect(sourceActive([valid, reward], reward.sourceKey)).toBe(false);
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

  it('keeps adventure settlement timestamps after the draw time', () => {
    const initial = createDefaultState(new Date(2026, 7, 30, 10, 0));
    const run = createRun(initial.cards[0], '测试匹配', 'escape', new Date(2026, 7, 30, 10, 0));
    const completed = completeAdventure(
      { ...initial, adventureRuns: [run] },
      run.id,
      new Date(2026, 7, 30, 9, 0),
    );
    expect(Date.parse(completed.state.adventureRuns[0].completedAt!)).toBeGreaterThanOrEqual(Date.parse(run.startedAt));
    expect(Date.parse(completed.state.ledger[0].createdAt)).toBeGreaterThanOrEqual(Date.parse(run.startedAt));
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

  it('records optional learning feedback without changing rewards', () => {
    const started = new Date(2026, 7, 30, 9, 0);
    const initial = createDefaultState(started);
    const card = initial.cards.find((item) => item.deckId === 'deck_code')!;
    const run = createRun(card, '新学习卡', 'learn', started);
    const completed = completeAdventure(
      { ...initial, adventureRuns: [run] },
      run.id,
      new Date(2026, 7, 30, 9, 5),
    );
    const wallet = balance(completed.state.ledger);

    const again = rateLearningRun(completed.state, run.id, 'again', new Date(2026, 7, 30, 9, 6));
    const growing = rateLearningRun(completed.state, run.id, 'growing', new Date(2026, 7, 30, 9, 6));
    const mastered = rateLearningRun(completed.state, run.id, 'mastered', new Date(2026, 7, 30, 9, 6));

    expect(again.state.adventureRuns[0]).toMatchObject({ reviewIntervalDays: 1, nextReviewDate: '2026-08-31' });
    expect(growing.state.adventureRuns[0]).toMatchObject({ reviewIntervalDays: 3, nextReviewDate: '2026-09-02' });
    expect(mastered.state.adventureRuns[0]).toMatchObject({ reviewIntervalDays: 7, nextReviewDate: '2026-09-06' });
    expect(balance(mastered.state.ledger)).toEqual(wallet);
    expect(rateLearningRun(mastered.state, run.id, 'again').error).toBe('settled');
  });

  it('grows review intervals and caps them at ninety days', () => {
    const started = new Date(2026, 7, 30, 9, 0);
    let state = createDefaultState(started);
    const card = state.cards.find((item) => item.deckId === 'deck_code')!;
    const previous = {
      ...createRun(card, '旧复习', 'learn', started),
      status: 'completed' as const,
      completedAt: new Date(2026, 7, 30, 9, 5).toISOString(),
      learningRating: 'mastered' as const,
      reviewIntervalDays: 90,
      nextReviewDate: '2026-11-28',
    };
    const nextRun = {
      ...createRun(card, '再次复习', 'learn', new Date(2026, 10, 28, 9, 0)),
      status: 'completed' as const,
      completedAt: new Date(2026, 10, 28, 9, 5).toISOString(),
    };
    state = { ...state, adventureRuns: [nextRun, previous] };

    const result = rateLearningRun(state, nextRun.id, 'mastered', new Date(2026, 10, 28, 9, 6));
    expect(result.state.adventureRuns[0].reviewIntervalDays).toBe(90);
  });

  it('guarantees a due learning card before unseen cards', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 9, 0));
    const card = state.cards.find((item) => item.deckId === 'deck_code' && item.minutes > 2)!;
    state.adventureRuns = [{
      ...createRun(card, '旧学习', 'learn', new Date(2026, 7, 20, 9, 0)),
      status: 'completed',
      completedAt: new Date(2026, 7, 20, 9, 5).toISOString(),
      learningRating: 'growing',
      reviewIntervalDays: 3,
      nextReviewDate: '2026-08-23',
    }];

    expect(dueLearningCount(state, '2026-08-30')).toBe(1);
    const result = matchAdventure(state, {
      minutes: 2,
      energy: 'any',
      context: 'any',
      deckId: 'deck_code',
      mode: 'learn',
      reference: '2026-08-30',
    }, () => 0.99);
    expect(result?.card.id).toBe(card.id);
    expect(result?.reason).toMatch(/逾期 7 天/);
    expect(dueLearningCount(state, '2026-08-30', 'deck_music')).toBe(0);

    state.decks = state.decks.map((deck) => deck.id === 'deck_code' ? { ...deck, enabled: false } : deck);
    expect(dueLearningCount(state, '2026-08-30')).toBe(0);
  });

  it('does not redraw a scheduled learning card before it is due', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 9, 0));
    const card = state.cards.find((item) => item.deckId === 'deck_code')!;
    state.cards = [card];
    state.adventureRuns = [{
      ...createRun(card, '刚学过', 'learn', new Date(2026, 7, 30, 9, 0)),
      status: 'completed',
      completedAt: new Date(2026, 7, 30, 9, 5).toISOString(),
      learningRating: 'mastered',
      reviewIntervalDays: 7,
      nextReviewDate: '2026-09-06',
    }];

    expect(matchAdventure(state, {
      minutes: 15,
      energy: 'any',
      context: 'any',
      deckId: 'deck_code',
      mode: 'learn',
      reference: '2026-08-30',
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
