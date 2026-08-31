import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDefaultState } from './defaults';
import { balance, completeAdventure, createRun, localDate, rateLearningRun, toggleTask } from './domain';
import {
  loadStateResult,
  migrateLegacyState,
  normalizeState,
  parseImportText,
  serializeBackup,
} from './persistence';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('backup normalization', () => {
  it('round-trips a complete backup', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 12, 0));
    state.profile.name = '测试旅人';
    state.journals.push({
      localDate: '2026-08-30',
      title: '第一步',
      note: '<img src=x onerror=alert(1)>',
      tomorrowSeed: '继续',
      mood: 4,
    });
    const result = parseImportText(serializeBackup(state), 'backup.json');
    expect(result.kind).toBe('backup');
    if (result.kind === 'backup') {
      expect(result.state.profile.name).toBe('测试旅人');
      expect(result.state.journals[0].note).toBe('<img src=x onerror=alert(1)>');
      expect(result.state.tasks).toHaveLength(state.tasks.length);
    }
  });

  it('rejects an unknown future schema', () => {
    expect(() =>
      normalizeState({
        ...createDefaultState(),
        schemaVersion: 999,
      }),
    ).toThrow(/更高版本/);
  });

  it('migrates a version-one backup to schema two without inventing review data', () => {
    const raw = createDefaultState(new Date(2026, 7, 30, 12, 0));
    raw.schemaVersion = 1;
    raw.appVersion = '1.1.0';
    const result = normalizeState(raw);
    expect(result.schemaVersion).toBe(2);
    expect(result.appVersion).toBe('1.2.0');
    expect(result.adventureRuns).toHaveLength(0);
  });

  it('preserves non-empty version-one adventure states without inventing ratings', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const raw = createDefaultState(now);
    const card = raw.cards.find((item) => item.deckId === 'deck_code')!;
    const drawn = createRun(card, '待完成', 'learn', now);
    const completed = {
      ...createRun(card, '已完成', 'learn', new Date(2026, 7, 29, 12, 0)),
      status: 'completed' as const,
      completedAt: new Date(2026, 7, 29, 12, 5).toISOString(),
    };
    const skipped = {
      ...createRun(card, '已跳过', 'learn', new Date(2026, 7, 28, 12, 0)),
      status: 'skipped' as const,
      skippedAt: new Date(2026, 7, 28, 12, 1).toISOString(),
    };
    raw.schemaVersion = 1;
    raw.appVersion = '1.1.0';
    raw.adventureRuns = [drawn, completed, skipped];

    const result = normalizeState(raw);
    expect(result.adventureRuns.map((run) => run.status)).toEqual(['drawn', 'completed', 'skipped']);
    expect(result.adventureRuns.every((run) => run.learningRating === undefined)).toBe(true);
  });

  it('round-trips learning review metadata in a schema-two backup', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const initial = createDefaultState(now);
    const card = initial.cards.find((item) => item.deckId === 'deck_code')!;
    const run = createRun(card, '新学习卡', 'learn', now);
    const completed = completeAdventure(
      { ...initial, adventureRuns: [run] },
      run.id,
      new Date(2026, 7, 30, 12, 5),
    );
    const rated = rateLearningRun(completed.state, run.id, 'mastered', new Date(2026, 7, 30, 12, 6));
    const normalized = normalizeState(JSON.parse(serializeBackup(rated.state)));
    expect(normalized.adventureRuns[0]).toMatchObject({
      learningRating: 'mastered',
      reviewIntervalDays: 7,
      nextReviewDate: '2026-09-06',
    });
  });

  it('rejects duplicate identifiers and journal dates', () => {
    const duplicateTask = createDefaultState(new Date(2026, 7, 30, 12, 0));
    duplicateTask.tasks[1].id = duplicateTask.tasks[0].id;
    expect(() => normalizeState(duplicateTask)).toThrow(/任务 ID.*重复/);

    const duplicateJournal = createDefaultState(new Date(2026, 7, 30, 12, 0));
    duplicateJournal.journals = [
      { localDate: '2026-08-30', title: '', note: '', tomorrowSeed: '', mood: 3 },
      { localDate: '2026-08-30', title: '', note: '', tomorrowSeed: '', mood: 4 },
    ];
    expect(() => normalizeState(duplicateJournal)).toThrow(/复盘日期.*重复/);
  });

  it('rejects missing, non-array, and over-limit backup collections', () => {
    const missingTasks = { ...createDefaultState(new Date(2026, 7, 30, 12, 0)) } as Record<string, unknown>;
    delete missingTasks.tasks;
    expect(() => normalizeState(missingTasks)).toThrow(/任务列表必须是数组/);

    const invalidLedger = { ...createDefaultState(new Date(2026, 7, 30, 12, 0)), ledger: {} };
    expect(() => normalizeState(invalidLedger)).toThrow(/账本必须是数组/);

    const oversized = { ...createDefaultState(new Date(2026, 7, 30, 12, 0)), ledger: Array(10_001).fill(null) };
    expect(() => normalizeState(oversized)).toThrow(/账本超过 10000 条上限/);
  });

  it('rejects impossible calendar dates and accepts leap day', () => {
    const invalid = createDefaultState(new Date(2026, 7, 30, 12, 0));
    invalid.tasks[0].checkIns = ['2026-02-30T08:00:00.000Z'];
    expect(() => normalizeState(invalid)).toThrow(/不是有效时间/);

    const leap = createDefaultState(new Date(2028, 1, 29, 12, 0));
    leap.tasks[0].checkIns = ['2028-02-29T08:00:00.000Z'];
    expect(normalizeState(leap).tasks[0].checkIns).toEqual(['2028-02-29T08:00:00.000Z']);
  });

  it('rejects malformed reversals and duplicate active reward sources', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const reward = {
      id: 'reward-a', sourceKey: 'task:task_main_seed:2026-08-30', kind: 'task_reward' as const, xpDelta: 20, coinDelta: 2,
      note: '完成', createdAt: now.toISOString(), localDate: '2026-08-30',
    };
    const malformed = createDefaultState(now);
    malformed.ledger = [
      { id: 'reverse-a', sourceKey: reward.sourceKey, kind: 'reversal', xpDelta: -19, coinDelta: -2, note: '撤销', createdAt: now.toISOString(), localDate: '2026-08-30', reversesId: reward.id },
      reward,
    ];
    expect(() => normalizeState(malformed)).toThrow(/与原奖励不匹配/);

    const duplicate = createDefaultState(now);
    duplicate.ledger = [{ ...reward, id: 'reward-b' }, reward];
    expect(() => normalizeState(duplicate)).toThrow(/多条未撤销记录/);
  });

  it('accepts reward, reversal, and a later reward for the same source', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const reward = {
      id: 'reward-a', sourceKey: 'task:task_main_seed:2026-08-30', kind: 'task_reward' as const, xpDelta: 20, coinDelta: 2,
      note: '完成', createdAt: now.toISOString(), localDate: '2026-08-30',
    };
    const raw = createDefaultState(now);
    raw.ledger = [
      { ...reward, id: 'reward-b', createdAt: new Date(2026, 7, 30, 12, 2).toISOString() },
      { id: 'reverse-a', sourceKey: reward.sourceKey, kind: 'reversal', xpDelta: -20, coinDelta: -2, note: '撤销', createdAt: new Date(2026, 7, 30, 12, 1).toISOString(), localDate: '2026-08-30', reversesId: reward.id },
      reward,
    ];
    expect(normalizeState(raw).ledger).toHaveLength(3);
  });

  it('requires ledger transactions to reference matching business records', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const orphanAdventure = createDefaultState(now);
    orphanAdventure.ledger = [{
      id: 'reward-a', sourceKey: 'adventure:no-such-run', kind: 'adventure_reward', xpDelta: 20, coinDelta: 2,
      note: '凭空奖励', createdAt: now.toISOString(), localDate: '2026-08-30',
    }];
    expect(() => normalizeState(orphanAdventure)).toThrow(/没有匹配的已完成冒险/);

    const orphanSpend = createDefaultState(now);
    orphanSpend.ledger = [{
      id: 'spend-a', sourceKey: 'redemption:no-such-record', kind: 'redemption', xpDelta: 0, coinDelta: -10,
      note: '凭空扣款', createdAt: now.toISOString(), localDate: '2026-08-30',
    }];
    expect(() => normalizeState(orphanSpend)).toThrow(/没有匹配的兑换记录/);

    const invalidPeriod = createDefaultState(now);
    invalidPeriod.ledger = [{
      id: 'task-reward-a', sourceKey: 'task:task_main_seed:anything', kind: 'task_reward', xpDelta: 50, coinDelta: 5,
      note: '错误周期', createdAt: now.toISOString(), localDate: '2026-08-30',
    }];
    expect(() => normalizeState(invalidPeriod)).toThrow(/没有对应的任务/);
  });

  it('requires modern redemptions to have matching deductions and refund state', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const pending = createDefaultState(now);
    pending.redemptions = [{
      id: 'coupon-a', itemId: 'reward_drink', itemTitle: '喜欢的饮品', itemDescription: '', cost: 30,
      status: 'pending', createdAt: now.toISOString(),
    }];
    expect(() => normalizeState(pending)).toThrow(/缺少唯一扣款记录/);

    const cancelled = createDefaultState(now);
    cancelled.redemptions = [{
      id: 'coupon-a', itemId: 'reward_drink', itemTitle: '喜欢的饮品', itemDescription: '', cost: 30,
      status: 'cancelled', createdAt: now.toISOString(), cancelledAt: new Date(2026, 7, 30, 12, 5).toISOString(),
    }];
    cancelled.ledger = [{
      id: 'spend-a', sourceKey: 'redemption:coupon-a', kind: 'redemption', xpDelta: 0, coinDelta: -30,
      note: '兑换', createdAt: now.toISOString(), localDate: '2026-08-30',
    }];
    expect(() => normalizeState(cancelled)).toThrow(/退款状态不一致/);
  });

  it('accepts a matched cancelled redemption and refund pair', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const cancelledAt = new Date(2026, 7, 30, 12, 5).toISOString();
    const raw = createDefaultState(now);
    raw.redemptions = [{
      id: 'coupon-a', itemId: 'reward_drink', itemTitle: '喜欢的饮品', itemDescription: '', cost: 30,
      status: 'cancelled', createdAt: now.toISOString(), cancelledAt,
    }];
    raw.ledger = [
      { id: 'refund-a', sourceKey: 'refund:coupon-a', kind: 'refund', xpDelta: 0, coinDelta: 30, note: '退款', createdAt: cancelledAt, localDate: '2026-08-30' },
      { id: 'spend-a', sourceKey: 'redemption:coupon-a', kind: 'redemption', xpDelta: 0, coinDelta: -30, note: '兑换', createdAt: now.toISOString(), localDate: '2026-08-30' },
    ];
    expect(normalizeState(raw).redemptions[0].status).toBe('cancelled');
  });

  it('rejects time-reversed ledger actions and invalid transaction directions', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const reward = {
      id: 'reward-a', sourceKey: 'task:a:once', kind: 'task_reward' as const, xpDelta: 20, coinDelta: 2,
      note: '完成', createdAt: now.toISOString(), localDate: '2026-08-30',
    };
    const backwards = createDefaultState(now);
    backwards.ledger = [
      { id: 'reverse-a', sourceKey: reward.sourceKey, kind: 'reversal', xpDelta: -20, coinDelta: -2, note: '撤销', createdAt: new Date(2026, 7, 30, 11, 59).toISOString(), localDate: '2026-08-30', reversesId: reward.id },
      reward,
    ];
    expect(() => normalizeState(backwards)).toThrow(/早于原奖励/);

    const positiveSpend = createDefaultState(now);
    positiveSpend.ledger = [{ id: 'spend', sourceKey: 'redemption:a', kind: 'redemption', xpDelta: 0, coinDelta: 10, note: '异常兑换', createdAt: now.toISOString(), localDate: '2026-08-30' }];
    expect(() => normalizeState(positiveSpend)).toThrow(/金额方向无效/);
  });

  it('rejects invalid adventure states and time ordering', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const base = createDefaultState(now);
    const card = base.cards.find((item) => item.deckId === 'deck_code')!;
    const invalidMode = createRun(card, '测试', 'learn', now);
    (invalidMode as unknown as Record<string, unknown>).mode = 'unknown';
    base.adventureRuns = [invalidMode];
    expect(() => normalizeState(base)).toThrow(/模式无效/);

    const backwards = createDefaultState(now);
    backwards.adventureRuns = [{
      ...createRun(card, '测试', 'learn', now),
      status: 'completed',
      completedAt: new Date(2026, 7, 30, 11, 59).toISOString(),
    }];
    expect(() => normalizeState(backwards)).toThrow(/完成时间早于开始时间/);

    const conflicting = createDefaultState(now);
    conflicting.adventureRuns = [{
      ...createRun(card, '测试', 'learn', now),
      status: 'completed',
      completedAt: new Date(2026, 7, 30, 12, 5).toISOString(),
      skippedAt: new Date(2026, 7, 30, 12, 4).toISOString(),
    }];
    expect(() => normalizeState(conflicting)).toThrow(/结算时间不一致/);
  });

  it('clamps imported rewards and text lengths', () => {
    const raw = createDefaultState();
    raw.tasks[0].xp = Number.POSITIVE_INFINITY;
    raw.tasks[0].coins = -99;
    raw.tasks[0].title = 'x'.repeat(500);
    const normalized = normalizeState(raw);
    expect(normalized.tasks[0].xp).toBe(20);
    expect(normalized.tasks[0].coins).toBe(0);
    expect(normalized.tasks[0].title).toHaveLength(160);
  });

  it('imports the legacy four-bucket deck format', () => {
    const result = parseImportText(
      JSON.stringify({
        name: '旧卡库',
        decks: {
          '2': [{ title: '两分钟卡', text: '完成一个小动作。' }],
          '5': [],
          '10': [],
          '15': [],
        },
      }),
      'micro_adventures.json',
    );
    expect(result.kind).toBe('deck');
    if (result.kind === 'deck') {
      expect(result.deck.name).toBe('旧卡库');
      expect(result.cards).toHaveLength(1);
      expect(result.cards[0].minutes).toBe(2);
    }
  });

  it('requires modern deck files to use schema one and contain exactly one deck', () => {
    const base = {
      format: 'lifequest-deck',
      schemaVersion: 1,
      decks: [{ id: 'deck-a', name: '测试卡组' }],
      cards: [{
        id: 'card-a', deckId: 'deck-a', title: '测试卡', instruction: '完成一个动作。', minutes: 5,
        energy: 'low', context: 'any', category: '学习', xp: 15, coins: 3, tags: ['测试'], noPhone: true,
      }],
    };
    expect(parseImportText(JSON.stringify(base)).kind).toBe('deck');
    expect(() => parseImportText(JSON.stringify({ ...base, schemaVersion: 2 }))).toThrow(/结构版本/);
    expect(() => parseImportText(JSON.stringify({ ...base, decks: [...base.decks, { id: 'deck-b', name: '第二卡组' }] }))).toThrow(/只能包含一个卡组/);
    expect(() => parseImportText(JSON.stringify({ ...base, cards: [{ ...base.cards[0], deckId: 'deck-other' }] }))).toThrow(/其他卡组/);
    expect(() => parseImportText(JSON.stringify({ ...base, cards: [{ ...base.cards[0], minutes: '5' }] }))).toThrow(/时长无效/);
    expect(() => parseImportText(JSON.stringify({ ...base, schemaVersion: 999, decks: { '2': [] } }))).toThrow(/结构版本/);
  });

  it('preserves legacy balance when a completed task is undone and redone', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const migrated = migrateLegacyState({
      date: '2026-08-30',
      xp: 100,
      gold: 10,
      tasks: [{ title: '旧版已完成任务', type: '主线', xp: 20, done: true }],
    }, now);
    const taskId = migrated.tasks[0].id;
    expect(localDate(migrated.tasks[0].checkIns[0])).toBe('2026-08-30');
    expect(balance(migrated.ledger)).toEqual({ xp: 100, coins: 10 });

    const undone = toggleTask(migrated, taskId, new Date(2026, 7, 30, 12, 1));
    expect(balance(undone.state.ledger)).toEqual({ xp: 80, coins: 8 });
    const redone = toggleTask(undone.state, taskId, new Date(2026, 7, 30, 12, 2));
    expect(balance(redone.state.ledger)).toEqual({ xp: 100, coins: 10 });
  });

  it('falls back to today when a legacy HTML date is not a real calendar day', () => {
    const now = new Date(2026, 7, 30, 12, 0);
    const migrated = migrateLegacyState({
      date: '2026-02-30',
      tasks: [{ title: '旧任务', type: '主线', xp: 20, done: true }],
    }, now);
    expect(migrated.journals[0].localDate).toBe('2026-08-30');
    expect(localDate(migrated.tasks[0].checkIns[0])).toBe('2026-08-30');
  });
});

describe('safe local loading', () => {
  it.each([
    ['损坏 JSON', '{broken'],
    ['更高版本备份', JSON.stringify({ ...createDefaultState(), schemaVersion: 999 })],
  ])('blocks automatic recovery for %s and preserves the raw value', (_label, raw) => {
    const setItem = vi.fn();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: vi.fn(() => raw),
        setItem,
        removeItem: vi.fn(),
      },
    });

    const result = loadStateResult();
    expect(result.status).toBe('blocked');
    if (result.status === 'blocked') expect(result.raw).toBe(raw);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('reports inaccessible browser storage without crashing', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: vi.fn(() => { throw new Error('Access denied'); }),
      },
    });
    const result = loadStateResult();
    expect(result.status).toBe('blocked');
    if (result.status === 'blocked') {
      expect(result.raw).toBe('');
      expect(result.error).toMatch(/Access denied/);
    }
  });

  it('blocks ambiguous local data instead of silently repairing it', () => {
    const rawState = createDefaultState(new Date(2026, 7, 30, 12, 0));
    rawState.tasks[1].id = rawState.tasks[0].id;
    const raw = JSON.stringify(rawState);
    vi.stubGlobal('window', {
      localStorage: {
        getItem: vi.fn(() => raw),
        setItem: vi.fn(),
        removeItem: vi.fn(),
      },
    });

    const result = loadStateResult();
    expect(result.status).toBe('blocked');
    if (result.status === 'blocked') {
      expect(result.raw).toBe(raw);
      expect(result.error).toMatch(/重复/);
    }
  });
});
