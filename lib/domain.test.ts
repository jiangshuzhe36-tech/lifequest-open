import { describe, expect, it } from 'vitest';
import { createDefaultState } from './defaults';
import {
  achievementViews,
  balance,
  claimAchievement,
  completeAdventure,
  createRun,
  dayXp,
  dueLearningCount,
  growthSnapshot,
  levelProgress,
  localDate,
  matchAdventure,
  rateLearningRun,
  redeemShopItem,
  skipAdventure,
  settleRedemption,
  sourceActive,
  streak,
  taskComplete,
  taskProgress,
  taskStructureLocked,
  syncAchievements,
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

  it('does not silently skip a missing adventure', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 10, 0));
    expect(skipAdventure(state, 'missing-run').error).toBeTruthy();
    expect(state.adventureRuns).toHaveLength(0);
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

describe('achievements and reward settlement', () => {
  it('unlocks once, stays unlocked after reversal, and claims exactly once', () => {
    const started = new Date(2026, 7, 30, 9, 0);
    const acted = toggleTask(createDefaultState(started), 'task_main_seed', started).state;
    const synced = syncAchievements(acted, new Date(2026, 7, 30, 9, 1));
    expect(synced.unlocked.map((entry) => entry.id)).toContain('first_action');
    expect(syncAchievements(synced.state, new Date(2026, 7, 30, 9, 2)).unlocked).toHaveLength(0);

    const undone = undoTaskProgress(synced.state, 'task_main_seed', new Date(2026, 7, 30, 9, 3)).state;
    const permanent = achievementViews(undone, '2026-08-30').find((entry) => entry.id === 'first_action')!;
    expect(permanent).toMatchObject({ status: 'ready', percent: 100, value: 1 });

    const claimed = claimAchievement(undone, 'first_action', new Date(2026, 7, 30, 9, 4));
    expect(balance(claimed.state.ledger)).toEqual({ xp: 15, coins: 3 });
    expect(claimed.state.ledger.filter((entry) => entry.kind === 'achievement_reward')).toHaveLength(1);
    expect(claimAchievement(claimed.state, 'first_action').error).toBe('settled');
    expect(streak(claimed.state.ledger, '2026-08-30')).toBe(0);
  });

  it('keeps achievement claim timestamps monotonic when the clock moves backwards', () => {
    const started = new Date(2026, 7, 30, 10, 0);
    const acted = toggleTask(createDefaultState(started), 'task_main_seed', started).state;
    const synced = syncAchievements(acted, new Date(2026, 7, 30, 10, 1)).state;
    const claimed = claimAchievement(synced, 'first_action', new Date(2026, 7, 30, 9, 0)).state;
    const unlock = claimed.achievementUnlocks.find((entry) => entry.achievementId === 'first_action')!;
    expect(Date.parse(unlock.claimedAt!)).toBeGreaterThanOrEqual(Date.parse(unlock.unlockedAt));
    expect(claimed.ledger[0].createdAt).toBe(unlock.claimedAt);
  });

  it('keeps business events on real time when only the revision clock is in the future', () => {
    const now = new Date(2026, 7, 30, 10, 0);
    const state = createDefaultState(now);
    state.updatedAt = new Date(2026, 8, 30, 10, 0).toISOString();
    const acted = toggleTask(state, 'task_main_seed', now).state;
    expect(acted.tasks.find((task) => task.id === 'task_main_seed')!.checkIns.at(-1)).toBe(now.toISOString());
    expect(acted.ledger[0].createdAt).toBe(now.toISOString());
    expect(acted.updatedAt).toBe(state.updatedAt);

    const synced = syncAchievements(acted, new Date(2026, 7, 30, 10, 1)).state;
    expect(synced.achievementUnlocks[0].unlockedAt).toBe(new Date(2026, 7, 30, 10, 1).toISOString());
    expect(synced.updatedAt).toBe(state.updatedAt);
  });

  it('does not count future ledger events toward present achievements', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 10, 0));
    state.ledger = [{
      id: 'future-action', sourceKey: 'task:task_main_seed:2026-08-31', kind: 'task_reward', xpDelta: 50, coinDelta: 5,
      note: '未来行动', createdAt: '2026-08-31T10:00:00.000Z', localDate: '2026-08-31',
    }];
    expect(achievementViews(state, '2026-08-30').find((entry) => entry.id === 'first_action')).toMatchObject({ value: 0, status: 'locked' });
  });

  it('redeems active items from their current definition but refunds the immutable snapshot', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const state = createDefaultState(now);
    state.ledger = [{
      id: 'opening', sourceKey: 'legacy:opening-balance', kind: 'legacy', xpDelta: 0, coinDelta: 100,
      note: '余额', createdAt: now.toISOString(), localDate: '2026-08-30',
    }];
    const redeemed = redeemShopItem(state, 'reward_drink', new Date(2026, 7, 30, 12, 1));
    expect(balance(redeemed.state.ledger).coins).toBe(70);
    expect(redeemed.state.redemptions[0]).toMatchObject({ itemTitle: '喜欢的饮品', cost: 30, status: 'pending' });

    const repriced = {
      ...redeemed.state,
      shop: redeemed.state.shop.map((item) => item.id === 'reward_drink' ? { ...item, title: '改名', cost: 99 } : item),
    };
    const cancelled = settleRedemption(repriced, redeemed.state.redemptions[0].id, 'cancel', new Date(2026, 7, 30, 12, 2));
    expect(balance(cancelled.state.ledger).coins).toBe(100);
    expect(cancelled.state.redemptions[0]).toMatchObject({ itemTitle: '喜欢的饮品', cost: 30, status: 'cancelled' });
    expect(settleRedemption(cancelled.state, redeemed.state.redemptions[0].id, 'cancel').error).toBe('settled');
  });

  it('rejects insufficient funds and archived rewards', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 12, 0));
    expect(redeemShopItem(state, 'reward_drink').error).toBe('insufficient_coins');
    state.shop = state.shop.map((item) => item.id === 'reward_drink' ? { ...item, active: false } : item);
    expect(redeemShopItem(state, 'reward_drink').error).toBe('unavailable');
  });

  it('marks a coupon used once without changing its balance and keeps time monotonic', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const state = createDefaultState(now);
    state.ledger = [{
      id: 'opening', sourceKey: 'legacy:opening-balance', kind: 'legacy', xpDelta: 0, coinDelta: 100,
      note: '余额', createdAt: now.toISOString(), localDate: '2026-08-30',
    }];
    const redeemed = redeemShopItem(state, 'reward_drink', new Date(2026, 7, 30, 12, 1)).state;
    const couponId = redeemed.redemptions[0].id;
    const used = settleRedemption(redeemed, couponId, 'use', new Date(2026, 7, 30, 11, 0));
    expect(balance(used.state.ledger).coins).toBe(70);
    expect(used.state.redemptions[0].status).toBe('used');
    expect(Date.parse(used.state.redemptions[0].usedAt!)).toBeGreaterThanOrEqual(Date.parse(redeemed.redemptions[0].createdAt));
    expect(settleRedemption(used.state, couponId, 'use').error).toBe('settled');
  });
});

describe('growth analytics', () => {
  it('removes a cross-day reversed reward from the day it was earned', () => {
    const state = createDefaultState(new Date(2026, 7, 26, 12, 0));
    state.ledger = [
      { id: 'reverse', sourceKey: 'task:task_main_seed:2026-08-25', kind: 'reversal', xpDelta: -50, coinDelta: -5, note: '撤销', createdAt: '2026-08-26T09:00:00.000Z', localDate: '2026-08-26', reversesId: 'reward' },
      { id: 'reward', sourceKey: 'task:task_main_seed:2026-08-25', kind: 'task_reward', xpDelta: 50, coinDelta: 5, note: '完成', createdAt: '2026-08-25T09:00:00.000Z', localDate: '2026-08-25' },
    ];
    const snapshot = growthSnapshot(state, 7, '2026-08-26');
    expect(snapshot.earnedXp).toBe(0);
    expect(snapshot.actionCount).toBe(0);
    expect(dayXp(state.ledger, '2026-08-25')).toBe(0);
    expect(snapshot.days.at(-1)?.cumulativeXp).toBe(0);
  });

  it('separates tasks, adventures, and achievement bonuses without inflating active days', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 12, 0));
    state.ledger = [
      { id: 'bonus', sourceKey: 'achievement:first_action', kind: 'achievement_reward', xpDelta: 15, coinDelta: 3, note: '成就', createdAt: '2026-08-30T12:00:00.000Z', localDate: '2026-08-30' },
      { id: 'adventure', sourceKey: 'adventure:run-a', kind: 'adventure_reward', xpDelta: 20, coinDelta: 2, note: '冒险', createdAt: '2026-08-30T11:00:00.000Z', localDate: '2026-08-30' },
      { id: 'task', sourceKey: 'task:task_main_seed:2026-08-30', kind: 'task_reward', xpDelta: 30, coinDelta: 3, note: '任务', createdAt: '2026-08-30T10:00:00.000Z', localDate: '2026-08-30' },
      { id: 'opening', sourceKey: 'legacy:opening-balance', kind: 'legacy', xpDelta: 500, coinDelta: 0, note: '期初', createdAt: '2026-08-30T08:00:00.000Z', localDate: '2026-08-30' },
    ];
    const snapshot = growthSnapshot(state, 7, '2026-08-30');
    expect(snapshot).toMatchObject({ taskXp: 30, adventureXp: 20, bonusXp: 15, earnedXp: 65, actionCount: 2, activeDays: 1 });
    expect(snapshot.days.at(-1)).toMatchObject({ totalXp: 65, cumulativeXp: 565 });
  });

  it('compares equal rolling windows and fills every date in order', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 12, 0));
    state.ledger = [
      { id: 'current', sourceKey: 'task:task_main_seed:2026-08-30', kind: 'task_reward', xpDelta: 50, coinDelta: 5, note: '本期', createdAt: '2026-08-30T09:00:00.000Z', localDate: '2026-08-30' },
      { id: 'previous', sourceKey: 'task:task_main_seed:2026-08-23', kind: 'task_reward', xpDelta: 20, coinDelta: 2, note: '前期', createdAt: '2026-08-23T09:00:00.000Z', localDate: '2026-08-23' },
    ];
    const snapshot = growthSnapshot(state, 7, '2026-08-30');
    expect(snapshot.days).toHaveLength(7);
    expect(snapshot.days[0].date).toBe('2026-08-24');
    expect(snapshot.days.at(-1)?.date).toBe('2026-08-30');
    expect(snapshot).toMatchObject({ earnedXp: 50, previousXp: 20, xpDelta: 30 });
  });

  it('keeps a negative legacy calibration raw until later XP offsets it', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 12, 0));
    state.ledger = [
      { id: 'earned', sourceKey: 'task:task_main_seed:2026-08-30', kind: 'task_reward', xpDelta: 50, coinDelta: 5, note: '完成', createdAt: '2026-08-30T12:00:00.000Z', localDate: '2026-08-30' },
      { id: 'calibration', sourceKey: 'legacy:opening-balance', kind: 'legacy', xpDelta: -50, coinDelta: -5, note: '校准', createdAt: '2026-08-30T11:00:00.000Z', localDate: '2026-08-24' },
    ];
    const snapshot = growthSnapshot(state, 7, '2026-08-30');
    expect(snapshot.days.slice(0, -1).every((day) => day.cumulativeXp === 0)).toBe(true);
    expect(snapshot.days.at(-1)?.cumulativeXp).toBe(balance(state.ledger).xp);
  });
});
