import { createDefaultState } from './defaults';
import { clampInt, id, localDate, parseLocalDate } from './domain';
import {
  APP_VERSION,
  SCHEMA_VERSION,
  type AdventureCard,
  type AppState,
  type Deck,
  type Energy,
  type AdventureContext,
  type TaskCadence,
  type TaskKind,
} from './types';

export const STORAGE_KEY = 'lifequest.open.v1.state';
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const text = (value: unknown, fallback = '', max = 500) =>
  String(value ?? fallback).trim().slice(0, max);

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

const iso = (value: unknown, fallback: string) => {
  const parsed = new Date(String(value ?? ''));
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString();
};

const array = (value: unknown, limit: number) => (Array.isArray(value) ? value.slice(0, limit) : []);

export function normalizeState(raw: unknown, now = new Date()): AppState {
  if (!raw || typeof raw !== 'object') throw new Error('备份不是有效对象。');
  const source = raw as Record<string, unknown>;
  if (Number(source.schemaVersion) > SCHEMA_VERSION) {
    throw new Error('这个备份来自更高版本，请先更新应用再导入。');
  }
  const fallback = createDefaultState(now);
  const stamp = now.toISOString();
  const profile = (source.profile ?? {}) as Record<string, unknown>;
  const goals = (source.goals ?? {}) as Record<string, unknown>;
  const boss = (source.boss ?? {}) as Record<string, unknown>;
  const preferences = (source.preferences ?? {}) as Record<string, unknown>;

  const tasks = array(source.tasks, 500).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      id: text(item.id, id('task'), 120) || `task_${index}`,
      title: text(item.title, '未命名任务', 160) || '未命名任务',
      kind: oneOf<TaskKind>(item.kind, ['main', 'side', 'daily', 'recovery', 'learning'], 'daily'),
      cadence: oneOf<TaskCadence>(item.cadence, ['daily', 'weekly', 'once'], 'once'),
      target: clampInt(item.target, 1, 30, 1),
      xp: clampInt(item.xp, 1, 500, 20),
      coins: clampInt(item.coins, 0, 100, 2),
      minutes: clampInt(item.minutes, 1, 480, 15),
      createdAt: iso(item.createdAt, stamp),
      checkIns: array(item.checkIns, 2000).map((value) => iso(value, stamp)),
      archived: Boolean(item.archived),
    };
  });

  const ledger = array(source.ledger, 10000).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const createdAt = iso(item.createdAt, stamp);
    return {
      id: text(item.id, `ledger_${index}`, 120),
      sourceKey: text(item.sourceKey, `import:${index}`, 180),
      kind: oneOf(
        item.kind,
        ['task_reward', 'adventure_reward', 'redemption', 'reversal', 'refund', 'legacy'] as const,
        'legacy',
      ),
      xpDelta: clampInt(item.xpDelta, -1_000_000, 1_000_000, 0),
      coinDelta: clampInt(item.coinDelta, -1_000_000, 1_000_000, 0),
      note: text(item.note, '导入记录', 240),
      createdAt,
      localDate: /^\d{4}-\d{2}-\d{2}$/.test(String(item.localDate))
        ? String(item.localDate)
        : localDate(createdAt),
      ...(item.reversesId ? { reversesId: text(item.reversesId, '', 120) } : {}),
    };
  });

  const decks: Deck[] = array(source.decks, 100).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      id: text(item.id, `deck_${index}`, 120),
      name: text(item.name, '未命名卡组', 100),
      description: text(item.description, '', 300),
      accent: /^#[0-9a-f]{6}$/i.test(String(item.accent)) ? String(item.accent) : '#6d5ee8',
      builtin: Boolean(item.builtin),
      enabled: item.enabled !== false,
    };
  });

  const deckIds = new Set(decks.map((deck) => deck.id));
  const cards: AdventureCard[] = array(source.cards, 5000)
    .map((entry, index) => {
      const item = (entry ?? {}) as Record<string, unknown>;
      return {
        id: text(item.id, `card_${index}`, 120),
        deckId: text(item.deckId, '', 120),
        title: text(item.title, '未命名卡牌', 120),
        instruction: text(item.instruction, '', 800),
        minutes: clampInt(item.minutes, 1, 240, 5),
        energy: oneOf<Energy>(item.energy, ['low', 'medium', 'high', 'any'], 'any'),
        context: oneOf<AdventureContext>(item.context, ['any', 'home', 'desk', 'outdoors'], 'any'),
        category: text(item.category, '微冒险', 60),
        xp: clampInt(item.xp, 1, 200, 15),
        coins: clampInt(item.coins, 0, 50, 3),
        tags: array(item.tags, 20).map((tag) => text(tag, '', 40)).filter(Boolean),
        noPhone: item.noPhone !== false,
      };
    })
    .filter((card) => deckIds.has(card.deckId) && card.title && card.instruction);

  const runs = array(source.adventureRuns, 3000).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const cardRaw = (item.card ?? {}) as Record<string, unknown>;
    const snapshot: AdventureCard = {
      id: text(cardRaw.id, text(item.cardId, `run_card_${index}`, 120), 120),
      deckId: text(cardRaw.deckId, 'imported', 120),
      title: text(cardRaw.title, '旧微冒险', 120),
      instruction: text(cardRaw.instruction, '', 800),
      minutes: clampInt(cardRaw.minutes, 1, 240, 5),
      energy: oneOf<Energy>(cardRaw.energy, ['low', 'medium', 'high', 'any'], 'any'),
      context: oneOf<AdventureContext>(cardRaw.context, ['any', 'home', 'desk', 'outdoors'], 'any'),
      category: text(cardRaw.category, '微冒险', 60),
      xp: clampInt(cardRaw.xp, 1, 200, 15),
      coins: clampInt(cardRaw.coins, 0, 50, 3),
      tags: array(cardRaw.tags, 20).map((tag) => text(tag, '', 40)).filter(Boolean),
      noPhone: cardRaw.noPhone !== false,
    };
    return {
      id: text(item.id, `run_${index}`, 120),
      cardId: text(item.cardId, snapshot.id, 120),
      card: snapshot,
      mode: oneOf(item.mode, ['escape', 'learn', 'explore'] as const, 'explore'),
      matchReason: text(item.matchReason, '历史导入', 200),
      status: oneOf(item.status, ['drawn', 'completed', 'skipped'] as const, 'skipped'),
      startedAt: iso(item.startedAt, stamp),
      ...(item.completedAt ? { completedAt: iso(item.completedAt, stamp) } : {}),
      ...(item.skippedAt ? { skippedAt: iso(item.skippedAt, stamp) } : {}),
    };
  });

  const shop = array(source.shop, 300).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      id: text(item.id, `reward_${index}`, 120),
      title: text(item.title, '未命名奖励', 120),
      description: text(item.description, '', 400),
      cost: clampInt(item.cost, 1, 100000, 30),
      accent: /^#[0-9a-f]{6}$/i.test(String(item.accent)) ? String(item.accent) : '#ffdc8a',
      active: item.active !== false,
      createdAt: iso(item.createdAt, stamp),
    };
  });

  const redemptions = array(source.redemptions, 3000).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      id: text(item.id, `redemption_${index}`, 120),
      itemId: text(item.itemId, '', 120),
      itemTitle: text(item.itemTitle, '旧奖励', 120),
      itemDescription: text(item.itemDescription, '', 400),
      cost: clampInt(item.cost, 1, 100000, 1),
      status: oneOf(item.status, ['pending', 'used', 'cancelled'] as const, 'used'),
      createdAt: iso(item.createdAt, stamp),
      ...(item.usedAt ? { usedAt: iso(item.usedAt, stamp) } : {}),
      ...(item.cancelledAt ? { cancelledAt: iso(item.cancelledAt, stamp) } : {}),
    };
  });

  const journals = array(source.journals, 2000).map((entry) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      localDate: /^\d{4}-\d{2}-\d{2}$/.test(String(item.localDate))
        ? String(item.localDate)
        : localDate(),
      title: text(item.title, '', 120),
      note: text(item.note, '', 3000),
      tomorrowSeed: text(item.tomorrowSeed, '', 240),
      mood: clampInt(item.mood, 1, 5, 3),
    };
  });

  return {
    format: 'lifequest-backup',
    schemaVersion: SCHEMA_VERSION,
    appVersion: text(source.appVersion, APP_VERSION, 30),
    updatedAt: iso(source.updatedAt, stamp),
    profile: {
      name: text(profile.name, fallback.profile.name, 60),
      title: text(profile.title, fallback.profile.title, 80),
    },
    goals: {
      main: text(goals.main, fallback.goals.main, 240),
      weekly: text(goals.weekly, fallback.goals.weekly, 240),
      reward: text(goals.reward, fallback.goals.reward, 240),
    },
    boss: {
      name: text(boss.name, fallback.boss.name, 100),
      counter: text(boss.counter, fallback.boss.counter, 240),
    },
    preferences: {
      weekStartsOn: 1,
      reduceMotion: Boolean(preferences.reduceMotion),
    },
    tasks,
    ledger,
    decks,
    cards,
    adventureRuns: runs,
    shop,
    redemptions,
    journals,
  };
}

export type LoadStateResult =
  | { status: 'empty' | 'ok'; state: AppState }
  | { status: 'blocked'; state: AppState; raw: string; error: string };

export function loadStateResult(): LoadStateResult {
  if (typeof window === 'undefined') return { status: 'empty', state: createDefaultState() };
  let raw = '';
  try {
    raw = window.localStorage.getItem(STORAGE_KEY) ?? '';
    if (!raw) return { status: 'empty', state: createDefaultState() };
    return { status: 'ok', state: normalizeState(JSON.parse(raw)) };
  } catch (error) {
    return {
      status: 'blocked',
      state: createDefaultState(),
      raw,
      error: error instanceof Error ? error.message : '本机数据无法读取。',
    };
  }
}

export function loadState() {
  return loadStateResult().state;
}

export function saveState(state: AppState) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function serializeBackup(state: AppState) {
  return JSON.stringify(
    {
      ...state,
      format: 'lifequest-backup',
      schemaVersion: SCHEMA_VERSION,
      appVersion: APP_VERSION,
      exportedAt: new Date().toISOString(),
    },
    null,
    2,
  );
}

function legacyDeck(raw: Record<string, unknown>, now: Date) {
  const groups = (raw.decks ?? raw) as Record<string, unknown>;
  const deckId = id('deck');
  const deck: Deck = {
    id: deckId,
    name: text(raw.name, '导入的微冒险卡组', 100),
    description: '由旧版 2 / 5 / 10 / 15 分钟卡库迁移',
    accent: '#6d5ee8',
    builtin: false,
    enabled: true,
  };
  const cards: AdventureCard[] = [];
  for (const minute of ['2', '5', '10', '15']) {
    array(groups[minute], 1000).forEach((entry, index) => {
      const item = (entry ?? {}) as Record<string, unknown>;
      const title = text(item.title, '', 120);
      const instruction = text(item.text ?? item.instruction, '', 800);
      if (!title || !instruction) return;
      cards.push({
        id: id(`card_${minute}_${index}`),
        deckId,
        title,
        instruction,
        minutes: Number(minute),
        energy: 'any',
        context: 'any',
        category: text(item.type, '微冒险', 60),
        xp: clampInt(item.xp, 1, 200, Number(minute) * 2 + 5),
        coins: clampInt(item.gold ?? item.coins, 0, 50, Math.max(1, Math.round(Number(minute) / 2))),
        tags: array(item.tags, 20).map((tag) => text(tag, '', 40)).filter(Boolean),
        noPhone: true,
      });
    });
  }
  if (!cards.length) throw new Error('卡组中没有可用卡牌。');
  return { deck, cards, importedAt: now.toISOString() };
}

export function migrateLegacyState(raw: Record<string, unknown>, now = new Date()) {
  const state = createDefaultState(now);
  const goals = (raw.goals ?? {}) as Record<string, unknown>;
  const boss = (raw.boss ?? {}) as Record<string, unknown>;
  const stamp = now.toISOString();
  const legacyDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date)) ? String(raw.date) : localDate(now);
  state.profile.name = text(raw.characterName, state.profile.name, 60);
  state.goals = {
    main: text(goals.main, state.goals.main, 240),
    weekly: text(goals.weekly, state.goals.weekly, 240),
    reward: text(goals.reward, state.goals.reward, 240),
  };
  state.boss = {
    name: text(boss.name, state.boss.name, 100),
    counter: text(boss.counter, state.boss.counter, 240),
  };
  state.tasks = array(raw.tasks, 500).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const done = Boolean(item.done);
    return {
      id: id(`legacy_task_${index}`),
      title: text(item.title, '旧版任务', 160),
      kind: ({ 主线: 'main', 支线: 'side', 恢复: 'recovery', 日常: 'daily', 冒险: 'side' }[
        text(item.type)
      ] ?? 'daily') as TaskKind,
      cadence: 'once' as const,
      target: 1,
      xp: clampInt(item.xp, 1, 500, 20),
      coins: Math.max(1, Math.round(clampInt(item.xp, 1, 500, 20) / 10)),
      minutes: 15,
      createdAt: stamp,
      checkIns: done ? [parseLocalDate(legacyDate).toISOString()] : [],
      archived: false,
    };
  });
  state.shop = array(raw.shop, 300).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      id: id(`legacy_reward_${index}`),
      title: text(item.title, '旧版奖励', 120),
      description: text(item.desc, '', 400),
      cost: clampInt(item.cost, 1, 100000, 30),
      accent: '#ffdc8a',
      active: true,
      createdAt: stamp,
    };
  });
  state.redemptions = array(raw.redeemLog, 3000).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      id: id(`legacy_redemption_${index}`),
      itemId: '',
      itemTitle: text(item.title, '旧版兑换', 120),
      itemDescription: text(item.desc, '', 400),
      cost: clampInt(item.cost, 1, 100000, 1),
      status: 'used' as const,
      createdAt: stamp,
      usedAt: stamp,
    };
  });
  const completedTaskRewards = state.tasks
    .filter((task) => task.checkIns.length > 0)
    .map((task) => ({
      id: id('legacy_task_reward'),
      sourceKey: `task:${task.id}:once`,
      kind: 'task_reward' as const,
      xpDelta: task.xp,
      coinDelta: task.coins,
      note: `旧版已完成任务：${task.title}`,
      createdAt: stamp,
      localDate: legacyDate,
    }));
  const rewardedXp = completedTaskRewards.reduce((sum, entry) => sum + entry.xpDelta, 0);
  const rewardedCoins = completedTaskRewards.reduce((sum, entry) => sum + entry.coinDelta, 0);
  state.ledger = [
    ...completedTaskRewards,
    {
      id: id('legacy_balance'),
      sourceKey: 'legacy:opening-balance',
      kind: 'legacy',
      xpDelta: clampInt(raw.xp, 0, 1_000_000, 0) - rewardedXp,
      coinDelta: clampInt(raw.gold, 0, 1_000_000, 0) - rewardedCoins,
      note: '旧版期初余额校准',
      createdAt: stamp,
      localDate: legacyDate,
    },
  ];
  state.journals = [
    {
      localDate: legacyDate,
      title: text(raw.todayTitle, '', 120),
      tomorrowSeed: text(raw.tomorrowSeed, '', 240),
      note: text(raw.notes, '', 3000),
      mood: 3,
    },
  ];
  return state;
}

export type ImportResult =
  | { kind: 'backup'; state: AppState; summary: string }
  | { kind: 'deck'; deck: Deck; cards: AdventureCard[]; summary: string }
  | { kind: 'legacy'; state: AppState; summary: string };

export function parseImportText(rawText: string, fileName = '', now = new Date()): ImportResult {
  if (new Blob([rawText]).size > MAX_IMPORT_BYTES) throw new Error('文件超过 2 MB，请拆分卡组或检查备份内容。');
  const looksHtml = fileName.toLowerCase().endsWith('.html') || /<html[\s>]/i.test(rawText);

  if (looksHtml) {
    const document = new DOMParser().parseFromString(rawText, 'text/html');
    const saved = document.querySelector('script#saved-state')?.textContent?.trim();
    if (!saved) throw new Error('这个 HTML 中没有找到旧版保存状态。');
    const state = migrateLegacyState(JSON.parse(saved), now);
    return { kind: 'legacy', state, summary: `旧版数据：${state.tasks.length} 个任务、${state.shop.length} 个奖励` };
  }

  const raw = JSON.parse(rawText) as Record<string, unknown>;
  if (raw.format === 'lifequest-backup' || (raw.profile && raw.tasks && raw.ledger)) {
    const state = normalizeState(raw, now);
    return {
      kind: 'backup',
      state,
      summary: `完整备份：${state.tasks.length} 个任务、${state.cards.length} 张卡、${state.redemptions.length} 次兑换`,
    };
  }

  if (raw.format === 'lifequest-deck' && Array.isArray(raw.decks) && Array.isArray(raw.cards)) {
    const deckRaw = (raw.decks[0] ?? {}) as Record<string, unknown>;
    const oldDeckId = text(deckRaw.id, '', 120);
    const deckId = id('deck');
    const deck: Deck = {
      id: deckId,
      name: text(deckRaw.name, '导入卡组', 100),
      description: text(deckRaw.description, '', 300),
      accent: /^#[0-9a-f]{6}$/i.test(String(deckRaw.accent)) ? String(deckRaw.accent) : '#6d5ee8',
      builtin: false,
      enabled: true,
    };
    const cards = array(raw.cards, 5000)
      .filter((entry) => !oldDeckId || (entry as Record<string, unknown>).deckId === oldDeckId)
      .map((entry, index) => {
        const item = (entry ?? {}) as Record<string, unknown>;
        return {
          id: id(`card_${index}`),
          deckId,
          title: text(item.title, '未命名卡牌', 120),
          instruction: text(item.instruction, '', 800),
          minutes: clampInt(item.minutes, 1, 240, 5),
          energy: oneOf<Energy>(item.energy, ['low', 'medium', 'high', 'any'], 'any'),
          context: oneOf<AdventureContext>(item.context, ['any', 'home', 'desk', 'outdoors'], 'any'),
          category: text(item.category, '微冒险', 60),
          xp: clampInt(item.xp, 1, 200, 15),
          coins: clampInt(item.coins, 0, 50, 3),
          tags: array(item.tags, 20).map((tag) => text(tag, '', 40)).filter(Boolean),
          noPhone: item.noPhone !== false,
        };
      })
      .filter((item) => item.title && item.instruction);
    if (!cards.length) throw new Error('卡组中没有可用卡牌。');
    return { kind: 'deck', deck, cards, summary: `卡组“${deck.name}”：${cards.length} 张卡` };
  }

  const imported = legacyDeck(raw, now);
  return {
    kind: 'deck',
    deck: imported.deck,
    cards: imported.cards,
    summary: `旧版卡组“${imported.deck.name}”：${imported.cards.length} 张卡`,
  };
}

export function serializeDeck(state: AppState, deckId: string) {
  const deck = state.decks.find((item) => item.id === deckId);
  if (!deck) throw new Error('没有找到这个卡组。');
  return JSON.stringify(
    {
      format: 'lifequest-deck',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      decks: [{ ...deck, builtin: false }],
      cards: state.cards.filter((card) => card.deckId === deckId),
    },
    null,
    2,
  );
}
