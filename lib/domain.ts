import type {
  AdventureCard,
  AdventureContext,
  AdventureRun,
  AppState,
  Balance,
  Energy,
  LedgerEntry,
  LearningRating,
  LevelProgress,
  Task,
} from './types';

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

export function toggleTask(input: AppState, taskId: string, now = new Date()): Transition {
  const task = input.tasks.find((item) => item.id === taskId);
  if (!task) return { state: input, message: '没有找到这个任务', error: 'missing' };

  const day = localDate(now);
  const wasComplete = taskComplete(task, day);
  if (wasComplete) return undoTaskProgress(input, taskId, now);

  const key = `task:${task.id}:${periodKey(task, day)}`;
  const tasks = input.tasks.map((item) => ({ ...item, checkIns: [...item.checkIns] }));
  const nextTask = tasks.find((item) => item.id === taskId)!;
  const ledger = [...input.ledger];

  nextTask.checkIns.push(now.toISOString());
  const progress = taskProgress(nextTask, day);
  if (progress >= nextTask.target && !sourceActive(ledger, key)) {
    ledger.unshift(
      ledgerEntry(key, 'task_reward', nextTask.xp, nextTask.coins, `完成任务：${nextTask.title}`, now),
    );
    return {
      state: { ...input, tasks, ledger, updatedAt: now.toISOString() },
      message: `任务完成：+${nextTask.xp} XP，+${nextTask.coins} 金币`,
    };
  }
  return {
    state: { ...input, tasks, updatedAt: now.toISOString() },
    message: `进度 ${progress} / ${nextTask.target}`,
  };
}

export function undoTaskProgress(input: AppState, taskId: string, now = new Date()): Transition {
  const task = input.tasks.find((item) => item.id === taskId);
  if (!task) return { state: input, message: '没有找到这个任务', error: 'missing' };

  const day = localDate(now);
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
  const settledAt = shouldReverseReward && reward ? notBefore(now, reward.createdAt) : now;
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
    state: { ...input, tasks, ledger, updatedAt: settledAt.toISOString() },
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
    state: { ...input, adventureRuns, ledger, updatedAt: settledAt.toISOString() },
    message: `微冒险完成：+${run.card.xp} XP，+${run.card.coins} 金币`,
  };
}

export function skipAdventure(input: AppState, runId: string, now = new Date()): Transition {
  const run = input.adventureRuns.find((item) => item.id === runId);
  const settledAt = notBefore(now, run?.startedAt);
  const adventureRuns = input.adventureRuns.map((item) =>
    item.id === runId && item.status === 'drawn'
      ? { ...item, status: 'skipped' as const, skippedAt: settledAt.toISOString() }
      : item,
  );
  return {
    state: { ...input, adventureRuns, updatedAt: settledAt.toISOString() },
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
    state: { ...input, adventureRuns, updatedAt: reviewedAt.toISOString() },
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
  const total = ledger
    .filter((entry) => entry.localDate === day)
    .reduce((sum, entry) => sum + entry.xpDelta, 0);
  return Math.max(0, total);
}
