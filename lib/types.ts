export const APP_VERSION = '1.3.0';
export const SCHEMA_VERSION = 3;

export type ViewKey = 'today' | 'adventure' | 'rewards' | 'journey';
export type TaskKind = 'main' | 'side' | 'daily' | 'recovery' | 'learning';
export type TaskCadence = 'daily' | 'weekly' | 'once';
export type Energy = 'low' | 'medium' | 'high' | 'any';
export type AdventureContext = 'any' | 'home' | 'desk' | 'outdoors';
export type AdventureStatus = 'drawn' | 'completed' | 'skipped';
export type LearningRating = 'again' | 'growing' | 'mastered';
export type RedemptionStatus = 'pending' | 'used' | 'cancelled';
export type RewardCategory = 'rest' | 'experience' | 'growth' | 'treat';
export type AchievementTier = 'bronze' | 'silver' | 'gold';

export interface Task {
  id: string;
  title: string;
  kind: TaskKind;
  cadence: TaskCadence;
  target: number;
  xp: number;
  coins: number;
  minutes: number;
  createdAt: string;
  checkIns: string[];
  archived: boolean;
}

export interface LedgerEntry {
  id: string;
  sourceKey: string;
  kind: 'task_reward' | 'adventure_reward' | 'achievement_reward' | 'redemption' | 'reversal' | 'refund' | 'legacy';
  xpDelta: number;
  coinDelta: number;
  note: string;
  createdAt: string;
  localDate: string;
  reversesId?: string;
}

export interface Deck {
  id: string;
  name: string;
  description: string;
  accent: string;
  builtin: boolean;
  enabled: boolean;
}

export interface AdventureCard {
  id: string;
  deckId: string;
  title: string;
  instruction: string;
  minutes: number;
  energy: Energy;
  context: AdventureContext;
  category: string;
  xp: number;
  coins: number;
  tags: string[];
  noPhone: boolean;
}

export interface AdventureRun {
  id: string;
  cardId: string;
  card: AdventureCard;
  mode: 'escape' | 'learn' | 'explore';
  matchReason: string;
  status: AdventureStatus;
  startedAt: string;
  completedAt?: string;
  skippedAt?: string;
  learningRating?: LearningRating;
  reviewIntervalDays?: number;
  nextReviewDate?: string;
}

export interface ShopItem {
  id: string;
  title: string;
  description: string;
  cost: number;
  category: RewardCategory;
  accent: string;
  active: boolean;
  createdAt: string;
}

export interface AchievementUnlock {
  achievementId: string;
  unlockedAt: string;
  rewardXp: number;
  rewardCoins: number;
  claimedAt?: string;
}

export interface Redemption {
  id: string;
  itemId: string;
  itemTitle: string;
  itemDescription: string;
  cost: number;
  status: RedemptionStatus;
  createdAt: string;
  usedAt?: string;
  cancelledAt?: string;
}

export interface DailyJournal {
  localDate: string;
  title: string;
  note: string;
  tomorrowSeed: string;
  mood: number;
}

export interface AppState {
  format: 'lifequest-backup';
  schemaVersion: number;
  appVersion: string;
  updatedAt: string;
  profile: {
    name: string;
    title: string;
  };
  goals: {
    main: string;
    weekly: string;
    reward: string;
  };
  boss: {
    name: string;
    counter: string;
  };
  preferences: {
    weekStartsOn: 1;
    reduceMotion: boolean;
  };
  tasks: Task[];
  ledger: LedgerEntry[];
  decks: Deck[];
  cards: AdventureCard[];
  adventureRuns: AdventureRun[];
  achievementUnlocks: AchievementUnlock[];
  shop: ShopItem[];
  redemptions: Redemption[];
  journals: DailyJournal[];
}

export interface Balance {
  xp: number;
  coins: number;
}

export interface LevelProgress {
  level: number;
  current: number;
  needed: number;
  percent: number;
}
