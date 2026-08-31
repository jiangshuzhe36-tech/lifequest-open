import { createDefaultState } from './defaults';
import { ACHIEVEMENTS, clampInt, dateWithinWeek, id, localDate, parseLocalDate, syncAchievements, weekStart } from './domain';
import {
  APP_VERSION,
  SCHEMA_VERSION,
  type AdventureCard,
  type AppState,
  type Deck,
  type Energy,
  type AdventureContext,
  type LearningRating,
  type RewardCategory,
  type TaskCadence,
  type TaskKind,
} from './types';

export const STORAGE_KEY = 'lifequest.open.v1.state';
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

const text = (value: unknown, fallback = '', max = 500) =>
  String(value ?? fallback).trim().slice(0, max);

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

const LOCAL_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

const strictIdentifier = (value: unknown, label: string, max = 180) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`${label}缺少有效 ID。`);
  }
  return value.trim();
};

const strictLocalDate = (value: unknown, label: string) => {
  const candidate = String(value ?? '');
  if (!LOCAL_DATE_PATTERN.test(candidate) || localDate(parseLocalDate(candidate)) !== candidate) {
    throw new Error(`${label}不是有效日期。`);
  }
  return candidate;
};

const strictIso = (value: unknown, label: string) => {
  const candidate = String(value ?? '');
  const parsed = new Date(candidate);
  if (
    !ISO_PATTERN.test(candidate) ||
    Number.isNaN(parsed.getTime()) ||
    localDate(parseLocalDate(candidate.slice(0, 10))) !== candidate.slice(0, 10)
  ) {
    throw new Error(`${label}不是有效时间。`);
  }
  return parsed.toISOString();
};

const assertUnique = <T>(items: T[], key: (item: T) => string, label: string) => {
  const seen = new Set<string>();
  for (const item of items) {
    const value = key(item);
    if (seen.has(value)) throw new Error(`${label}存在重复值：${value}`);
    seen.add(value);
  }
};

const validateLedgerIntegrity = (ledger: AppState['ledger']) => {
  const positiveRewards = ledger.filter((entry) =>
    ['task_reward', 'adventure_reward', 'achievement_reward'].includes(entry.kind),
  );
  for (const reward of positiveRewards) {
    if (reward.xpDelta < 0 || reward.coinDelta < 0 || (reward.xpDelta === 0 && reward.coinDelta === 0)) {
      throw new Error(`奖励记录 ${reward.id} 的金额无效。`);
    }
  }
  const rewards = new Map(
    ledger
      .filter((entry) => ['task_reward', 'adventure_reward'].includes(entry.kind))
      .map((entry) => [entry.id, entry]),
  );

  const redemptionBySource = new Map<string, AppState['ledger'][number]>();
  for (const entry of ledger) {
    if (entry.kind === 'redemption') {
      if (entry.xpDelta !== 0 || entry.coinDelta >= 0) {
        throw new Error(`兑换记录 ${entry.id} 的金额方向无效。`);
      }
      if (redemptionBySource.has(entry.sourceKey)) throw new Error(`兑换来源 ${entry.sourceKey} 存在重复扣款。`);
      redemptionBySource.set(entry.sourceKey, entry);
    }
    if (entry.kind === 'refund' && (entry.xpDelta !== 0 || entry.coinDelta <= 0)) {
      throw new Error(`退款记录 ${entry.id} 的金额方向无效。`);
    }
  }

  const reversed = new Set<string>();
  for (const entry of ledger) {
    if (entry.kind !== 'reversal') {
      if (entry.reversesId) throw new Error(`账本记录 ${entry.id} 不应包含撤销目标。`);
      continue;
    }
    if (!entry.reversesId) throw new Error(`撤销记录 ${entry.id} 缺少目标。`);
    const reward = rewards.get(entry.reversesId);
    if (!reward) throw new Error(`撤销记录 ${entry.id} 引用了不存在的奖励。`);
    if (reversed.has(reward.id)) throw new Error(`奖励记录 ${reward.id} 被重复撤销。`);
    if (
      entry.sourceKey !== reward.sourceKey ||
      entry.xpDelta !== -reward.xpDelta ||
      entry.coinDelta !== -reward.coinDelta
    ) {
      throw new Error(`撤销记录 ${entry.id} 与原奖励不匹配。`);
    }
    if (Date.parse(entry.createdAt) < Date.parse(reward.createdAt)) {
      throw new Error(`撤销记录 ${entry.id} 早于原奖励。`);
    }
    reversed.add(reward.id);
  }

  const refundedRedemptions = new Set<string>();
  for (const entry of ledger) {
    if (entry.kind !== 'refund') continue;
    const redemptionSource = entry.sourceKey.startsWith('refund:')
      ? `redemption:${entry.sourceKey.slice('refund:'.length)}`
      : '';
    const redemption = redemptionBySource.get(redemptionSource);
    if (!redemption || entry.coinDelta !== -redemption.coinDelta) {
      throw new Error(`退款记录 ${entry.id} 没有匹配的兑换扣款。`);
    }
    if (refundedRedemptions.has(redemption.id)) throw new Error(`兑换记录 ${redemption.id} 被重复退款。`);
    if (Date.parse(entry.createdAt) < Date.parse(redemption.createdAt)) {
      throw new Error(`退款记录 ${entry.id} 早于兑换扣款。`);
    }
    refundedRedemptions.add(redemption.id);
  }

  const activeSources = new Set<string>();
  for (const reward of rewards.values()) {
    if (reversed.has(reward.id)) continue;
    if (activeSources.has(reward.sourceKey)) {
      throw new Error(`奖励来源 ${reward.sourceKey} 存在多条未撤销记录。`);
    }
    activeSources.add(reward.sourceKey);
  }
};

const validateLedgerBalances = (ledger: AppState['ledger']) => {
  const groups = new Map<string, number>();
  for (const entry of ledger) {
    groups.set(entry.createdAt, (groups.get(entry.createdAt) ?? 0) + entry.coinDelta);
  }
  let coins = 0;
  for (const [, delta] of [...groups.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    coins += delta;
    if (coins < 0) throw new Error('账本时间序列出现金币余额透支。');
  }
};

const validateLedgerRelationships = (
  ledger: AppState['ledger'],
  tasks: AppState['tasks'],
  runs: AppState['adventureRuns'],
  redemptions: AppState['redemptions'],
  achievementUnlocks: AppState['achievementUnlocks'],
) => {
  const runById = new Map(runs.map((run) => [run.id, run]));
  const redemptionById = new Map(redemptions.map((redemption) => [redemption.id, redemption]));
  const achievementById = new Map(ACHIEVEMENTS.map((achievement) => [achievement.id, achievement]));
  const unlockById = new Map(achievementUnlocks.map((unlock) => [unlock.achievementId, unlock]));
  const spendsByRedemption = new Map<string, AppState['ledger']>();
  const refundsByRedemption = new Map<string, AppState['ledger']>();
  const rewardsByRun = new Map<string, AppState['ledger']>();
  const rewardsByAchievement = new Map<string, AppState['ledger']>();
  const reversedRewardIds = new Set(
    ledger.filter((entry) => entry.kind === 'reversal' && entry.reversesId).map((entry) => entry.reversesId!),
  );
  for (const entry of ledger) {
    if (entry.kind === 'task_reward') {
      const task = [...tasks]
        .sort((left, right) => right.id.length - left.id.length)
        .find((candidate) => entry.sourceKey.startsWith(`task:${candidate.id}:`));
      const period = task ? entry.sourceKey.slice(`task:${task.id}:`.length) : '';
      const calendarPeriod = LOCAL_DATE_PATTERN.test(period) && localDate(parseLocalDate(period)) === period;
      const validPeriod = task?.cadence === 'once'
        ? period === 'once'
        : task?.cadence === 'weekly'
          ? calendarPeriod && weekStart(period) === period && dateWithinWeek(entry.localDate, period)
          : calendarPeriod && entry.localDate === period;
      if (!task || !validPeriod) {
        throw new Error(`任务奖励 ${entry.id} 没有对应的任务。`);
      }
      if (task && !reversedRewardIds.has(entry.id)) {
        // Check-ins currently keep their UTC instant but not the original local day. Avoid
        // reinterpreting them in the importing device's time zone; exact instant matching is portable.
        if (task.checkIns.length < task.target || !task.checkIns.includes(entry.createdAt)) {
          throw new Error(`任务奖励 ${entry.id} 没有对应的达标进度。`);
        }
      }
    }
    if (entry.kind === 'adventure_reward') {
      const runId = entry.sourceKey.startsWith('adventure:') ? entry.sourceKey.slice('adventure:'.length) : '';
      const run = runById.get(runId);
      if (
        !run ||
        run.status !== 'completed' ||
        entry.xpDelta !== run.card.xp ||
        entry.coinDelta !== run.card.coins ||
        entry.createdAt !== run.completedAt
      ) {
        throw new Error(`冒险奖励 ${entry.id} 没有匹配的已完成冒险。`);
      }
      rewardsByRun.set(runId, [...(rewardsByRun.get(runId) ?? []), entry]);
    }
    if (entry.kind === 'achievement_reward') {
      const achievementId = entry.sourceKey.startsWith('achievement:')
        ? entry.sourceKey.slice('achievement:'.length)
        : '';
      const achievement = achievementById.get(achievementId);
      const unlock = unlockById.get(achievementId);
      if (
        !achievement ||
        !unlock?.claimedAt ||
        entry.xpDelta !== unlock.rewardXp ||
        entry.coinDelta !== unlock.rewardCoins ||
        entry.createdAt !== unlock.claimedAt
      ) {
        throw new Error(`成就奖励 ${entry.id} 没有匹配的领取记录。`);
      }
      rewardsByAchievement.set(achievementId, [...(rewardsByAchievement.get(achievementId) ?? []), entry]);
    }
    if (entry.kind === 'redemption') {
      const redemptionId = entry.sourceKey.startsWith('redemption:')
        ? entry.sourceKey.slice('redemption:'.length)
        : '';
      const redemption = redemptionById.get(redemptionId);
      if (!redemption || entry.coinDelta !== -redemption.cost || entry.createdAt !== redemption.createdAt) {
        throw new Error(`兑换扣款 ${entry.id} 没有匹配的兑换记录。`);
      }
      spendsByRedemption.set(redemptionId, [...(spendsByRedemption.get(redemptionId) ?? []), entry]);
    }
    if (entry.kind === 'refund') {
      const redemptionId = entry.sourceKey.startsWith('refund:') ? entry.sourceKey.slice('refund:'.length) : '';
      const redemption = redemptionById.get(redemptionId);
      if (!redemption || redemption.status !== 'cancelled' || entry.coinDelta !== redemption.cost || entry.createdAt !== redemption.cancelledAt) {
        throw new Error(`退款记录 ${entry.id} 没有匹配的已取消兑换。`);
      }
      refundsByRedemption.set(redemptionId, [...(refundsByRedemption.get(redemptionId) ?? []), entry]);
    }
  }

  for (const run of runs) {
    const rewards = rewardsByRun.get(run.id) ?? [];
    if (run.status === 'completed' ? rewards.length !== 1 : rewards.length !== 0) {
      throw new Error(`冒险 ${run.id} 的奖励状态不一致。`);
    }
  }

  for (const unlock of achievementUnlocks) {
    const rewards = rewardsByAchievement.get(unlock.achievementId) ?? [];
    if (unlock.claimedAt ? rewards.length !== 1 : rewards.length !== 0) {
      throw new Error(`成就 ${unlock.achievementId} 的领奖状态不一致。`);
    }
  }

  for (const redemption of redemptions) {
    const spends = spendsByRedemption.get(redemption.id) ?? [];
    const refunds = refundsByRedemption.get(redemption.id) ?? [];
    if (!redemption.itemId) {
      if (redemption.status !== 'used' || spends.length || refunds.length) {
        throw new Error(`旧版兑换 ${redemption.id} 的迁移记录不一致。`);
      }
      continue;
    }
    if (spends.length !== 1) throw new Error(`兑换 ${redemption.id} 缺少唯一扣款记录。`);
    if (redemption.status === 'cancelled' ? refunds.length !== 1 : refunds.length !== 0) {
      throw new Error(`兑换 ${redemption.id} 的退款状态不一致。`);
    }
  }
};

const array = (value: unknown, limit: number) => (Array.isArray(value) ? value.slice(0, limit) : []);

const strictArray = (value: unknown, label: string, limit: number) => {
  if (!Array.isArray(value)) throw new Error(`${label}必须是数组。`);
  if (value.length > limit) throw new Error(`${label}超过 ${limit} 条上限。`);
  return value;
};

export function normalizeState(raw: unknown, now = new Date()): AppState {
  if (!raw || typeof raw !== 'object') throw new Error('备份不是有效对象。');
  const source = raw as Record<string, unknown>;
  const sourceSchema = source.schemaVersion;
  if (typeof sourceSchema !== 'number' || !Number.isInteger(sourceSchema) || sourceSchema < 1) {
    throw new Error('备份缺少有效的结构版本。');
  }
  if (sourceSchema > SCHEMA_VERSION) {
    throw new Error('这个备份来自更高版本，请先更新应用再导入。');
  }
  if (source.format !== 'lifequest-backup') throw new Error('这不是 LifeQuest 完整备份。');
  const fallback = createDefaultState(now);
  const profile = (source.profile ?? {}) as Record<string, unknown>;
  const goals = (source.goals ?? {}) as Record<string, unknown>;
  const boss = (source.boss ?? {}) as Record<string, unknown>;
  const preferences = (source.preferences ?? {}) as Record<string, unknown>;

  const tasks = strictArray(source.tasks, '任务列表', 500).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      id: strictIdentifier(item.id, `第 ${index + 1} 个任务`, 120),
      title: text(item.title, '未命名任务', 160) || '未命名任务',
      kind: oneOf<TaskKind>(item.kind, ['main', 'side', 'daily', 'recovery', 'learning'], 'daily'),
      cadence: oneOf<TaskCadence>(item.cadence, ['daily', 'weekly', 'once'], 'once'),
      target: clampInt(item.target, 1, 30, 1),
      xp: clampInt(item.xp, 1, 500, 20),
      coins: clampInt(item.coins, 0, 100, 2),
      minutes: clampInt(item.minutes, 1, 480, 15),
      createdAt: strictIso(item.createdAt, `任务“${text(item.title, '未命名任务', 40)}”的创建时间`),
      checkIns: strictArray(item.checkIns, `任务“${text(item.title, '未命名任务', 40)}”的进度记录`, 2000).map((value, checkInIndex) =>
        strictIso(value, `任务“${text(item.title, '未命名任务', 40)}”的第 ${checkInIndex + 1} 次记录`),
      ),
      archived: Boolean(item.archived),
    };
  });

  const ledger = strictArray(source.ledger, '账本', 10000).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const createdAt = strictIso(item.createdAt, `第 ${index + 1} 条账本记录的时间`);
    const ledgerKinds = ['task_reward', 'adventure_reward', 'achievement_reward', 'redemption', 'reversal', 'refund', 'legacy'] as const;
    if (!ledgerKinds.includes(item.kind as (typeof ledgerKinds)[number])) {
      throw new Error(`第 ${index + 1} 条账本记录的类型无效。`);
    }
    return {
      id: strictIdentifier(item.id, `第 ${index + 1} 条账本记录`, 120),
      sourceKey: strictIdentifier(item.sourceKey, `第 ${index + 1} 条账本记录的来源`, 180),
      kind: item.kind as (typeof ledgerKinds)[number],
      xpDelta: clampInt(item.xpDelta, -1_000_000, 1_000_000, 0),
      coinDelta: clampInt(item.coinDelta, -1_000_000, 1_000_000, 0),
      note: text(item.note, '导入记录', 240),
      createdAt,
      localDate: strictLocalDate(item.localDate, `第 ${index + 1} 条账本记录的本地日期`),
      ...(item.reversesId
        ? { reversesId: strictIdentifier(item.reversesId, `第 ${index + 1} 条撤销记录的目标`, 120) }
        : {}),
    };
  });

  if (sourceSchema < 3) {
    const reversedRewardIds = new Set(
      ledger.filter((entry) => entry.kind === 'reversal' && entry.reversesId).map((entry) => entry.reversesId!),
    );
    const canonicalizedLegacyRewardTimes: string[] = [];
    for (const entry of ledger) {
      if (entry.kind !== 'task_reward' || reversedRewardIds.has(entry.id)) continue;
      const task = tasks.find(
        (candidate) =>
          candidate.cadence === 'once' &&
          candidate.id.startsWith('legacy_task_') &&
          entry.sourceKey === `task:${candidate.id}:once`,
      );
      const matchingCheckIn = task?.checkIns.at(-1);
      if (matchingCheckIn && !task!.checkIns.includes(entry.createdAt)) {
        // Schema 1/2 HTML migrations stamped the reward at import time. Persist the
        // portable causal instant now so every later schema-3 reload can validate strictly.
        entry.createdAt = matchingCheckIn;
        canonicalizedLegacyRewardTimes.push(matchingCheckIn);
      }
    }
    if (canonicalizedLegacyRewardTimes.length) {
      const calibrationFloor = canonicalizedLegacyRewardTimes.sort().at(-1)!;
      for (const entry of ledger) {
        if (
          entry.kind === 'legacy' &&
          entry.sourceKey === 'legacy:opening-balance' &&
          entry.coinDelta < 0 &&
          entry.createdAt < calibrationFloor
        ) {
          entry.createdAt = calibrationFloor;
        }
      }
    }
  }

  const decks: Deck[] = strictArray(source.decks, '卡组列表', 100).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      id: strictIdentifier(item.id, `第 ${index + 1} 个卡组`, 120),
      name: text(item.name, '未命名卡组', 100),
      description: text(item.description, '', 300),
      accent: /^#[0-9a-f]{6}$/i.test(String(item.accent)) ? String(item.accent) : '#6d5ee8',
      builtin: Boolean(item.builtin),
      enabled: item.enabled !== false,
    };
  });

  const deckIds = new Set(decks.map((deck) => deck.id));
  const cards: AdventureCard[] = strictArray(source.cards, '卡牌列表', 5000)
    .map((entry, index) => {
      const item = (entry ?? {}) as Record<string, unknown>;
      return {
        id: strictIdentifier(item.id, `第 ${index + 1} 张卡牌`, 120),
        deckId: strictIdentifier(item.deckId, `第 ${index + 1} 张卡牌的卡组`, 120),
        title: text(item.title, '未命名卡牌', 120),
        instruction: text(item.instruction, '', 800),
        minutes: clampInt(item.minutes, 1, 240, 5),
        energy: oneOf<Energy>(item.energy, ['low', 'medium', 'high', 'any'], 'any'),
        context: oneOf<AdventureContext>(item.context, ['any', 'home', 'desk', 'outdoors'], 'any'),
        category: text(item.category, '微冒险', 60),
        xp: clampInt(item.xp, 1, 200, 15),
        coins: clampInt(item.coins, 0, 50, 3),
        tags: strictArray(item.tags, `第 ${index + 1} 张卡牌的标签`, 20).map((tag) => text(tag, '', 40)).filter(Boolean),
        noPhone: item.noPhone !== false,
      };
    });
  const orphanedCard = cards.find((card) => !deckIds.has(card.deckId));
  if (orphanedCard) throw new Error(`卡牌“${orphanedCard.title}”引用了不存在的卡组。`);

  const runs = strictArray(source.adventureRuns, '冒险记录', 3000).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const cardRaw = (item.card ?? {}) as Record<string, unknown>;
    const snapshot: AdventureCard = {
      id: strictIdentifier(cardRaw.id, `第 ${index + 1} 次冒险的卡牌快照`, 120),
      deckId: strictIdentifier(cardRaw.deckId, `第 ${index + 1} 次冒险的快照卡组`, 120),
      title: text(cardRaw.title, '旧微冒险', 120),
      instruction: text(cardRaw.instruction, '', 800),
      minutes: clampInt(cardRaw.minutes, 1, 240, 5),
      energy: oneOf<Energy>(cardRaw.energy, ['low', 'medium', 'high', 'any'], 'any'),
      context: oneOf<AdventureContext>(cardRaw.context, ['any', 'home', 'desk', 'outdoors'], 'any'),
      category: text(cardRaw.category, '微冒险', 60),
      xp: clampInt(cardRaw.xp, 1, 200, 15),
      coins: clampInt(cardRaw.coins, 0, 50, 3),
      tags: strictArray(cardRaw.tags, `第 ${index + 1} 次冒险快照的标签`, 20).map((tag) => text(tag, '', 40)).filter(Boolean),
      noPhone: cardRaw.noPhone !== false,
    };
    const cardId = strictIdentifier(item.cardId, `第 ${index + 1} 次冒险的卡牌`, 120);
    if (cardId !== snapshot.id) throw new Error(`第 ${index + 1} 次冒险的卡牌快照不一致。`);
    const modes = ['escape', 'learn', 'explore'] as const;
    const statuses = ['drawn', 'completed', 'skipped'] as const;
    if (!modes.includes(item.mode as (typeof modes)[number])) throw new Error(`第 ${index + 1} 次冒险的模式无效。`);
    if (!statuses.includes(item.status as (typeof statuses)[number])) throw new Error(`第 ${index + 1} 次冒险的状态无效。`);
    const mode = item.mode as (typeof modes)[number];
    const status = item.status as (typeof statuses)[number];
    const startedAt = strictIso(item.startedAt, `第 ${index + 1} 次冒险的开始时间`);
    const completedAt = item.completedAt === undefined
      ? undefined
      : strictIso(item.completedAt, `第 ${index + 1} 次冒险的完成时间`);
    const skippedAt = item.skippedAt === undefined
      ? undefined
      : strictIso(item.skippedAt, `第 ${index + 1} 次冒险的跳过时间`);
    const rawRating = item.learningRating;
    const learningRatings: LearningRating[] = ['again', 'growing', 'mastered'];
    if (rawRating !== undefined && !learningRatings.includes(rawRating as LearningRating)) {
      throw new Error(`第 ${index + 1} 次学习的掌握度无效。`);
    }
    const learningRating = rawRating as LearningRating | undefined;
    const hasReviewData = learningRating !== undefined || item.reviewIntervalDays !== undefined || item.nextReviewDate !== undefined;
    let reviewIntervalDays: number | undefined;
    let nextReviewDate: string | undefined;
    if (hasReviewData) {
      const interval = Number(item.reviewIntervalDays);
      if (
        mode !== 'learn' ||
        status !== 'completed' ||
        !learningRating ||
        !Number.isInteger(interval) ||
        interval < 1 ||
        interval > 90
      ) {
        throw new Error(`第 ${index + 1} 次学习的复习计划不完整。`);
      }
      reviewIntervalDays = interval;
      nextReviewDate = strictLocalDate(item.nextReviewDate, `第 ${index + 1} 次学习的复习日期`);
    }
    if (status === 'completed' && (!completedAt || skippedAt)) {
      throw new Error(`第 ${index + 1} 次已完成冒险的结算时间不一致。`);
    }
    if (status === 'skipped' && (!skippedAt || completedAt)) {
      throw new Error(`第 ${index + 1} 次已跳过冒险的结算时间不一致。`);
    }
    if (status === 'drawn' && (completedAt || skippedAt)) {
      throw new Error(`第 ${index + 1} 次未结算冒险不应包含结算时间。`);
    }
    if (completedAt && Date.parse(completedAt) < Date.parse(startedAt)) {
      throw new Error(`第 ${index + 1} 次冒险的完成时间早于开始时间。`);
    }
    if (skippedAt && Date.parse(skippedAt) < Date.parse(startedAt)) {
      throw new Error(`第 ${index + 1} 次冒险的跳过时间早于开始时间。`);
    }
    if (nextReviewDate && completedAt && nextReviewDate < completedAt.slice(0, 10)) {
      throw new Error(`第 ${index + 1} 次学习的复习日期早于完成日期。`);
    }
    return {
      id: strictIdentifier(item.id, `第 ${index + 1} 次冒险`, 120),
      cardId,
      card: snapshot,
      mode,
      matchReason: text(item.matchReason, '历史导入', 200),
      status,
      startedAt,
      ...(completedAt ? { completedAt } : {}),
      ...(skippedAt ? { skippedAt } : {}),
      ...(learningRating && reviewIntervalDays && nextReviewDate
        ? { learningRating, reviewIntervalDays, nextReviewDate }
        : {}),
    };
  });

  const shop = strictArray(source.shop, '现实奖励列表', 300).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const itemId = strictIdentifier(item.id, `第 ${index + 1} 个现实奖励`, 120);
    const legacyCategory = ({ reward_book: 'growth', reward_trip: 'experience', reward_drink: 'treat' } as const)[
      itemId as 'reward_book' | 'reward_trip' | 'reward_drink'
    ] ?? 'treat';
    return {
      id: itemId,
      title: text(item.title, '未命名奖励', 120),
      description: text(item.description, '', 400),
      cost: clampInt(item.cost, 1, 100000, 30),
      category: oneOf<RewardCategory>(item.category, ['rest', 'experience', 'growth', 'treat'], legacyCategory),
      accent: /^#[0-9a-f]{6}$/i.test(String(item.accent)) ? String(item.accent) : '#ffdc8a',
      active: item.active !== false,
      createdAt: strictIso(item.createdAt, `第 ${index + 1} 个现实奖励的创建时间`),
    };
  });

  const redemptions = strictArray(source.redemptions, '兑换记录', 3000).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const statuses = ['pending', 'used', 'cancelled'] as const;
    if (!statuses.includes(item.status as (typeof statuses)[number])) {
      throw new Error(`第 ${index + 1} 次兑换的状态无效。`);
    }
    const status = item.status as (typeof statuses)[number];
    const createdAt = strictIso(item.createdAt, `第 ${index + 1} 次兑换的创建时间`);
    const usedAt = item.usedAt === undefined
      ? undefined
      : strictIso(item.usedAt, `第 ${index + 1} 次兑换的领取时间`);
    const cancelledAt = item.cancelledAt === undefined
      ? undefined
      : strictIso(item.cancelledAt, `第 ${index + 1} 次兑换的取消时间`);
    if (status === 'pending' && (usedAt || cancelledAt)) throw new Error(`第 ${index + 1} 次待领取兑换包含结算时间。`);
    if (status === 'used' && (!usedAt || cancelledAt)) throw new Error(`第 ${index + 1} 次已领取兑换的结算时间不一致。`);
    if (status === 'cancelled' && (!cancelledAt || usedAt)) throw new Error(`第 ${index + 1} 次已取消兑换的结算时间不一致。`);
    if (usedAt && Date.parse(usedAt) < Date.parse(createdAt)) throw new Error(`第 ${index + 1} 次兑换的领取时间早于创建时间。`);
    if (cancelledAt && Date.parse(cancelledAt) < Date.parse(createdAt)) throw new Error(`第 ${index + 1} 次兑换的取消时间早于创建时间。`);
    return {
      id: strictIdentifier(item.id, `第 ${index + 1} 次兑换`, 120),
      itemId: text(item.itemId, '', 120),
      itemTitle: text(item.itemTitle, '旧奖励', 120),
      itemDescription: text(item.itemDescription, '', 400),
      cost: clampInt(item.cost, 1, 100000, 1),
      status,
      createdAt,
      ...(usedAt ? { usedAt } : {}),
      ...(cancelledAt ? { cancelledAt } : {}),
    };
  });

  const journals = strictArray(source.journals, '复盘记录', 2000).map((entry) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    return {
      localDate: strictLocalDate(item.localDate, '复盘日期'),
      title: text(item.title, '', 120),
      note: text(item.note, '', 3000),
      tomorrowSeed: text(item.tomorrowSeed, '', 240),
      mood: clampInt(item.mood, 1, 5, 3),
    };
  });

  const achievementIds = new Set(ACHIEVEMENTS.map((achievement) => achievement.id));
  const achievementUnlocks = strictArray(
    sourceSchema < 3 ? [] : source.achievementUnlocks,
    '成就解锁记录',
    ACHIEVEMENTS.length,
  ).map((entry, index) => {
    const item = (entry ?? {}) as Record<string, unknown>;
    const achievementId = strictIdentifier(item.achievementId, `第 ${index + 1} 条成就记录`, 120);
    if (!achievementIds.has(achievementId)) throw new Error(`第 ${index + 1} 条成就记录包含未知成就：${achievementId}`);
    const unlockedAt = strictIso(item.unlockedAt, `成就“${achievementId}”的解锁时间`);
    const rewardXp = Number(item.rewardXp);
    const rewardCoins = Number(item.rewardCoins);
    if (!Number.isInteger(rewardXp) || rewardXp < 0 || rewardXp > 100000) {
      throw new Error(`成就“${achievementId}”的 XP 奖励快照无效。`);
    }
    if (!Number.isInteger(rewardCoins) || rewardCoins < 0 || rewardCoins > 100000) {
      throw new Error(`成就“${achievementId}”的金币奖励快照无效。`);
    }
    if (rewardXp === 0 && rewardCoins === 0) throw new Error(`成就“${achievementId}”的奖励快照为空。`);
    const claimedAt = item.claimedAt === undefined
      ? undefined
      : strictIso(item.claimedAt, `成就“${achievementId}”的领取时间`);
    if (claimedAt && Date.parse(claimedAt) < Date.parse(unlockedAt)) {
      throw new Error(`成就“${achievementId}”的领取时间早于解锁时间。`);
    }
    return { achievementId, unlockedAt, rewardXp, rewardCoins, ...(claimedAt ? { claimedAt } : {}) };
  });

  assertUnique(tasks, (item) => item.id, '任务 ID');
  assertUnique(ledger, (item) => item.id, '账本 ID');
  assertUnique(decks, (item) => item.id, '卡组 ID');
  assertUnique(cards, (item) => item.id, '卡牌 ID');
  assertUnique(runs, (item) => item.id, '冒险记录 ID');
  assertUnique(shop, (item) => item.id, '现实奖励 ID');
  assertUnique(redemptions, (item) => item.id, '兑换 ID');
  assertUnique(journals, (item) => item.localDate, '复盘日期');
  assertUnique(achievementUnlocks, (item) => item.achievementId, '成就 ID');
  validateLedgerIntegrity(ledger);
  validateLedgerRelationships(ledger, tasks, runs, redemptions, achievementUnlocks);
  validateLedgerBalances(ledger);

  const normalized: AppState = {
    format: 'lifequest-backup',
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    updatedAt: strictIso(source.updatedAt, '备份更新时间'),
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
    achievementUnlocks,
    shop,
    redemptions,
    journals,
  };
  return syncAchievements(normalized, now).state;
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
  const candidateDate = String(raw.date ?? '');
  const legacyDate = LOCAL_DATE_PATTERN.test(candidateDate) && localDate(parseLocalDate(candidateDate)) === candidateDate
    ? candidateDate
    : localDate(now);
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
      category: 'treat' as const,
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
      createdAt: task.checkIns.at(-1) ?? stamp,
      localDate: legacyDate,
    }));
  const rewardedXp = completedTaskRewards.reduce((sum, entry) => sum + entry.xpDelta, 0);
  const rewardedCoins = completedTaskRewards.reduce((sum, entry) => sum + entry.coinDelta, 0);
  const calibrationAt = new Date(Math.max(
    Date.parse(stamp),
    ...completedTaskRewards.map((entry) => Date.parse(entry.createdAt)),
  )).toISOString();
  state.ledger = [
    ...completedTaskRewards,
    {
      id: id('legacy_balance'),
      sourceKey: 'legacy:opening-balance',
      kind: 'legacy',
      xpDelta: clampInt(raw.xp, 0, 1_000_000, 0) - rewardedXp,
      coinDelta: clampInt(raw.gold, 0, 1_000_000, 0) - rewardedCoins,
      note: '旧版期初余额校准',
      createdAt: calibrationAt,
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
  return syncAchievements(state, now).state;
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

  const parsed = JSON.parse(rawText) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('导入文件的顶层必须是对象。');
  }
  const raw = parsed as Record<string, unknown>;
  if (raw.format === 'lifequest-backup') {
    const state = normalizeState(raw, now);
    return {
      kind: 'backup',
      state,
      summary: `完整备份：${state.tasks.length} 个任务、${state.cards.length} 张卡、${state.redemptions.length} 次兑换`,
    };
  }

  if (raw.format === 'lifequest-deck') {
    if (raw.schemaVersion !== 1) throw new Error('这个卡组的结构版本不受支持。');
    const rawDecks = strictArray(raw.decks, '卡组定义', 100);
    const rawCards = strictArray(raw.cards, '卡组中的卡牌', 5000);
    if (rawDecks.length !== 1) throw new Error('一个卡组文件必须且只能包含一个卡组。');
    if (!rawCards.length) throw new Error('卡组中没有可用卡牌。');
    const deckRaw = (rawDecks[0] ?? {}) as Record<string, unknown>;
    const oldDeckId = strictIdentifier(deckRaw.id, '导入卡组', 120);
    if (typeof deckRaw.name !== 'string' || !deckRaw.name.trim() || deckRaw.name.trim().length > 100) {
      throw new Error('导入卡组缺少有效名称。');
    }
    if (deckRaw.description !== undefined && (typeof deckRaw.description !== 'string' || deckRaw.description.length > 300)) {
      throw new Error('导入卡组的说明无效。');
    }
    if (deckRaw.accent !== undefined && !/^#[0-9a-f]{6}$/i.test(String(deckRaw.accent))) {
      throw new Error('导入卡组的颜色无效。');
    }
    const deckId = id('deck');
    const deck: Deck = {
      id: deckId,
      name: deckRaw.name.trim(),
      description: typeof deckRaw.description === 'string' ? deckRaw.description.trim() : '',
      accent: /^#[0-9a-f]{6}$/i.test(String(deckRaw.accent)) ? String(deckRaw.accent) : '#6d5ee8',
      builtin: false,
      enabled: true,
    };
    if (rawCards.some((entry) => (entry as Record<string, unknown>).deckId !== oldDeckId)) {
      throw new Error('卡组文件中存在引用其他卡组的卡牌。');
    }
    const incomingIds = new Set<string>();
    const cardKeys = new Set(['id', 'deckId', 'title', 'instruction', 'minutes', 'energy', 'context', 'category', 'xp', 'coins', 'tags', 'noPhone']);
    const cards = rawCards
      .map((entry, index) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          throw new Error(`第 ${index + 1} 张卡牌不是有效对象。`);
        }
        const item = (entry ?? {}) as Record<string, unknown>;
        const incomingId = strictIdentifier(item.id, `第 ${index + 1} 张卡牌`, 120);
        if (incomingIds.has(incomingId)) throw new Error(`卡牌 ID 存在重复值：${incomingId}`);
        incomingIds.add(incomingId);
        const extraKey = Object.keys(item).find((key) => !cardKeys.has(key));
        if (extraKey) throw new Error(`第 ${index + 1} 张卡牌包含未知字段：${extraKey}`);
        const requiredText = (value: unknown, label: string, max: number) => {
          if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
            throw new Error(`${label}无效。`);
          }
          return value.trim();
        };
        const requiredInt = (value: unknown, label: string, min: number, max: number) => {
          if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
            throw new Error(`${label}无效。`);
          }
          return value;
        };
        const energies: Energy[] = ['low', 'medium', 'high', 'any'];
        const contexts: AdventureContext[] = ['any', 'home', 'desk', 'outdoors'];
        if (!energies.includes(item.energy as Energy)) throw new Error(`第 ${index + 1} 张卡牌的精力要求无效。`);
        if (!contexts.includes(item.context as AdventureContext)) throw new Error(`第 ${index + 1} 张卡牌的场景要求无效。`);
        if (typeof item.noPhone !== 'boolean') throw new Error(`第 ${index + 1} 张卡牌的离屏设置无效。`);
        const tags = strictArray(item.tags, `第 ${index + 1} 张卡牌的标签`, 20).map((tag) => {
          if (typeof tag !== 'string' || tag.length > 40) throw new Error(`第 ${index + 1} 张卡牌包含无效标签。`);
          return tag;
        });
        return {
          id: id(`card_${index}`),
          deckId,
          title: requiredText(item.title, `第 ${index + 1} 张卡牌的标题`, 120),
          instruction: requiredText(item.instruction, `第 ${index + 1} 张卡牌的行动说明`, 800),
          minutes: requiredInt(item.minutes, `第 ${index + 1} 张卡牌的时长`, 1, 240),
          energy: item.energy as Energy,
          context: item.context as AdventureContext,
          category: requiredText(item.category, `第 ${index + 1} 张卡牌的分类`, 60),
          xp: requiredInt(item.xp, `第 ${index + 1} 张卡牌的 XP`, 1, 200),
          coins: requiredInt(item.coins, `第 ${index + 1} 张卡牌的金币`, 0, 50),
          tags,
          noPhone: item.noPhone,
        };
      });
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
