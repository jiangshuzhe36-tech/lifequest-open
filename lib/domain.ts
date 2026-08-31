import type {
  AdventureCard,
  AdventureContext,
  AdventureRun,
  AppState,
  AchievementTier,
  Balance,
  Energy,
  LedgerEntry,
  LearningRating,
  LevelProgress,
  Task,
} from './types';

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  icon: string;
  category: 'action' | 'adventure' | 'learning' | 'reflection' | 'reward';
  tier: AchievementTier;
  target: number;
  xp: number;
  coins: number;
  progress: (state: AppState, reference: string) => number;
}

function activeActionRewards(ledger: LedgerEntry[], reference?: string) {
  const reversed = validReversedRewardIds(ledger);
  return ledger.filter(
    (entry) =>
      ['task_reward', 'adventure_reward'].includes(entry.kind) &&
      entry.xpDelta > 0 &&
      (!reference || entry.localDate <= reference) &&
      !reversed.has(entry.id),
  );
}

function meaningfulJournalCount(state: AppState, reference: string) {
  return state.journals.filter((entry) =>
    entry.localDate <= reference &&
    [entry.title, entry.note, entry.tomorrowSeed].some((value) => value.trim().length > 0),
  ).length;
}

function activeCompletedRuns(state: AppState, reference?: string) {
  const rewardedRunIds = new Set(
    activeActionRewards(state.ledger, reference)
      .filter((entry) => entry.kind === 'adventure_reward' && entry.sourceKey.startsWith('adventure:'))
      .map((entry) => entry.sourceKey.slice('adventure:'.length)),
  );
  return state.adventureRuns.filter((run) => run.status === 'completed' && rewardedRunIds.has(run.id));
}

function currentMasteryCount(state: AppState, reference: string) {
  return [...learningProgressMap(activeCompletedRuns(state, reference), reference).values()]
    .filter((progress) => progress.rating === 'mastered').length;
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  { id: 'first_action', title: '第一束火花', description: '完成第 1 次任务或微冒险', icon: '✦', category: 'action', tier: 'bronze', target: 1, xp: 15, coins: 3, progress: (state, reference) => activeActionRewards(state.ledger, reference).length },
  { id: 'actions_10', title: '渐入佳境', description: '累计完成 10 次行动', icon: '↗', category: 'action', tier: 'silver', target: 10, xp: 40, coins: 8, progress: (state, reference) => activeActionRewards(state.ledger, reference).length },
  { id: 'actions_50', title: '行动者之路', description: '累计完成 50 次行动', icon: '◆', category: 'action', tier: 'gold', target: 50, xp: 100, coins: 20, progress: (state, reference) => activeActionRewards(state.ledger, reference).length },
  { id: 'active_days_14', title: '留下足迹', description: '在 14 个不同日期完成行动', icon: '◷', category: 'action', tier: 'silver', target: 14, xp: 60, coins: 12, progress: (state, reference) => new Set(activeActionRewards(state.ledger).filter((entry) => entry.localDate <= reference).map((entry) => entry.localDate)).size },
  { id: 'adventures_5', title: '现实侦察员', description: '完成 5 次微冒险', icon: '◇', category: 'adventure', tier: 'bronze', target: 5, xp: 20, coins: 4, progress: (state, reference) => activeCompletedRuns(state, reference).length },
  { id: 'adventures_25', title: '世界开拓者', description: '完成 25 次微冒险', icon: '⬡', category: 'adventure', tier: 'gold', target: 25, xp: 75, coins: 15, progress: (state, reference) => activeCompletedRuns(state, reference).length },
  { id: 'escapes_5', title: '破沼泽', description: '完成 5 次离屏逃脱', icon: '↯', category: 'adventure', tier: 'bronze', target: 5, xp: 25, coins: 5, progress: (state, reference) => activeCompletedRuns(state, reference).filter((run) => run.mode === 'escape').length },
  { id: 'escapes_20', title: '注意力守门人', description: '完成 20 次离屏逃脱', icon: '◎', category: 'adventure', tier: 'silver', target: 20, xp: 70, coins: 14, progress: (state, reference) => activeCompletedRuns(state, reference).filter((run) => run.mode === 'escape').length },
  { id: 'reviews_5', title: '学习有回声', description: '完成并评价 5 次学习卡', icon: '▤', category: 'learning', tier: 'bronze', target: 5, xp: 25, coins: 5, progress: (state, reference) => activeCompletedRuns(state, reference).filter((run) => run.mode === 'learn' && run.learningRating).length },
  { id: 'mastery_10', title: '知识星图', description: '让 10 张学习卡达到掌握', icon: '✺', category: 'learning', tier: 'gold', target: 10, xp: 90, coins: 18, progress: (state, reference) => currentMasteryCount(state, reference) },
  { id: 'journals_7', title: '给明天留灯', description: '写下 7 天有内容的复盘', icon: '☰', category: 'reflection', tier: 'silver', target: 7, xp: 35, coins: 7, progress: (state, reference) => meaningfulJournalCount(state, reference) },
  { id: 'rewards_used_3', title: '把奖励带回现实', description: '实际领取 3 份奖励', icon: '⌁', category: 'reward', tier: 'bronze', target: 3, xp: 30, coins: 6, progress: (state, reference) => state.redemptions.filter((entry) => entry.status === 'used' && entry.usedAt && localDate(entry.usedAt) <= reference).length },
];

export const clampInt = (value: unknown, min: number, max: number, fallback = min) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
};

export function id(prefix = 'id') {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}_${random}`;
}

export function localDate(value: Date | string = new Date()) {
  const date = typeof value === 'string' ? new Date(value) : value;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function weekStart(dateString = localDate()) {
  const date = parseLocalDate(dateString);
  const day = date.getDay();
  const distance = (day + 6) % 7;
  date.setDate(date.getDate() - distance);
  return localDate(date);
}

export function dateWithinWeek(dateString: string, reference = localDate()) {
  const start = parseLocalDate(weekStart(reference));
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const target = parseLocalDate(dateString);
  return target >= start && target < end;
}

export function periodKey(task: Task, reference = localDate()) {
  if (task.cadence === 'once') return 'once';
  if (task.cadence === 'weekly') return weekStart(reference);
  return reference;
}

export function taskProgress(task: Task, reference = localDate()) {
  if (task.cadence === 'once') return Math.min(task.target, task.checkIns.length);
  return task.checkIns.filter((timestamp) => {
    const day = localDate(timestamp);
    return task.cadence === 'daily' ? day === reference : dateWithinWeek(day, reference);
  }).length;
}

export function taskComplete(task: Task, reference = localDate()) {
  return taskProgress(task, reference) >= task.target;
}

export function taskStructureLocked(task: Task, ledger: LedgerEntry[]) {
  return (
    task.checkIns.length > 0 ||
    ledger.some((entry) => entry.sourceKey.startsWith(`task:${task.id}:`))
  );
}

function validReversedRewardIds(ledger: LedgerEntry[]) {
  const rewards = new Map(
    ledger
      .filter((entry) => ['task_reward', 'adventure_reward'].includes(entry.kind))
      .map((entry) => [entry.id, entry]),
  );
  const reversed = new Set<string>();
  for (const entry of ledger) {
    if (entry.kind !== 'reversal' || !entry.reversesId || reversed.has(entry.reversesId)) continue;
    const reward = rewards.get(entry.reversesId);
    if (
      reward &&
      reward.sourceKey === entry.sourceKey &&
      entry.xpDelta === -reward.xpDelta &&
      entry.coinDelta === -reward.coinDelta
    ) {
      reversed.add(reward.id);
    }
  }
  return reversed;
}

export function sourceActive(ledger: LedgerEntry[], sourceKey: string) {
  const reversed = validReversedRewardIds(ledger);
  return ledger.some(
    (entry) =>
      entry.sourceKey === sourceKey &&
      ['task_reward', 'adventure_reward'].includes(entry.kind) &&
      !reversed.has(entry.id),
  );
}

export function balance(ledger: LedgerEntry[]): Balance {
  const raw = ledger.reduce(
    (result, entry) => ({
      xp: result.xp + entry.xpDelta,
      coins: result.coins + entry.coinDelta,
    }),
    { xp: 0, coins: 0 },
  );
  return { xp: Math.max(0, raw.xp), coins: Math.max(0, raw.coins) };
}

export function levelProgress(totalXp: number): LevelProgress {
  let level = 1;
  let remaining = Math.max(0, Math.floor(totalXp));
  let needed = 100;

  while (remaining >= needed) {
    remaining -= needed;
    level += 1;
    needed = 100 + 25 * (level - 1);
  }

  return {
    level,
    current: remaining,
    needed,
    percent: Math.min(100, Math.round((remaining / needed) * 100)),
  };
}

export interface AchievementView extends AchievementDefinition {
  value: number;
  percent: number;
  unlockedAt?: string;
  claimedAt?: string;
  status: 'locked' | 'ready' | 'claimed';
}

export function achievementViews(state: AppState, reference = localDate()): AchievementView[] {
  const unlocks = new Map(state.achievementUnlocks.map((entry) => [entry.achievementId, entry]));
  return ACHIEVEMENTS.map((achievement) => {
    const unlock = unlocks.get(achievement.id);
    const rawValue = Math.max(0, Math.floor(achievement.progress(state, reference)));
    const value = unlock ? Math.max(achievement.target, rawValue) : rawValue;
    return {
      ...achievement,
      xp: unlock?.rewardXp ?? achievement.xp,
      coins: unlock?.rewardCoins ?? achievement.coins,
      value,
      percent: Math.min(100, Math.round((value / achievement.target) * 100)),
      ...(unlock?.unlockedAt ? { unlockedAt: unlock.unlockedAt } : {}),
      ...(unlock?.claimedAt ? { claimedAt: unlock.claimedAt } : {}),
      status: unlock?.claimedAt ? 'claimed' : unlock ? 'ready' : 'locked',
    };
  });
}

export function syncAchievements(input: AppState, now = new Date()) {
  const existing = new Set(input.achievementUnlocks.map((entry) => entry.achievementId));
  const unlocked = achievementViews(input, localDate(now))
    .filter((achievement) => !existing.has(achievement.id) && achievement.value >= achievement.target);
  if (!unlocked.length) return { state: input, unlocked };
  const unlockedAt = now.toISOString();
  return {
    state: {
      ...input,
      updatedAt: revisionAt(input, now),
      achievementUnlocks: [
        ...unlocked.map((achievement) => ({
          achievementId: achievement.id,
          unlockedAt,
          rewardXp: achievement.xp,
          rewardCoins: achievement.coins,
        })),
        ...input.achievementUnlocks,
      ],
    },
    unlocked,
  };
}

export function claimAchievement(input: AppState, achievementId: string, now = new Date()): Transition {
  const achievement = ACHIEVEMENTS.find((entry) => entry.id === achievementId);
  const unlock = input.achievementUnlocks.find((entry) => entry.achievementId === achievementId);
  if (!achievement || !unlock) {
    return { state: input, message: '这个成就还没有解锁', error: 'locked' };
  }
  if (unlock.claimedAt || input.ledger.some((entry) => entry.kind === 'achievement_reward' && entry.sourceKey === `achievement:${achievementId}`)) {
    return { state: input, message: '这个成就奖励已经领取过了', error: 'settled' };
  }
  const claimedAt = notBefore(now, unlock.unlockedAt);
  return {
    state: {
      ...input,
      updatedAt: revisionAt(input, claimedAt),
      achievementUnlocks: input.achievementUnlocks.map((entry) =>
        entry.achievementId === achievementId ? { ...entry, claimedAt: claimedAt.toISOString() } : entry,
      ),
      ledger: [
        ledgerEntry(
          `achievement:${achievementId}`,
          'achievement_reward',
          unlock.rewardXp,
          unlock.rewardCoins,
          `领取成就：${achievement.title}`,
          claimedAt,
        ),
        ...input.ledger,
      ],
    },
    message: `成就奖励：+${unlock.rewardXp} XP，+${unlock.rewardCoins} 金币`,
  };
}

export function redeemShopItem(input: AppState, itemId: string, now = new Date()): Transition {
  const item = input.shop.find((entry) => entry.id === itemId);
  if (!item || !item.active) {
    return { state: input, message: '这个奖励已下架或不存在', error: 'unavailable' };
  }
  const wallet = balance(input.ledger);
  if (wallet.coins < item.cost) {
    return { state: input, message: `还差 ${item.cost - wallet.coins} 金币`, error: 'insufficient_coins' };
  }
  const redeemedAt = notBefore(now, ...input.ledger.map((entry) => entry.createdAt));
  const redemptionId = id('redemption');
  return {
    state: {
      ...input,
      updatedAt: revisionAt(input, redeemedAt),
      ledger: [
        ledgerEntry(
          `redemption:${redemptionId}`,
          'redemption',
          0,
          -item.cost,
          `兑换奖励：${item.title}`,
          redeemedAt,
        ),
        ...input.ledger,
      ],
      redemptions: [
        {
          id: redemptionId,
          itemId: item.id,
          itemTitle: item.title,
          itemDescription: item.description,
          cost: item.cost,
          status: 'pending',
          createdAt: redeemedAt.toISOString(),
        },
        ...input.redemptions,
      ],
    },
    message: `已兑换“${item.title}”，记得真的去领取`,
  };
}

export function settleRedemption(
  input: AppState,
  redemptionId: string,
  action: 'use' | 'cancel',
  now = new Date(),
): Transition {
  const redemption = input.redemptions.find((entry) => entry.id === redemptionId);
  if (!redemption || redemption.status !== 'pending') {
    return { state: input, message: '这张奖励券已经结算过了', error: 'settled' };
  }
  const spend = input.ledger.find(
    (entry) => entry.kind === 'redemption' && entry.sourceKey === `redemption:${redemptionId}`,
  );
  if (!spend) return { state: input, message: '兑换扣款记录缺失，未进行结算', error: 'missing_spend' };
  const settledAt = notBefore(now, redemption.createdAt, spend.createdAt);
  if (action === 'use') {
    return {
      state: {
        ...input,
        updatedAt: revisionAt(input, settledAt),
        redemptions: input.redemptions.map((entry) =>
          entry.id === redemptionId ? { ...entry, status: 'used' as const, usedAt: settledAt.toISOString() } : entry,
        ),
      },
      message: '已标记为领取，愿这份奖励让生活更丰盈',
    };
  }
  return {
    state: {
      ...input,
      updatedAt: revisionAt(input, settledAt),
      ledger: [
        ledgerEntry(
          `refund:${redemptionId}`,
          'refund',
          0,
          redemption.cost,
          `取消兑换：${redemption.itemTitle}`,
          settledAt,
        ),
        ...input.ledger,
      ],
      redemptions: input.redemptions.map((entry) =>
        entry.id === redemptionId
          ? { ...entry, status: 'cancelled' as const, cancelledAt: settledAt.toISOString() }
          : entry,
      ),
    },
    message: '兑换已取消，金币已退回',
  };
}

function ledgerEntry(
  sourceKey: string,
  kind: LedgerEntry['kind'],
  xpDelta: number,
  coinDelta: number,
  note: string,
  now: Date,
  reversesId?: string,
): LedgerEntry {
  return {
    id: id('ledger'),
    sourceKey,
    kind,
    xpDelta,
    coinDelta,
    note,
    createdAt: now.toISOString(),
    localDate: localDate(now),
    ...(reversesId ? { reversesId } : {}),
  };
}

export type Transition = { state: AppState; message: string; error?: string };

function notBefore(now: Date, ...timestamps: Array<string | undefined>) {
  const floor = timestamps.reduce(
    (latest, timestamp) => Math.max(latest, timestamp ? Date.parse(timestamp) : Number.NEGATIVE_INFINITY),
    Number.NEGATIVE_INFINITY,
  );
  return new Date(Math.max(now.getTime(), floor));
}

function revisionAt(input: AppState, occurredAt: Date) {
  const previous = Date.parse(input.updatedAt);
  return new Date(Math.max(occurredAt.getTime(), Number.isFinite(previous) ? previous : 0)).toISOString();
}

export function toggleTask(input: AppState, taskId: string, now = new Date()): Transition {
  const task = input.tasks.find((item) => item.id === taskId);
  if (!task) return { state: input, message: '没有找到这个任务', error: 'missing' };

  const actedAt = now;
  const day = localDate(actedAt);
  const wasComplete = taskComplete(task, day);
  if (wasComplete) return undoTaskProgress(input, taskId, now);

  const key = `task:${task.id}:${periodKey(task, day)}`;
  const tasks = input.tasks.map((item) => ({ ...item, checkIns: [...item.checkIns] }));
  const nextTask = tasks.find((item) => item.id === taskId)!;
  const ledger = [...input.ledger];

  nextTask.checkIns.push(actedAt.toISOString());
  const progress = taskProgress(nextTask, day);
  if (progress >= nextTask.target && !sourceActive(ledger, key)) {
    ledger.unshift(
      ledgerEntry(key, 'task_reward', nextTask.xp, nextTask.coins, `完成任务：${nextTask.title}`, actedAt),
    );
    return {
      state: { ...input, tasks, ledger, updatedAt: revisionAt(input, actedAt) },
      message: `任务完成：+${nextTask.xp} XP，+${nextTask.coins} 金币`,
    };
  }
  return {
    state: { ...input, tasks, updatedAt: revisionAt(input, actedAt) },
    message: `进度 ${progress} / ${nextTask.target}`,
  };
}

export function undoTaskProgress(input: AppState, taskId: string, now = new Date()): Transition {
  const task = input.tasks.find((item) => item.id === taskId);
  if (!task) return { state: input, message: '没有找到这个任务', error: 'missing' };

  const actedAt = now;
  const day = localDate(actedAt);
  if (taskProgress(task, day) <= 0) {
    return { state: input, message: '当前周期还没有可撤销的进度', error: 'no_progress' };
  }

  const key = `task:${task.id}:${periodKey(task, day)}`;
  const tasks = input.tasks.map((item) => ({ ...item, checkIns: [...item.checkIns] }));
  const nextTask = tasks.find((item) => item.id === taskId)!;
  const ledger = [...input.ledger];
  const matching = nextTask.checkIns
    .map((timestamp, index) => ({ timestamp, index }))
    .filter(({ timestamp }) => {
      const checkInDay = localDate(timestamp);
      if (nextTask.cadence === 'once') return true;
      return nextTask.cadence === 'daily'
        ? checkInDay === day
        : dateWithinWeek(checkInDay, day);
    })
    .at(-1);
  if (matching) nextTask.checkIns.splice(matching.index, 1);

  const reversedRewardIds = validReversedRewardIds(ledger);
  const reward = ledger.find(
    (entry) =>
      entry.sourceKey === key &&
      entry.kind === 'task_reward' &&
      !reversedRewardIds.has(entry.id),
  );
  const shouldReverseReward = Boolean(reward && !taskComplete(nextTask, day));
  const settledAt = shouldReverseReward && reward
    ? notBefore(actedAt, reward.createdAt, ...ledger.map((entry) => entry.createdAt))
    : actedAt;
  if (shouldReverseReward && reward && balance(ledger).coins < reward.coinDelta) {
    return {
      state: input,
      message: '金币已经用于兑换，进度与奖励均未改变；请先取消未领取的奖励。',
      error: 'insufficient_coins',
    };
  }

  if (shouldReverseReward && reward) {
    ledger.unshift(
      ledgerEntry(
        key,
        'reversal',
        -reward.xpDelta,
        -reward.coinDelta,
        `撤销任务：${nextTask.title}`,
        settledAt,
        reward.id,
      ),
    );
  }

  return {
    state: { ...input, tasks, ledger, updatedAt: revisionAt(input, settledAt) },
    message: shouldReverseReward ? '已撤销一次进度与对应奖励' : '已撤销一次进度',
  };
}

export function completeAdventure(input: AppState, runId: string, now = new Date()): Transition {
  const run = input.adventureRuns.find((item) => item.id === runId);
  if (!run || run.status !== 'drawn') {
    return { state: input, message: '这张卡已经结算过了', error: 'settled' };
  }
  const key = `adventure:${run.id}`;
  if (sourceActive(input.ledger, key)) {
    return { state: input, message: '这张卡已经结算过了', error: 'settled' };
  }
  const settledAt = notBefore(now, run.startedAt);
  const adventureRuns = input.adventureRuns.map((item) =>
    item.id === runId ? { ...item, status: 'completed' as const, completedAt: settledAt.toISOString() } : item,
  );
  const ledger = [
    ledgerEntry(
      key,
      'adventure_reward',
      run.card.xp,
      run.card.coins,
      `完成微冒险：${run.card.title}`,
      settledAt,
    ),
    ...input.ledger,
  ];
  return {
    state: { ...input, adventureRuns, ledger, updatedAt: revisionAt(input, settledAt) },
    message: `微冒险完成：+${run.card.xp} XP，+${run.card.coins} 金币`,
  };
}

export function skipAdventure(input: AppState, runId: string, now = new Date()): Transition {
  const run = input.adventureRuns.find((item) => item.id === runId);
  if (!run || run.status !== 'drawn') {
    return { state: input, message: '这张卡已经结算过了', error: 'settled' };
  }
  const settledAt = notBefore(now, run.startedAt);
  const adventureRuns = input.adventureRuns.map((item) =>
    item.id === runId && item.status === 'drawn'
      ? { ...item, status: 'skipped' as const, skippedAt: settledAt.toISOString() }
      : item,
  );
  return {
    state: { ...input, adventureRuns, updatedAt: revisionAt(input, settledAt) },
    message: '已跳过，没有惩罚。换一张更适合此刻的卡吧。',
  };
}

export interface LearningProgress {
  cardId: string;
  rating: LearningRating;
  intervalDays: number;
  nextReviewDate?: string;
  lastReviewedAt: string;
  due: boolean;
}

export function learningProgressMap(runs: AdventureRun[], reference = localDate()) {
  const latest = new Map<string, AdventureRun>();
  for (const run of runs) {
    if (run.mode !== 'learn' || run.status !== 'completed' || !run.learningRating) continue;
    const existing = latest.get(run.cardId);
    const runTime = Date.parse(run.completedAt ?? run.startedAt);
    const existingTime = existing ? Date.parse(existing.completedAt ?? existing.startedAt) : Number.NEGATIVE_INFINITY;
    if (!existing || runTime > existingTime) latest.set(run.cardId, run);
  }

  const progress = new Map<string, LearningProgress>();
  for (const [cardId, run] of latest) {
    progress.set(cardId, {
      cardId,
      rating: run.learningRating!,
      intervalDays: run.reviewIntervalDays ?? 1,
      nextReviewDate: run.nextReviewDate,
      lastReviewedAt: run.completedAt ?? run.startedAt,
      due: !run.nextReviewDate || run.nextReviewDate <= reference,
    });
  }
  return progress;
}

export function learningProgress(state: AppState, cardId: string, reference = localDate()) {
  return learningProgressMap(state.adventureRuns, reference).get(cardId) ?? null;
}

export function dueLearningCount(state: AppState, reference = localDate(), deckId = 'all') {
  const enabledDecks = new Set(state.decks.filter((deck) => deck.enabled).map((deck) => deck.id));
  const progress = learningProgressMap(state.adventureRuns, reference);
  return state.cards.filter(
    (card) =>
      card.deckId !== 'deck_escape' &&
      enabledDecks.has(card.deckId) &&
      (deckId === 'all' || card.deckId === deckId) &&
      progress.get(card.id)?.due,
  ).length;
}

export function learningRatingLabel(rating: LearningRating) {
  return ({ again: '还要练', growing: '有点会', mastered: '掌握了' })[rating];
}

export function rateLearningRun(
  input: AppState,
  runId: string,
  rating: LearningRating,
  now = new Date(),
): Transition {
  const run = input.adventureRuns.find((item) => item.id === runId);
  if (!run || run.mode !== 'learn' || run.status !== 'completed') {
    return { state: input, message: '只有已完成的学习卡可以记录掌握度', error: 'not_rateable' };
  }
  if (run.learningRating) {
    return { state: input, message: '这次学习已经记录过掌握度', error: 'settled' };
  }

  const reviewedAt = notBefore(now, run.completedAt, run.startedAt);

  const previous = learningProgressMap(
    input.adventureRuns.filter((item) => item.id !== runId),
    localDate(reviewedAt),
  ).get(run.cardId);
  const previousInterval = previous?.intervalDays ?? 0;
  const intervalDays = rating === 'again'
    ? 1
    : rating === 'growing'
      ? Math.min(90, Math.max(3, Math.round(previousInterval * 1.8)))
      : Math.min(90, Math.max(7, Math.round(previousInterval * 2.5)));
  const reviewDate = parseLocalDate(localDate(reviewedAt));
  reviewDate.setDate(reviewDate.getDate() + intervalDays);
  const nextReviewDate = localDate(reviewDate);
  const adventureRuns = input.adventureRuns.map((item) =>
    item.id === runId
      ? { ...item, learningRating: rating, reviewIntervalDays: intervalDays, nextReviewDate }
      : item,
  );

  return {
    state: { ...input, adventureRuns, updatedAt: revisionAt(input, reviewedAt) },
    message: `${learningRatingLabel(rating)} · 已安排 ${intervalDays} 天后复习`,
  };
}

export interface MatchOptions {
  minutes: number;
  energy: Energy;
  context: AdventureContext;
  deckId: string;
  mode: AdventureRun['mode'];
  reference?: string;
}

export function matchAdventure(state: AppState, options: MatchOptions, rng = Math.random) {
  const reference = options.reference ?? localDate();
  const enabledDecks = new Set(state.decks.filter((deck) => deck.enabled).map((deck) => deck.id));
  const recent = state.adventureRuns.slice(0, 3).map((run) => run.cardId);
  const learningByCard = learningProgressMap(state.adventureRuns, reference);
  const scoreCard = (card: AdventureCard) => {
    let score = 0;
    score += Math.max(0, 35 - Math.abs(options.minutes - card.minutes) * 4);
    if (card.energy === 'any' || options.energy === 'any' || card.energy === options.energy) score += 15;
    if (card.context === 'any' || options.context === 'any' || card.context === options.context) score += 15;
    if (!recent.includes(card.id)) score += 10;
    if (options.mode === 'escape' && card.noPhone) score += 25;
    if (options.mode === 'learn') {
      if (['编程', '音乐', '化学', '学习'].includes(card.category)) score += 25;
      const progress = learningByCard.get(card.id);
      if (progress?.due) score += 60;
      else if (!progress) score += 20;
      else score -= 20;
    }
    return score;
  };

  const eligible = state.cards.filter(
    (card) =>
      enabledDecks.has(card.deckId) &&
      (options.deckId === 'all' || card.deckId === options.deckId) &&
      (options.mode !== 'escape' || card.noPhone) &&
      (options.mode !== 'learn' || card.deckId !== 'deck_escape'),
  );
  let candidates = eligible.filter((card) => card.minutes <= options.minutes);
  if (options.mode === 'learn') {
    const dueCandidates = eligible.filter((card) => learningByCard.get(card.id)?.due);
    const unseenCandidates = eligible.filter((card) => !learningByCard.has(card.id));
    if (dueCandidates.length) {
      candidates = dueCandidates;
    } else {
      candidates = unseenCandidates.filter((card) => card.minutes <= options.minutes);
      if (!candidates.length) candidates = unseenCandidates;
    }
  } else if (!candidates.length) {
    candidates = eligible;
  }
  if (!candidates.length) return null;
  const ranked = candidates
    .map((card) => ({ card, score: scoreCard(card) }))
    .sort((a, b) => b.score - a.score);
  const shortlist = ranked.slice(0, Math.min(5, ranked.length));
  const chosen = shortlist[Math.floor(rng() * Math.min(3, shortlist.length))] ?? shortlist[0];
  const chosenLearning = options.mode === 'learn' ? learningByCard.get(chosen.card.id) : undefined;
  const overdueDays = chosenLearning?.nextReviewDate
    ? Math.max(
        0,
        Math.round(
          (parseLocalDate(reference).getTime() - parseLocalDate(chosenLearning.nextReviewDate).getTime()) /
            86_400_000,
        ),
      )
    : 0;
  const reason = [
    options.mode === 'learn'
      ? chosenLearning?.due
        ? overdueDays > 0
          ? `逾期 ${overdueDays} 天`
          : '今日到期'
        : chosenLearning?.nextReviewDate
          ? `计划 ${chosenLearning.nextReviewDate} 复习`
          : '新学习卡'
      : '',
    chosen.card.minutes <= options.minutes ? `${chosen.card.minutes} 分钟内` : '最接近你的时间',
    chosen.card.energy === 'any' ? '任意精力' : `${energyLabel(chosen.card.energy)}精力`,
    chosen.card.context === 'any' ? '地点不限' : contextLabel(chosen.card.context),
  ].filter(Boolean).join(' · ');
  return { card: chosen.card, reason };
}

export function energyLabel(energy: Energy) {
  return ({ low: '低', medium: '中', high: '高', any: '任意' })[energy];
}

export function contextLabel(context: AdventureContext) {
  return ({ any: '地点不限', home: '在家', desk: '桌边', outdoors: '户外' })[context];
}

export function createRun(card: AdventureCard, reason: string, mode: AdventureRun['mode'], now = new Date()): AdventureRun {
  return {
    id: id('run'),
    cardId: card.id,
    card: { ...card, tags: [...card.tags] },
    mode,
    matchReason: reason,
    status: 'drawn',
    startedAt: now.toISOString(),
  };
}

export function streak(ledger: LedgerEntry[], reference = localDate()) {
  const reversedRewardIds = validReversedRewardIds(ledger);
  const activeDays = new Set(
    ledger
      .filter(
        (entry) =>
          entry.xpDelta > 0 &&
          ['task_reward', 'adventure_reward'].includes(entry.kind) &&
          !reversedRewardIds.has(entry.id),
      )
      .map((entry) => entry.localDate),
  );
  const cursor = parseLocalDate(reference);
  if (!activeDays.has(localDate(cursor))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (activeDays.has(localDate(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

export function lastDays(count: number, reference = localDate()) {
  const end = parseLocalDate(reference);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(end);
    date.setDate(date.getDate() - (count - index - 1));
    return localDate(date);
  });
}

export function dayXp(ledger: LedgerEntry[], day: string) {
  return activeActionRewards(ledger)
    .filter((entry) => entry.localDate === day)
    .reduce((sum, entry) => sum + entry.xpDelta, 0) +
    ledger
      .filter((entry) => entry.kind === 'achievement_reward' && entry.localDate === day)
      .reduce((sum, entry) => sum + entry.xpDelta, 0);
}

export interface GrowthDay {
  date: string;
  taskXp: number;
  adventureXp: number;
  bonusXp: number;
  totalXp: number;
  actions: number;
  cumulativeXp: number;
}

export interface GrowthSnapshot {
  days: GrowthDay[];
  windowDays: number;
  earnedXp: number;
  previousXp: number;
  xpDelta: number;
  actionCount: number;
  previousActionCount: number;
  activeDays: number;
  taskXp: number;
  adventureXp: number;
  bonusXp: number;
  maxDayXp: number;
  bestDay?: GrowthDay;
}

function lastingRewardsByDate(state: AppState) {
  return activeActionRewards(state.ledger);
}

function periodGrowth(state: AppState, dates: string[]) {
  const dateSet = new Set(dates);
  const rewards = lastingRewardsByDate(state).filter((entry) => dateSet.has(entry.localDate));
  const bonuses = state.ledger.filter(
    (entry) => entry.kind === 'achievement_reward' && entry.xpDelta > 0 && dateSet.has(entry.localDate),
  );
  return {
    xp: rewards.reduce((sum, entry) => sum + entry.xpDelta, 0) + bonuses.reduce((sum, entry) => sum + entry.xpDelta, 0),
    actions: rewards.length,
  };
}

export function growthSnapshot(state: AppState, windowDays = 28, reference = localDate()): GrowthSnapshot {
  const safeWindow = clampInt(windowDays, 1, 90, 28);
  const dates = lastDays(safeWindow, reference);
  const previousEnd = parseLocalDate(dates[0]);
  previousEnd.setDate(previousEnd.getDate() - 1);
  const previousDates = lastDays(safeWindow, localDate(previousEnd));
  const reversed = validReversedRewardIds(state.ledger);
  const lastingRewards = state.ledger.filter(
    (entry) =>
      ['task_reward', 'adventure_reward'].includes(entry.kind) &&
      entry.xpDelta > 0 &&
      !reversed.has(entry.id),
  );
  const byDate = new Map<string, LedgerEntry[]>();
  for (const entry of state.ledger) {
    byDate.set(entry.localDate, [...(byDate.get(entry.localDate) ?? []), entry]);
  }
  const lastingByDate = new Map<string, LedgerEntry[]>();
  for (const entry of lastingRewards) {
    lastingByDate.set(entry.localDate, [...(lastingByDate.get(entry.localDate) ?? []), entry]);
  }

  const lastingEntries = [
    ...lastingRewards,
    ...state.ledger.filter((entry) => entry.kind === 'achievement_reward' && entry.xpDelta > 0),
  ];
  let rawCumulativeXp =
    state.ledger
      .filter((entry) => entry.kind === 'legacy' && entry.localDate <= reference)
      .reduce((sum, entry) => sum + entry.xpDelta, 0) +
    lastingEntries
      .filter((entry) => entry.localDate < dates[0])
      .reduce((sum, entry) => sum + entry.xpDelta, 0);
  const days = dates.map((date) => {
    const entries = byDate.get(date) ?? [];
    const lasting = lastingByDate.get(date) ?? [];
    const taskXp = lasting.filter((entry) => entry.kind === 'task_reward').reduce((sum, entry) => sum + entry.xpDelta, 0);
    const adventureXp = lasting.filter((entry) => entry.kind === 'adventure_reward').reduce((sum, entry) => sum + entry.xpDelta, 0);
    const bonusXp = entries.filter((entry) => entry.kind === 'achievement_reward' && entry.xpDelta > 0).reduce((sum, entry) => sum + entry.xpDelta, 0);
    rawCumulativeXp += taskXp + adventureXp + bonusXp;
    return {
      date,
      taskXp,
      adventureXp,
      bonusXp,
      totalXp: taskXp + adventureXp + bonusXp,
      actions: lasting.length,
      cumulativeXp: Math.max(0, rawCumulativeXp),
    };
  });
  const previous = periodGrowth(state, previousDates);
  const taskXp = days.reduce((sum, day) => sum + day.taskXp, 0);
  const adventureXp = days.reduce((sum, day) => sum + day.adventureXp, 0);
  const bonusXp = days.reduce((sum, day) => sum + day.bonusXp, 0);
  const earnedXp = taskXp + adventureXp + bonusXp;
  const actionCount = days.reduce((sum, day) => sum + day.actions, 0);
  const bestDay = [...days].sort((left, right) => right.totalXp - left.totalXp)[0];
  return {
    days,
    windowDays: safeWindow,
    earnedXp,
    previousXp: previous.xp,
    xpDelta: earnedXp - previous.xp,
    actionCount,
    previousActionCount: previous.actions,
    activeDays: days.filter((day) => day.actions > 0).length,
    taskXp,
    adventureXp,
    bonusXp,
    maxDayXp: Math.max(0, ...days.map((day) => day.totalXp)),
    bestDay: bestDay?.totalXp ? bestDay : undefined,
  };
}
