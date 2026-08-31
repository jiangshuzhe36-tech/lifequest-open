import type {
  AdventureCard,
  AdventureContext,
  AdventureRun,
  AppState,
  Balance,
  Energy,
  LedgerEntry,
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

export function sourceActive(ledger: LedgerEntry[], sourceKey: string) {
  return ledger
    .filter((entry) => entry.sourceKey === sourceKey)
    .reduce((sum, entry) => sum + entry.xpDelta + entry.coinDelta, 0) > 0;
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

export function toggleTask(input: AppState, taskId: string, now = new Date()): Transition {
  const task = input.tasks.find((item) => item.id === taskId);
  if (!task) return { state: input, message: '没有找到这个任务', error: 'missing' };

  const day = localDate(now);
  const wasComplete = taskComplete(task, day);
  const key = `task:${task.id}:${periodKey(task, day)}`;
  const tasks = input.tasks.map((item) => ({ ...item, checkIns: [...item.checkIns] }));
  const nextTask = tasks.find((item) => item.id === taskId)!;
  const ledger = [...input.ledger];

  if (!wasComplete) {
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

  const reward = ledger.find(
    (entry) =>
      entry.sourceKey === key &&
      entry.kind === 'task_reward' &&
      !ledger.some((candidate) => candidate.reversesId === entry.id),
  );
  const currentBalance = balance(ledger);
  if (reward && currentBalance.coins < reward.coinDelta) {
    return {
      state: input,
      message: '金币已经用于兑换，暂时不能撤销；请先取消未领取的奖励。',
      error: 'insufficient_coins',
    };
  }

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

  if (reward) {
    ledger.unshift(
      ledgerEntry(
        key,
        'reversal',
        -reward.xpDelta,
        -reward.coinDelta,
        `撤销任务：${nextTask.title}`,
        now,
        reward.id,
      ),
    );
  }

  return {
    state: { ...input, tasks, ledger, updatedAt: now.toISOString() },
    message: reward ? '已撤销完成与对应奖励' : '已撤销一次进度',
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
  const adventureRuns = input.adventureRuns.map((item) =>
    item.id === runId ? { ...item, status: 'completed' as const, completedAt: now.toISOString() } : item,
  );
  const ledger = [
    ledgerEntry(
      key,
      'adventure_reward',
      run.card.xp,
      run.card.coins,
      `完成微冒险：${run.card.title}`,
      now,
    ),
    ...input.ledger,
  ];
  return {
    state: { ...input, adventureRuns, ledger, updatedAt: now.toISOString() },
    message: `微冒险完成：+${run.card.xp} XP，+${run.card.coins} 金币`,
  };
}

export function skipAdventure(input: AppState, runId: string, now = new Date()): Transition {
  const adventureRuns = input.adventureRuns.map((item) =>
    item.id === runId && item.status === 'drawn'
      ? { ...item, status: 'skipped' as const, skippedAt: now.toISOString() }
      : item,
  );
  return {
    state: { ...input, adventureRuns, updatedAt: now.toISOString() },
    message: '已跳过，没有惩罚。换一张更适合此刻的卡吧。',
  };
}

export interface MatchOptions {
  minutes: number;
  energy: Energy;
  context: AdventureContext;
  deckId: string;
  mode: AdventureRun['mode'];
}

export function matchAdventure(state: AppState, options: MatchOptions) {
  const enabledDecks = new Set(state.decks.filter((deck) => deck.enabled).map((deck) => deck.id));
  const recent = state.adventureRuns.slice(0, 3).map((run) => run.cardId);
  const scoreCard = (card: AdventureCard) => {
    let score = 0;
    score += Math.max(0, 35 - Math.abs(options.minutes - card.minutes) * 4);
    if (card.energy === 'any' || options.energy === 'any' || card.energy === options.energy) score += 15;
    if (card.context === 'any' || options.context === 'any' || card.context === options.context) score += 15;
    if (!recent.includes(card.id)) score += 10;
    if (options.mode === 'escape' && card.noPhone) score += 25;
    if (options.mode === 'learn' && ['编程', '音乐', '化学', '学习'].includes(card.category)) score += 25;
    return score;
  };

  let candidates = state.cards.filter(
    (card) =>
      enabledDecks.has(card.deckId) &&
      card.minutes <= options.minutes &&
      (options.deckId === 'all' || card.deckId === options.deckId) &&
      (options.mode !== 'escape' || card.noPhone) &&
      (options.mode !== 'learn' || card.deckId !== 'deck_escape'),
  );

  if (!candidates.length) {
    candidates = state.cards.filter(
      (card) =>
        enabledDecks.has(card.deckId) &&
        (options.deckId === 'all' || card.deckId === options.deckId) &&
        (options.mode !== 'escape' || card.noPhone) &&
        (options.mode !== 'learn' || card.deckId !== 'deck_escape'),
    );
  }

  if (!candidates.length) return null;
  const ranked = candidates
    .map((card) => ({ card, score: scoreCard(card) }))
    .sort((a, b) => b.score - a.score);
  const shortlist = ranked.slice(0, Math.min(5, ranked.length));
  const chosen = shortlist[Math.floor(Math.random() * Math.min(3, shortlist.length))] ?? shortlist[0];
  const reason = [
    chosen.card.minutes <= options.minutes ? `${chosen.card.minutes} 分钟内` : '最接近你的时间',
    chosen.card.energy === 'any' ? '任意精力' : `${energyLabel(chosen.card.energy)}精力`,
    chosen.card.context === 'any' ? '地点不限' : contextLabel(chosen.card.context),
  ].join(' · ');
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
  const reversedRewardIds = new Set(
    ledger
      .filter((entry) => entry.kind === 'reversal' && entry.reversesId)
      .map((entry) => entry.reversesId!),
  );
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
