'use client';

import {
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createDefaultState } from '@/lib/defaults';
import {
  achievementViews,
  balance,
  claimAchievement,
  clampInt,
  completeAdventure,
  createRun,
  dayXp,
  dueLearningCount,
  growthSnapshot,
  id,
  learningRatingLabel,
  levelProgress,
  localDate,
  matchAdventure,
  parseLocalDate,
  rateLearningRun,
  redeemShopItem,
  settleRedemption,
  skipAdventure,
  streak,
  taskComplete,
  taskProgress,
  taskStructureLocked,
  syncAchievements,
  toggleTask,
  undoTaskProgress,
} from '@/lib/domain';
import {
  loadStateResult,
  normalizeState,
  parseImportText,
  saveState,
  serializeBackup,
  serializeDeck,
  STORAGE_KEY,
} from '@/lib/persistence';
import type {
  AdventureCard,
  AdventureContext,
  AppState,
  Deck,
  Energy,
  LearningRating,
  RewardCategory,
  ShopItem,
  Task,
  TaskCadence,
  TaskKind,
  ViewKey,
} from '@/lib/types';

const viewItems: Array<{ key: ViewKey; icon: string; label: string }> = [
  { key: 'today', icon: '⌂', label: '今日' },
  { key: 'adventure', icon: '◇', label: '冒险' },
  { key: 'rewards', icon: '✦', label: '奖励' },
  { key: 'journey', icon: '◷', label: '旅程' },
];

const taskKindLabel: Record<TaskKind, string> = {
  main: '主线',
  side: '支线',
  daily: '日常',
  recovery: '恢复',
  learning: '学习',
};

const cadenceLabel: Record<TaskCadence, string> = {
  daily: '每日',
  weekly: '每周',
  once: '一次',
};

const rewardCategoryLabel: Record<RewardCategory, string> = {
  treat: '小确幸',
  rest: '休息恢复',
  growth: '成长投入',
  experience: '体验探索',
};

const rewardCategoryAccent: Record<RewardCategory, string> = {
  treat: '#ffdc8a',
  rest: '#c9e7f3',
  growth: '#c8f3df',
  experience: '#d9d2ff',
};

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function weekdayLabel() {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }).format(new Date());
}

function downloadText(text: string, filename: string, type = 'application/json') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function Modal({
  title,
  description,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const focusableSelector =
      'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      const target = dialog?.querySelector<HTMLElement>('[autofocus]') ?? dialog?.querySelector<HTMLElement>(focusableSelector) ?? dialog;
      target?.focus();
    });
    const listener = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(focusableSelector));
      if (!focusable.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', listener);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', listener);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
      else document.querySelector<HTMLElement>('.wordmark')?.focus();
    };
  }, []);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        ref={dialogRef}
        className={`modal-card ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <div>
            <p className="eyebrow">人生副本</p>
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          <button className="close-button" aria-label="关闭" onClick={onClose}>×</button>
        </header>
        {children}
      </section>
    </div>
  );
}

function TaskEditor({
  task,
  structureLocked = false,
  onSave,
  onArchive,
  onClose,
}: {
  task?: Task;
  structureLocked?: boolean;
  onSave: (task: Task) => void;
  onArchive?: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(task?.title ?? '');
  const [kind, setKind] = useState<TaskKind>(task?.kind ?? 'daily');
  const [cadence, setCadence] = useState<TaskCadence>(task?.cadence ?? 'daily');
  const [target, setTarget] = useState(task?.target ?? 1);
  const [minutes, setMinutes] = useState(task?.minutes ?? 15);
  const [xp, setXp] = useState(task?.xp ?? 20);
  const [coins, setCoins] = useState(task?.coins ?? 2);

  function submit(event: FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const now = new Date().toISOString();
    onSave({
      id: task?.id ?? id('task'),
      title: cleanTitle.slice(0, 160),
      kind,
      cadence,
      target: cadence === 'weekly' ? clampInt(target, 1, 30, 1) : 1,
      minutes: clampInt(minutes, 1, 480, 15),
      xp: clampInt(xp, 1, 500, 20),
      coins: clampInt(coins, 0, 100, 2),
      createdAt: task?.createdAt ?? now,
      checkIns: task?.checkIns ?? [],
      archived: false,
    });
  }

  return (
    <Modal
      title={task ? '编辑任务' : '添加一项行动'}
      description="任务越具体、越容易在低电量时开始。"
      onClose={onClose}
    >
      <form className="form-stack" onSubmit={submit}>
        {structureLocked && <p className="form-note">这项任务已有行动记录，因此周期与每周次数已锁定。若要改变结构，请归档后新建任务。</p>}
        <label className="field">
          <span>任务名称</span>
          <input autoFocus required value={title} maxLength={160} onChange={(event) => setTitle(event.target.value)} placeholder="例如：写完项目说明的第一段" />
        </label>
        <div className="form-grid">
          <label className="field">
            <span>类型</span>
            <select value={kind} onChange={(event) => setKind(event.target.value as TaskKind)}>
              {Object.entries(taskKindLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>周期</span>
            <select value={cadence} disabled={structureLocked} onChange={(event) => setCadence(event.target.value as TaskCadence)}>
              {Object.entries(cadenceLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {cadence === 'weekly' && (
            <label className="field">
              <span>每周次数</span>
              <input type="number" min="1" max="30" value={target} disabled={structureLocked} onChange={(event) => setTarget(Number(event.target.value))} />
            </label>
          )}
          <label className="field">
            <span>预计分钟</span>
            <input type="number" min="1" max="480" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
          </label>
          <label className="field">
            <span>完成 XP</span>
            <input type="number" min="1" max="500" value={xp} onChange={(event) => setXp(Number(event.target.value))} />
          </label>
          <label className="field">
            <span>金币</span>
            <input type="number" min="0" max="100" value={coins} onChange={(event) => setCoins(Number(event.target.value))} />
          </label>
        </div>
        <footer className="modal-actions">
          {task && onArchive && <button type="button" className="danger-link" onClick={onArchive}>归档任务</button>}
          <span />
          <button type="button" className="ghost-button" onClick={onClose}>取消</button>
          <button className="primary-button" disabled={!title.trim()}>{task ? '保存修改' : '加入日志'}</button>
        </footer>
      </form>
    </Modal>
  );
}

function RewardEditor({
  item,
  onSave,
  onArchive,
  onClose,
}: {
  item?: ShopItem;
  onSave: (item: ShopItem) => void;
  onArchive?: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [cost, setCost] = useState(item?.cost ?? 30);
  const [category, setCategory] = useState<RewardCategory>(item?.category ?? 'treat');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    onSave({
      id: item?.id ?? id('reward'),
      title: title.trim().slice(0, 120),
      description: description.trim().slice(0, 400),
      cost: clampInt(cost, 1, 100000, 30),
      category,
      accent: rewardCategoryAccent[category],
      active: item?.active ?? true,
      createdAt: item?.createdAt ?? new Date().toISOString(),
    });
  }
  return (
    <Modal title={item ? '编辑现实奖励' : '添加现实奖励'} description="奖励是生活本来就值得拥有的好东西，不是对休息的许可。" onClose={onClose}>
      <form className="form-stack" onSubmit={submit}>
        <label className="field"><span>奖励名称</span><input autoFocus required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="例如：去看一场电影" /></label>
        <label className="field"><span>如何领取</span><textarea maxLength={400} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="写得具体一些，让期待更真实" /></label>
        <div className="form-grid">
          <label className="field"><span>奖励分类</span><select value={category} onChange={(event) => setCategory(event.target.value as RewardCategory)}>{Object.entries(rewardCategoryLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="field"><span>所需金币</span><input type="number" min="1" max="100000" value={cost} onChange={(event) => setCost(Number(event.target.value))} /></label>
        </div>
        <footer className="modal-actions">
          {item && onArchive && <button type="button" className="danger-link" onClick={onArchive}>{item.active ? '归档奖励' : '重新上架'}</button>}
          <span />
          <button type="button" className="ghost-button" onClick={onClose}>取消</button>
          <button className="primary-button" disabled={!title.trim()}>{item ? '保存修改' : '上架奖励'}</button>
        </footer>
      </form>
    </Modal>
  );
}

function CardEditor({
  decks,
  card,
  initialDeckId,
  onSave,
  onClose,
}: {
  decks: Deck[];
  card?: AdventureCard;
  initialDeckId?: string;
  onSave: (deck: Deck | null, card: AdventureCard) => void;
  onClose: () => void;
}) {
  const customDecks = decks.filter((deck) => !deck.builtin);
  const preferredDeckId = card?.deckId ?? initialDeckId;
  const [deckId, setDeckId] = useState(
    customDecks.some((deck) => deck.id === preferredDeckId)
      ? preferredDeckId!
      : (customDecks[0]?.id ?? '__new'),
  );
  const [deckName, setDeckName] = useState('我的学习卡组');
  const [title, setTitle] = useState(card?.title ?? '');
  const [instruction, setInstruction] = useState(card?.instruction ?? '');
  const [minutes, setMinutes] = useState(card?.minutes ?? 5);
  const [energy, setEnergy] = useState<Energy>(card?.energy ?? 'any');
  const [context, setContext] = useState<AdventureContext>(card?.context ?? 'any');
  const [category, setCategory] = useState(card?.category ?? '学习');
  const [tags, setTags] = useState(card?.tags.join('，') ?? '学习，自定义');
  const [noPhone, setNoPhone] = useState(card?.noPhone ?? true);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !instruction.trim()) return;
    const newDeck =
      deckId === '__new'
        ? {
            id: id('deck'),
            name: deckName.trim().slice(0, 100) || '我的卡组',
            description: '我创建的微冒险卡组',
            accent: '#6d5ee8',
            builtin: false,
            enabled: true,
          }
        : null;
    const targetDeckId = newDeck?.id ?? deckId;
    const rewardXp = clampInt(5 + 1.2 * minutes, 5, 75, 15);
    const cleanTags = Array.from(
      new Set(tags.split(/[，,]/).map((tag) => tag.trim().slice(0, 40)).filter(Boolean)),
    ).slice(0, 20);
    onSave(newDeck, {
      id: card?.id ?? id('card'),
      deckId: targetDeckId,
      title: title.trim().slice(0, 120),
      instruction: instruction.trim().slice(0, 800),
      minutes: clampInt(minutes, 1, 240, 5),
      energy,
      context,
      category: category.trim().slice(0, 60) || '学习',
      xp: rewardXp,
      coins: Math.max(1, Math.floor(rewardXp / 10)),
      tags: cleanTags.length ? cleanTags : [category.trim() || '学习'],
      noPhone,
    });
  }

  return (
    <Modal title={card ? '编辑微冒险卡' : '制作一张微冒险卡'} description="把知识拆成一次可以在碎片时间内完成的动作。" onClose={onClose} wide>
      <form className="form-stack" onSubmit={submit}>
        <div className="form-grid">
          <label className="field"><span>所属卡组</span><select value={deckId} onChange={(event) => setDeckId(event.target.value)}>{customDecks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}<option value="__new">＋ 新建卡组</option></select></label>
          {deckId === '__new' && <label className="field"><span>新卡组名称</span><input required value={deckName} maxLength={100} onChange={(event) => setDeckName(event.target.value)} /></label>}
          <label className="field"><span>卡牌标题</span><input autoFocus required value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="例如：解释一个数组方法" /></label>
          <label className="field"><span>主题</span><input value={category} maxLength={60} onChange={(event) => setCategory(event.target.value)} placeholder="编程 / 音乐 / 化学" /></label>
        </div>
        <label className="field"><span>行动指令</span><textarea required value={instruction} maxLength={800} onChange={(event) => setInstruction(event.target.value)} placeholder="以动词开头，描述一个可以明确完成的动作" /></label>
        <label className="field"><span>标签（用逗号分隔）</span><input value={tags} maxLength={400} onChange={(event) => setTags(event.target.value)} placeholder="回忆，纸笔，自定义" /></label>
        <div className="form-grid three">
          <label className="field"><span>分钟</span><input type="number" min="1" max="240" value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} /></label>
          <label className="field"><span>所需精力</span><select value={energy} onChange={(event) => setEnergy(event.target.value as Energy)}><option value="any">任意</option><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select></label>
          <label className="field"><span>场景</span><select value={context} onChange={(event) => setContext(event.target.value as AdventureContext)}><option value="any">不限</option><option value="home">在家</option><option value="desk">桌边</option><option value="outdoors">户外</option></select></label>
        </div>
        <label className="switch-line"><input type="checkbox" checked={noPhone} onChange={(event) => setNoPhone(event.target.checked)} /><span>这张卡可以完全不看手机完成</span></label>
        <footer className="modal-actions"><span /><button type="button" className="ghost-button" onClick={onClose}>取消</button><button className="primary-button" disabled={!title.trim() || !instruction.trim()}>{card ? '保存修改' : '保存卡牌'}</button></footer>
      </form>
    </Modal>
  );
}

function DeckManager({
  deck,
  cards,
  onSave,
  onExport,
  onAddCard,
  onEditCard,
  onDeleteCard,
  onDeleteDeck,
  onClose,
}: {
  deck: Deck;
  cards: AdventureCard[];
  onSave: (deck: Deck) => void;
  onExport: () => void;
  onAddCard: () => void;
  onEditCard: (card: AdventureCard) => void;
  onDeleteCard: (card: AdventureCard) => void;
  onDeleteDeck: () => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(deck.name);
  const [description, setDescription] = useState(deck.description);
  const [accent, setAccent] = useState(deck.accent);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    onSave({
      ...deck,
      name: name.trim().slice(0, 100),
      description: description.trim().slice(0, 300),
      accent,
    });
  }

  return (
    <Modal title={`管理卡组 · ${deck.name}`} description="修改只影响之后抽到的卡；过去的冒险足迹会保留当时的快照。" onClose={onClose} wide>
      <form className="form-stack" onSubmit={submit}>
        <div className="form-grid deck-fields">
          <label className="field"><span>卡组名称</span><input autoFocus required value={name} maxLength={100} onChange={(event) => setName(event.target.value)} /></label>
          <label className="field color-field"><span>识别色</span><input type="color" value={accent} onChange={(event) => setAccent(event.target.value)} /></label>
        </div>
        <label className="field"><span>卡组说明</span><textarea value={description} maxLength={300} onChange={(event) => setDescription(event.target.value)} /></label>
        <footer className="deck-edit-actions">
          <button type="button" className="danger-link" onClick={onDeleteDeck}>删除整个卡组</button>
          <span />
          <button type="button" className="ghost-button" onClick={onExport}>导出 JSON</button>
          <button className="primary-button" disabled={!name.trim()}>保存卡组</button>
        </footer>
      </form>

      <section className="card-manager">
        <div className="section-heading compact"><div><p className="eyebrow">卡牌清单</p><h3>{cards.length} 张微冒险</h3></div><button className="small-button" onClick={onAddCard}>＋ 添加卡牌</button></div>
        <div className="card-manager-list">
          {cards.map((card) => (
            <article key={card.id}>
              <div><strong>{card.title}</strong><p>{card.minutes} 分钟 · {card.category} · {card.instruction}</p></div>
              <button className="mini-icon" aria-label={`编辑 ${card.title}`} onClick={() => onEditCard(card)}>✎</button>
              <button className="mini-icon danger" aria-label={`删除 ${card.title}`} onClick={() => onDeleteCard(card)}>×</button>
            </article>
          ))}
          {!cards.length && <div className="empty-state compact"><span>◇</span><p>这个卡组还是空的，先做第一张卡吧。</p></div>}
        </div>
      </section>
    </Modal>
  );
}

function SettingsModal({
  state,
  storageIssue,
  onUpdate,
  onExport,
  onExportRaw,
  onImport,
  onReset,
  onClose,
}: {
  state: AppState;
  storageIssue: { raw: string; error: string } | null;
  onUpdate: (patch: Partial<AppState>) => void;
  onExport: () => void;
  onExportRaw: () => void;
  onImport: () => void;
  onReset: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title="角色与数据" description="所有内容默认只保存在这个浏览器里。" onClose={onClose} wide>
      <div className="settings-grid">
        <section className="settings-section">
          <h3>角色档案</h3>
          <label className="field"><span>角色名</span><input value={state.profile.name} onChange={(event) => onUpdate({ profile: { ...state.profile, name: event.target.value.slice(0, 60) } })} /></label>
          <label className="field"><span>角色称号</span><input value={state.profile.title} onChange={(event) => onUpdate({ profile: { ...state.profile, title: event.target.value.slice(0, 80) } })} /></label>
          <label className="field"><span>当前主线</span><input value={state.goals.main} onChange={(event) => onUpdate({ goals: { ...state.goals, main: event.target.value.slice(0, 240) } })} /></label>
          <label className="field"><span>本周目标</span><input value={state.goals.weekly} onChange={(event) => onUpdate({ goals: { ...state.goals, weekly: event.target.value.slice(0, 240) } })} /></label>
          <label className="field"><span>想解锁的现实奖励</span><input value={state.goals.reward} onChange={(event) => onUpdate({ goals: { ...state.goals, reward: event.target.value.slice(0, 240) } })} /></label>
          <label className="field"><span>今日 Boss</span><input value={state.boss.name} onChange={(event) => onUpdate({ boss: { ...state.boss, name: event.target.value.slice(0, 100) } })} /></label>
          <label className="field"><span>反制技能</span><input value={state.boss.counter} onChange={(event) => onUpdate({ boss: { ...state.boss, counter: event.target.value.slice(0, 240) } })} /></label>
          <p className="form-note">修改会自动保存在本机。</p>
        </section>
        <section className="settings-section data-vault">
          <h3>本机数据仓库</h3>
          {storageIssue && (
            <div className="storage-alert" role="alert">
              <strong>检测到无法读取的本机数据，已暂停自动保存。</strong>
              <p>{storageIssue.error}</p>
              <button className="ghost-button" disabled={!storageIssue.raw} onClick={onExportRaw}>下载原始数据以便恢复</button>
            </div>
          )}
          <p>导出文件包含你的任务和复盘笔记，请像保护日记一样保管。换设备或清理浏览器前，请先导出。</p>
          <button className="secondary-button" disabled={Boolean(storageIssue)} onClick={onExport}>↓ 导出完整备份</button>
          <button className="secondary-button" onClick={onImport}>↑ 导入备份、旧版 HTML 或卡组</button>
          <label className="switch-line"><input type="checkbox" checked={state.preferences.reduceMotion} onChange={(event) => onUpdate({ preferences: { ...state.preferences, reduceMotion: event.target.checked } })} /><span>减少动画效果</span></label>
          <button className="danger-link left" onClick={onReset}>删除本机全部数据</button>
        </section>
      </div>
    </Modal>
  );
}

export default function LifeQuestApp() {
  const [state, setState] = useState<AppState>(() => createDefaultState());
  const stateRef = useRef(state);
  const [hydrated, setHydrated] = useState(false);
  const [storageHealthy, setStorageHealthy] = useState(true);
  const [storageIssue, setStorageIssue] = useState<{ raw: string; error: string } | null>(null);
  const [view, setView] = useState<ViewKey>('today');
  const [today, setToday] = useState(() => localDate());
  const [toast, setToast] = useState('');
  const [editingTask, setEditingTask] = useState<Task | 'new' | null>(null);
  const [editingReward, setEditingReward] = useState<ShopItem | 'new' | null>(null);
  const [shopStatus, setShopStatus] = useState<'active' | 'affordable' | 'locked' | 'archived'>('active');
  const [shopCategory, setShopCategory] = useState<'all' | RewardCategory>('all');
  const [shopSort, setShopSort] = useState<'recommended' | 'low' | 'high' | 'newest'>('recommended');
  const [couponFilter, setCouponFilter] = useState<'pending' | 'used' | 'cancelled' | 'all'>('pending');
  const [growthWindow, setGrowthWindow] = useState<7 | 28>(28);
  const [achievementNotice, setAchievementNotice] = useState('');
  const [cardEditor, setCardEditor] = useState<{ card?: AdventureCard; initialDeckId?: string } | null>(null);
  const [managingDeckId, setManagingDeckId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [minutes, setMinutes] = useState(5);
  const [energy, setEnergy] = useState<Energy>('low');
  const [context, setContext] = useState<AdventureContext>('any');
  const [deckId, setDeckId] = useState('all');
  const [adventureMode, setAdventureMode] = useState<'escape' | 'learn' | 'explore'>('escape');
  const importRef = useRef<HTMLInputElement>(null);
  const redeemingRef = useRef<string | null>(null);

  function commit(next: AppState) {
    const previousTime = Date.parse(stateRef.current.updatedAt);
    const nextTime = Date.parse(next.updatedAt);
    const timestamp = Math.max(
      new Date().getTime(),
      Number.isFinite(previousTime) ? previousTime + 1 : 0,
      Number.isFinite(nextTime) ? nextTime : 0,
    );
    const stamped = { ...next, updatedAt: new Date(timestamp).toISOString() };
    const synced = syncAchievements(stamped, new Date());
    stateRef.current = synced.state;
    setState(synced.state);
    if (synced.unlocked.length) {
      const names = synced.unlocked.slice(0, 2).map((achievement) => achievement.title).join('、');
      setAchievementNotice(synced.unlocked.length > 2 ? `${names} 等 ${synced.unlocked.length} 项` : names);
    }
  }

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? '' : current)), 2800);
  }

  useEffect(() => {
    if (!achievementNotice) return;
    const timer = window.setTimeout(() => setAchievementNotice(''), 8000);
    return () => window.clearTimeout(timer);
  }, [achievementNotice]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const result = loadStateResult();
      stateRef.current = result.state;
      setState(result.state);
      if (result.status === 'blocked') {
        setStorageIssue({ raw: result.raw, error: result.error });
        setStorageHealthy(false);
      }
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!hydrated || storageIssue) return;
    const timer = window.setTimeout(() => setStorageHealthy(saveState(state)), 120);
    return () => window.clearTimeout(timer);
  }, [state, hydrated, storageIssue]);

  useEffect(() => {
    const flush = () => {
      if (!storageIssue) saveState(stateRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [storageIssue]);

  useEffect(() => {
    const refreshDay = () => setToday((current) => {
      const next = localDate();
      return current === next ? current : next;
    });
    const timer = window.setInterval(refreshDay, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshDay();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try {
        const incoming = normalizeState(JSON.parse(event.newValue));
        if (storageIssue || incoming.updatedAt > stateRef.current.updatedAt) {
          stateRef.current = incoming;
          setState(incoming);
          setStorageIssue(null);
          setStorageHealthy(true);
          notify('已同步另一个标签页的修改');
        }
      } catch {
        // Ignore invalid external writes.
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [storageIssue]);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('./sw.js').catch(() => undefined);
    }
  }, []);

  const totals = useMemo(() => balance(state.ledger), [state.ledger]);
  const level = useMemo(() => levelProgress(totals.xp), [totals.xp]);
  const activeTasks = useMemo(() => state.tasks.filter((task) => !task.archived), [state.tasks]);
  const completedTasks = activeTasks.filter((task) => taskComplete(task, today)).length;
  const currentFocus =
    activeTasks.find((task) => task.kind === 'main' && !taskComplete(task, today)) ??
    activeTasks.find((task) => !taskComplete(task, today)) ??
    activeTasks[0];
  const currentRun = state.adventureRuns[0];
  const todayEscapes = state.adventureRuns.filter(
    (run) => run.mode === 'escape' && run.status === 'completed' && run.completedAt && localDate(run.completedAt) === today,
  ).length;
  const totalEscapes = state.adventureRuns.filter((run) => run.mode === 'escape' && run.status === 'completed').length;
  const dueReviews = useMemo(() => dueLearningCount(state, today, deckId), [state, today, deckId]);
  const bossHealth = Math.max(0, 5 - todayEscapes);
  const journal = state.journals.find((item) => item.localDate === today) ?? {
    localDate: today,
    title: '',
    note: '',
    tomorrowSeed: '',
    mood: 3,
  };
  const achievements = useMemo(() => achievementViews(state, today), [state, today]);
  const readyAchievements = achievements.filter((achievement) => achievement.status === 'ready');
  const claimedAchievements = achievements.filter((achievement) => achievement.status === 'claimed').length;
  const growth = useMemo(() => growthSnapshot(state, growthWindow, today), [state, growthWindow, today]);
  const growthMaxCumulative = Math.max(1, ...growth.days.map((day) => day.cumulativeXp));
  const growthActionXp = growth.taskXp + growth.adventureXp;
  const activeShop = useMemo(
    () => state.shop.filter((item) => item.active).sort((left, right) => left.cost - right.cost),
    [state.shop],
  );
  const nextReward =
    activeShop.find((item) => item.cost <= totals.coins) ??
    activeShop.find((item) => item.cost > totals.coins) ??
    activeShop[0];
  const visibleShop = useMemo(() => {
    const filtered = state.shop.filter((item) => {
      if (shopCategory !== 'all' && item.category !== shopCategory) return false;
      if (shopStatus === 'archived') return !item.active;
      if (!item.active) return false;
      if (shopStatus === 'affordable') return totals.coins >= item.cost;
      if (shopStatus === 'locked') return totals.coins < item.cost;
      return true;
    });
    return filtered.sort((left, right) => {
      if (shopSort === 'low') return left.cost - right.cost || left.createdAt.localeCompare(right.createdAt);
      if (shopSort === 'high') return right.cost - left.cost || left.createdAt.localeCompare(right.createdAt);
      if (shopSort === 'newest') return right.createdAt.localeCompare(left.createdAt);
      const leftGroup = left.active && left.cost <= totals.coins ? 0 : left.active ? 1 : 2;
      const rightGroup = right.active && right.cost <= totals.coins ? 0 : right.active ? 1 : 2;
      return leftGroup - rightGroup || Math.max(0, left.cost - totals.coins) - Math.max(0, right.cost - totals.coins) || left.cost - right.cost;
    });
  }, [state.shop, shopCategory, shopStatus, shopSort, totals.coins]);
  const visibleCoupons = useMemo(() => state.redemptions
    .filter((item) => couponFilter === 'all' || item.status === couponFilter)
    .sort((left, right) => {
      const leftPriority = left.status === 'pending' ? 0 : 1;
      const rightPriority = right.status === 'pending' ? 0 : 1;
      return leftPriority - rightPriority || right.createdAt.localeCompare(left.createdAt);
    }), [state.redemptions, couponFilter]);

  function updateJournal(patch: Partial<typeof journal>) {
    const current = stateRef.current;
    const entryDay = localDate();
    const existing = current.journals.find((item) => item.localDate === entryDay);
    const next = {
      ...(existing ?? { localDate: entryDay, title: '', note: '', tomorrowSeed: '', mood: 3 }),
      ...patch,
    };
    commit({
      ...current,
      journals: existing
        ? current.journals.map((item) => (item.localDate === entryDay ? next : item))
        : [next, ...current.journals],
    });
    setToday(entryDay);
  }

  function handleTaskToggle(taskId: string) {
    const result = toggleTask(stateRef.current, taskId);
    commit(result.state);
    notify(result.message);
  }

  function handleTaskUndo(taskId: string) {
    const result = undoTaskProgress(stateRef.current, taskId);
    commit(result.state);
    notify(result.message);
  }

  function saveTask(task: Task) {
    const current = stateRef.current;
    const existing = current.tasks.find((item) => item.id === task.id);
    const safeTask = existing && taskStructureLocked(existing, current.ledger)
      ? { ...task, cadence: existing.cadence, target: existing.target }
      : task;
    commit({
      ...current,
      tasks: current.tasks.some((item) => item.id === task.id)
        ? current.tasks.map((item) => (item.id === task.id ? safeTask : item))
        : [safeTask, ...current.tasks],
    });
    setEditingTask(null);
    notify('任务已保存');
  }

  function archiveTask(taskId: string) {
    if (!window.confirm('归档后会从任务列表隐藏，但历史奖励与记录会保留。确定归档吗？')) return;
    const current = stateRef.current;
    commit({ ...current, tasks: current.tasks.map((task) => (task.id === taskId ? { ...task, archived: true } : task)) });
    setEditingTask(null);
    notify('任务已归档');
  }

  function saveReward(item: ShopItem) {
    const current = stateRef.current;
    const exists = current.shop.some((entry) => entry.id === item.id);
    commit({
      ...current,
      shop: exists
        ? current.shop.map((entry) => entry.id === item.id ? item : entry)
        : [item, ...current.shop],
    });
    setEditingReward(null);
    notify(exists ? '奖励已更新，历史奖励券保持原样' : '奖励已上架');
  }

  function toggleRewardActive(item: ShopItem) {
    if (item.active && !window.confirm('归档后无法兑换，但历史奖励券会保留。确定归档吗？')) return;
    commit({
      ...stateRef.current,
      shop: stateRef.current.shop.map((entry) =>
        entry.id === item.id ? { ...entry, active: !entry.active } : entry,
      ),
    });
    setEditingReward(null);
    notify(item.active ? '奖励已归档，可随时恢复' : '奖励已重新上架');
  }

  function drawCard() {
    let base = stateRef.current;
    if (base.adventureRuns[0]?.status === 'drawn') {
      base = skipAdventure(base, base.adventureRuns[0].id).state;
    }
    const result = matchAdventure(base, { minutes, energy, context, deckId, mode: adventureMode, reference: today });
    if (!result) {
      notify(adventureMode === 'learn'
        ? '当前范围没有到期或新学习卡；可切换卡组，或去随心探索提前练习。'
        : '当前筛选下没有可用卡牌，请启用卡组或放宽条件');
      return;
    }
    const run = createRun(result.card, result.reason, adventureMode);
    commit({ ...base, adventureRuns: [run, ...base.adventureRuns] });
    notify(`抽到：${result.card.title}`);
  }

  function finishCard() {
    if (!currentRun) return;
    const result = completeAdventure(stateRef.current, currentRun.id);
    commit(result.state);
    notify(result.message);
  }

  function passCard() {
    if (!currentRun) return;
    const result = skipAdventure(stateRef.current, currentRun.id);
    commit(result.state);
    notify(result.message);
  }

  function rateCurrentLearning(rating: LearningRating) {
    if (!currentRun) return;
    const result = rateLearningRun(stateRef.current, currentRun.id, rating);
    commit(result.state);
    notify(result.message);
  }

  function redeem(item: ShopItem) {
    if (redeemingRef.current === item.id) return;
    if (!window.confirm(`确认花费 ${item.cost} 金币兑换“${item.title}”吗？`)) return;
    redeemingRef.current = item.id;
    const result = redeemShopItem(stateRef.current, item.id);
    commit(result.state);
    notify(result.message);
    window.setTimeout(() => {
      if (redeemingRef.current === item.id) redeemingRef.current = null;
    }, 600);
  }

  function updateRedemption(redemptionId: string, action: 'use' | 'cancel') {
    const result = settleRedemption(stateRef.current, redemptionId, action);
    commit(result.state);
    notify(result.message);
  }

  function collectAchievement(achievementId: string) {
    const result = claimAchievement(stateRef.current, achievementId);
    commit(result.state);
    notify(result.message);
  }

  function exportBackup() {
    downloadText(serializeBackup(stateRef.current), `lifequest-backup-${localDate()}.json`);
    notify('完整备份已下载');
  }

  function exportRawData() {
    if (!storageIssue) return;
    downloadText(storageIssue.raw, `lifequest-unreadable-data-${localDate()}.json`, 'text/plain');
    notify('原始本机数据已下载，自动保存仍处于暂停状态');
  }

  function exportDeck(deck: Deck) {
    downloadText(serializeDeck(stateRef.current, deck.id), `lifequest-deck-${deck.name}.json`);
    notify('卡组已导出');
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const result = parseImportText(await file.text(), file.name);
      if (!window.confirm(`${result.summary}\n\n确认导入吗？`)) return;
      if (result.kind === 'deck') {
        const current = stateRef.current;
        commit({
          ...current,
          decks: [result.deck, ...current.decks],
          cards: [...result.cards, ...current.cards],
        });
        setView('adventure');
        setDeckId(result.deck.id);
        setShowSettings(false);
        notify('卡组已导入');
        return;
      }
      if (storageIssue) {
        downloadText(storageIssue.raw, `lifequest-unreadable-before-import-${localDate()}.json`, 'text/plain');
      } else {
        downloadText(serializeBackup(stateRef.current), `lifequest-before-import-${localDate()}.json`);
      }
      setStorageIssue(null);
      setStorageHealthy(true);
      setDeckId('all');
      setManagingDeckId(null);
      setCardEditor(null);
      setShowSettings(false);
      commit(result.state);
      notify(result.kind === 'legacy' ? '旧版项目已安全迁移' : '完整备份已恢复');
    } catch (error) {
      notify(error instanceof Error ? `导入失败：${error.message}` : '导入失败');
    }
  }

  function resetAll() {
    if (!window.confirm('这会删除本机的全部任务、进度、卡组和复盘。确定继续吗？')) return;
    const fresh = createDefaultState();
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // The fresh in-memory state is still useful when browser storage is unavailable.
    }
    setStorageIssue(null);
    setStorageHealthy(true);
    setDeckId('all');
    setManagingDeckId(null);
    setCardEditor(null);
    commit(fresh);
    setShowSettings(false);
    notify('已重置为全新旅程');
  }

  function saveCard(deck: Deck | null, card: AdventureCard) {
    const current = stateRef.current;
    const existed = current.cards.some((item) => item.id === card.id);
    commit({
      ...current,
      decks: deck ? [deck, ...current.decks] : current.decks,
      cards: existed
        ? current.cards.map((item) => (item.id === card.id ? card : item))
        : [card, ...current.cards],
    });
    setDeckId(card.deckId);
    setCardEditor(null);
    notify(existed ? '微冒险卡已更新' : '微冒险卡已加入卡组');
  }

  function saveDeck(deck: Deck) {
    commit({
      ...stateRef.current,
      decks: stateRef.current.decks.map((item) => (item.id === deck.id ? deck : item)),
    });
    notify('卡组资料已保存');
  }

  function deleteCard(card: AdventureCard) {
    if (!window.confirm(`删除“${card.title}”吗？过去的冒险足迹与奖励记录会保留。`)) return;
    commit({ ...stateRef.current, cards: stateRef.current.cards.filter((item) => item.id !== card.id) });
    notify('卡牌已删除，历史足迹已保留');
  }

  function deleteDeck(deck: Deck) {
    const count = stateRef.current.cards.filter((card) => card.deckId === deck.id).length;
    if (!window.confirm(`删除“${deck.name}”及其中 ${count} 张卡吗？过去的冒险足迹与奖励记录会保留。`)) return;
    commit({
      ...stateRef.current,
      decks: stateRef.current.decks.filter((item) => item.id !== deck.id),
      cards: stateRef.current.cards.filter((card) => card.deckId !== deck.id),
    });
    if (deckId === deck.id) setDeckId('all');
    setManagingDeckId(null);
    notify('自定义卡组已删除，历史足迹已保留');
  }

  function setDeckEnabled(deck: Deck, enabled: boolean) {
    commit({
      ...stateRef.current,
      decks: stateRef.current.decks.map((item) => (item.id === deck.id ? { ...item, enabled } : item)),
    });
    if (!enabled && deckId === deck.id) setDeckId('all');
  }

  const managingDeck = managingDeckId
    ? state.decks.find((deck) => deck.id === managingDeckId && !deck.builtin)
    : undefined;

  const nav = (
    <aside className="side-rail" aria-label="主导航">
      <button className="brand-mark" aria-label="回到今日" onClick={() => setView('today')}>人</button>
      <nav>
        {viewItems.map((item) => (
          <button key={item.key} className={`rail-link ${view === item.key ? 'active' : ''}`} aria-current={view === item.key ? 'page' : undefined} onClick={() => setView(item.key)}>
            <span aria-hidden="true">{item.icon}</span><b>{item.label}</b>
          </button>
        ))}
      </nav>
      <button className="avatar-button" aria-label="打开角色与数据设置" onClick={() => setShowSettings(true)}>
        {state.profile.name.slice(0, 1) || '旅'}
      </button>
    </aside>
  );

  return (
    <main className={`app-shell ${state.preferences.reduceMotion ? 'reduce-motion' : ''}`}>
      {nav}
      <section className="workspace">
        <header className="topbar">
          <button className="wordmark" onClick={() => setView('today')}><strong>人生副本</strong><span>LIFEQUEST</span></button>
          <div className="topbar-stats" aria-label="当前资源">
            <span><b>Lv.{level.level}</b> 等级</span>
            <span><b>{totals.xp}</b> XP</span>
            <span className="coin-stat"><b>◉ {totals.coins}</b> 金币</span>
          </div>
          <div className="topbar-actions">
            <button className={`privacy-pill ${storageHealthy ? '' : 'warning'}`} onClick={() => setShowSettings(true)}><i />{storageIssue ? '本机数据需恢复' : storageHealthy ? '已保存在本机' : '保存失败，请立即导出'}</button>
            <button className="icon-button" aria-label="角色与数据设置" onClick={() => setShowSettings(true)}>•••</button>
          </div>
        </header>

        {view === 'today' && (
          <div className="dashboard">
            <section className="primary-column">
              <div className="greeting-row">
                <div>
                  <p className="eyebrow">第 {Math.max(1, streak(state.ledger))} 章 · {weekdayLabel()}</p>
                  <h1>{greeting()}，{state.profile.name}。</h1>
                  <p>不用完成所有事，只要让今天向前一点。</p>
                </div>
                <button className="primary-button" onClick={() => setEditingTask('new')}>＋ 添加任务</button>
              </div>

              {currentFocus ? (
                <section className={`focus-card ${taskComplete(currentFocus, today) ? 'completed' : ''}`}>
                  <div className="focus-copy">
                    <span className="chapter-tag">{taskKindLabel[currentFocus.kind]} · {cadenceLabel[currentFocus.cadence]}</span>
                    <h2>{currentFocus.title}</h2>
                    <p>{currentFocus.minutes} 分钟 · {currentFocus.cadence === 'weekly' ? `本周 ${taskProgress(currentFocus, today)} / ${currentFocus.target}` : '今天最值得推进的一步'}</p>
                    <div className="focus-actions">
                      {currentFocus.cadence === 'weekly' && taskProgress(currentFocus, today) > 0 && (
                        <button className="ghost-button light" onClick={() => handleTaskUndo(currentFocus.id)}>− 撤销一次</button>
                      )}
                      <button
                        className="light-button"
                        disabled={currentFocus.cadence === 'weekly' && taskComplete(currentFocus, today)}
                        onClick={() => handleTaskToggle(currentFocus.id)}
                      >
                        {currentFocus.cadence === 'weekly'
                          ? taskComplete(currentFocus, today) ? '本周已达成' : '＋ 记录一次'
                          : taskComplete(currentFocus, today) ? '撤销完成' : '标记完成'}
                      </button>
                      <span>完成可得 <strong>{currentFocus.xp} XP · {currentFocus.coins} 金币</strong></span>
                    </div>
                  </div>
                  <div className="quest-orbit" aria-hidden="true"><div className="orbit-ring" /><div className="orbit-core">{taskComplete(currentFocus, today) ? '✓' : Math.max(1, currentFocus.target - taskProgress(currentFocus, today))}</div><span>{taskComplete(currentFocus, today) ? '主线完成' : '剩余进度'}</span></div>
                </section>
              ) : (
                <section className="focus-card empty-focus"><div className="focus-copy"><span className="chapter-tag">空白篇章</span><h2>今天想往哪里走一步？</h2><p>添加一个小到可以立刻开始的任务。</p><button className="light-button" onClick={() => setEditingTask('new')}>添加第一项任务</button></div></section>
              )}

              <section className="section-block">
                <div className="section-heading"><div><p className="eyebrow">任务日志</p><h2>今天与本周的行动</h2></div><span>{completedTasks} / {activeTasks.length} 达成</span></div>
                <div className="task-list">
                  {activeTasks.map((task) => {
                    const complete = taskComplete(task, today);
                    const progress = taskProgress(task, today);
                    return (
                      <article className={`task-row ${task.cadence === 'weekly' ? 'weekly' : ''} ${complete ? 'done' : ''}`} key={task.id}>
                        {task.cadence === 'weekly' ? (
                          <div className="task-stepper" role="group" aria-label={`${task.title}，当前进度 ${progress}/${task.target}`}>
                            <button disabled={progress === 0} aria-label={`撤销一次：${task.title}，当前 ${progress}/${task.target}`} onClick={() => handleTaskUndo(task.id)}>−</button>
                            <button disabled={complete} aria-label={`记录一次：${task.title}，当前 ${progress}/${task.target}`} onClick={() => handleTaskToggle(task.id)}>{complete ? '✓' : '+'}</button>
                          </div>
                        ) : (
                          <button className="task-check" aria-label={`${complete ? '撤销' : '完成'}：${task.title}`} aria-pressed={complete} onClick={() => handleTaskToggle(task.id)}>{complete ? '✓' : ''}</button>
                        )}
                        <span className={`kind-chip ${task.kind}`}>{taskKindLabel[task.kind]}</span>
                        <div><h3>{task.title}</h3><p>{cadenceLabel[task.cadence]} · {task.minutes} 分钟{task.cadence === 'weekly' ? ` · ${progress}/${task.target}` : ''}</p></div>
                        <strong>+{task.xp} XP</strong>
                        <button className="row-menu" aria-label={`编辑：${task.title}`} onClick={() => setEditingTask(task)}>•••</button>
                      </article>
                    );
                  })}
                  {!activeTasks.length && <div className="empty-state"><span>□</span><h3>任务日志还是空的</h3><p>从一件 2 分钟就能开始的小事写起。</p></div>}
                </div>
              </section>

              <section className="adventure-preview">
                <div>
                  <p className="eyebrow">碎片时间传送门</p>
                  <h2>现在想刷短视频？先换一个 2 分钟世界。</h2>
                  <p>选择你有的时间，抽一张刚好装得下的现实行动。</p>
                </div>
                <div className="minute-picker" aria-label="选择冒险时长">
                  {[2, 5, 10, 15].map((minute) => <button key={minute} onClick={() => { setMinutes(minute); setAdventureMode('escape'); setView('adventure'); }}>{minute}<small>分钟</small></button>)}
                </div>
              </section>

              <section className="journal-card">
                <div className="section-heading"><div><p className="eyebrow">营火复盘</p><h2>为今天留下一点线索</h2></div><span>自动保存</span></div>
                <div className="mood-line">
                  <span>此刻能量</span>
                  {[1, 2, 3, 4, 5].map((value) => <button key={value} className={journal.mood === value ? 'active' : ''} aria-label={`能量 ${value} / 5`} onClick={() => updateJournal({ mood: value })}>{value}</button>)}
                </div>
                <div className="form-grid">
                  <label className="field"><span>今日称号</span><input value={journal.title} onChange={(event) => updateJournal({ title: event.target.value.slice(0, 120) })} placeholder="例如：低电量也行动的人" /></label>
                  <label className="field"><span>明日种子</span><input value={journal.tomorrowSeed} onChange={(event) => updateJournal({ tomorrowSeed: event.target.value.slice(0, 240) })} placeholder="明天最小的一步是什么？" /></label>
                </div>
                <label className="field"><span>复盘笔记</span><textarea value={journal.note} onChange={(event) => updateJournal({ note: event.target.value.slice(0, 3000) })} placeholder="什么让你恢复了一点？哪张卡最有用？" /></label>
              </section>
            </section>

            <aside className="status-column">
              <section className="player-card">
                <div className="player-head"><div className="player-avatar">{state.profile.name.slice(0, 1) || '旅'}</div><div><p>{state.profile.title}</p><h2>Lv. {level.level}</h2></div><span className="level-badge">{level.level < 3 ? '新手村' : level.level < 7 ? '探索中' : '远行者'}</span></div>
                <div className="xp-line"><span><b>{level.current}</b> / {level.needed} XP</span><b>{level.percent}%</b></div>
                <div className="progress-track" role="progressbar" aria-label="升级进度" aria-valuemin={0} aria-valuemax={level.needed} aria-valuenow={level.current}><i style={{ width: `${level.percent}%` }} /></div>
                <div className="stat-grid">
                  <div><span>连续行动</span><strong>🔥 {streak(state.ledger)} 天</strong></div>
                  <div><span>持有金币</span><strong>◉ {totals.coins}</strong></div>
                  <div><span>手机逃脱</span><strong>↗ {totalEscapes} 次</strong></div>
                  <div><span>今日 XP</span><strong>＋ {dayXp(state.ledger, today)}</strong></div>
                </div>
              </section>

              <section className="boss-card">
                <div className="section-heading compact"><div><p className="eyebrow">今日 Boss</p><h2>{state.boss.name}</h2></div><span className="danger-dot">{bossHealth ? '活跃' : '已击退'}</span></div>
                <p>反制技能：{state.boss.counter}</p>
                <div className="boss-health" role="progressbar" aria-label="今日 Boss 击退进度" aria-valuemin={0} aria-valuemax={5} aria-valuenow={5 - bossHealth} aria-valuetext={`已削减 ${5 - bossHealth} / 5 点生命`}>{[0, 1, 2, 3, 4].map((part) => <i key={part} className={part >= bossHealth ? 'empty' : ''} />)}</div>
                <button className="text-button" onClick={() => { setMinutes(2); setAdventureMode('escape'); setView('adventure'); }}>使用反制卡 →</button>
              </section>

              <section className="goal-card">
                <p className="eyebrow">本周坐标</p>
                <h2>{state.goals.weekly}</h2>
                <button className="text-button" onClick={() => setShowSettings(true)}>编辑目标 →</button>
              </section>

              <section className="reward-card">
                <span className="ticket-mark" aria-hidden="true">✦</span>
                <p className="eyebrow">下一份现实奖励</p>
                <h2>{nextReward?.title ?? state.goals.reward}</h2>
                {nextReward ? (
                  <>
                    <p>{totals.coins >= nextReward.cost ? '已经可以兑换，挑一个合适的时刻去领取。' : `还差 ${nextReward.cost - totals.coins} 金币 · ${rewardCategoryLabel[nextReward.category]}`}</p>
                    <div className="reward-progress" role="progressbar" aria-label={`${nextReward.title} 兑换进度`} aria-valuemin={0} aria-valuemax={nextReward.cost} aria-valuenow={Math.min(totals.coins, nextReward.cost)}><i style={{ width: `${Math.min(100, Math.round((totals.coins / nextReward.cost) * 100))}%` }} /></div>
                  </>
                ) : <p>商店还没有奖励，先为未来的自己准备一份期待。</p>}
                <button onClick={() => nextReward ? setView('rewards') : setEditingReward('new')}>{nextReward ? '查看奖励商店 →' : '添加第一份奖励 →'}</button>
              </section>
            </aside>
          </div>
        )}

        {view === 'adventure' && (
          <div className="view-page">
            <header className="view-hero adventure-hero">
              <div><p className="eyebrow">微冒险抽卡台</p><h1>把碎片时间变成<br />一次真实的前进。</h1><p>按时间、精力、场景和主题匹配。跳过没有惩罚，也不会无限刺激你继续抽。</p></div>
              <div className="mode-switch" aria-label="冒险模式">
                {([['escape', '逃离刷屏'], ['learn', '学习一刻'], ['explore', '随心探索']] as const).map(([key, label]) => <button key={key} aria-pressed={adventureMode === key} className={adventureMode === key ? 'active' : ''} onClick={() => { setAdventureMode(key); if (key === 'learn' && deckId === 'deck_escape') setDeckId('all'); }}>{key === 'learn' && dueReviews > 0 ? `${label} · ${dueReviews} 待复习` : label}</button>)}
              </div>
            </header>

            <div className="adventure-layout">
              <section className="draw-panel">
                {adventureMode === 'learn' && (
                  <div className={`review-summary ${dueReviews ? 'has-due' : ''}`}>
                    <strong>{dueReviews ? `${dueReviews} 张学习卡到期` : '今天没有到期卡'}</strong>
                    <span>{dueReviews ? '当前卡组范围会先安排到期复习，再遇见新内容。' : '当前范围可抽一张新卡，完成后选择下次复习节奏。'}</span>
                  </div>
                )}
                <div className="draw-controls">
                  <div className="control-group"><span>我有</span><div className="segmented" role="group" aria-label="可用时间">{[2, 5, 10, 15].map((value) => <button key={value} aria-pressed={minutes === value} className={minutes === value ? 'active' : ''} onClick={() => setMinutes(value)}>{value} 分</button>)}</div></div>
                  <label className="compact-field"><span>当前精力</span><select value={energy} onChange={(event) => setEnergy(event.target.value as Energy)}><option value="low">低电量</option><option value="medium">中等</option><option value="high">充足</option><option value="any">都可以</option></select></label>
                  <label className="compact-field"><span>所在场景</span><select value={context} onChange={(event) => setContext(event.target.value as AdventureContext)}><option value="any">不限</option><option value="home">在家</option><option value="desk">桌边</option><option value="outdoors">户外</option></select></label>
                  <label className="compact-field"><span>卡组</span><select value={deckId} onChange={(event) => setDeckId(event.target.value)}><option value="all">所有已启用卡组</option>{state.decks.filter((deck) => deck.enabled && (adventureMode !== 'learn' || deck.id !== 'deck_escape')).map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}</select></label>
                </div>

                <article className={`drawn-card ${currentRun?.status === 'completed' ? 'is-complete' : ''}`}>
                  {currentRun ? (
                    <>
                      <div className="card-topline"><span>{currentRun.card.category}</span><b>{currentRun.card.minutes} 分钟</b></div>
                      <div className="card-content"><p className="eyebrow">{currentRun.mode === 'escape' ? '现实传送卡' : currentRun.mode === 'learn' ? '学习火种卡' : '微冒险卡'}</p><h2>{currentRun.card.title}</h2><p>{currentRun.card.instruction}</p><div className="tag-row">{currentRun.card.tags.map((tag) => <span key={tag}>{tag}</span>)}</div></div>
                      <div className="match-note"><span>推荐理由</span><b>{currentRun.matchReason}</b></div>
                      {currentRun.status !== 'drawn' && <p className={`card-settlement ${currentRun.status}`} role="status">{currentRun.status === 'completed' ? '✓ 已完成并结算奖励' : '已跳过，没有惩罚'}</p>}
                      {currentRun.mode === 'learn' && currentRun.status === 'completed' && !currentRun.learningRating && (
                        <fieldset className="learning-feedback">
                          <legend>这次回忆感觉如何？</legend>
                          <p>只影响下次推荐，不影响已经获得的奖励。</p>
                          <div>
                            <button onClick={() => rateCurrentLearning('again')}><strong>还要练</strong><span>1 天后</span></button>
                            <button onClick={() => rateCurrentLearning('growing')}><strong>有点会</strong><span>至少 3 天后</span></button>
                            <button onClick={() => rateCurrentLearning('mastered')}><strong>掌握了</strong><span>至少 7 天后</span></button>
                          </div>
                        </fieldset>
                      )}
                      {currentRun.mode === 'learn' && currentRun.status === 'completed' && currentRun.learningRating && currentRun.nextReviewDate && (
                        <p className="learning-plan"><strong>{learningRatingLabel(currentRun.learningRating)}</strong> · 下次复习 {new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(parseLocalDate(currentRun.nextReviewDate))}</p>
                      )}
                      <footer className="card-actions">
                        {currentRun.status === 'drawn' ? (
                          <><button className="ghost-button light" onClick={passCard}>这张不合适</button><button className="light-button" onClick={finishCard}>完成 · +{currentRun.card.xp} XP</button></>
                        ) : currentRun.status === 'completed' ? (
                          <><button className="ghost-button light" onClick={drawCard}>再来一张</button><button className="light-button" onClick={() => setView('today')}>收下进度，回到今日</button></>
                        ) : (
                          <><button className="ghost-button light" onClick={() => setView('today')}>暂时结束</button><button className="light-button" onClick={drawCard}>换一张</button></>
                        )}
                      </footer>
                    </>
                  ) : (
                    <div className="card-empty"><span className="portal-symbol">◇</span><p className="eyebrow">现实世界正在加载</p><h2>你会抽到什么？</h2><p>先告诉我你现在拥有的时间和精力。</p><button className="light-button" onClick={drawCard}>抽一张微冒险</button></div>
                  )}
                </article>
                {currentRun?.status === 'drawn' && <button className="draw-again" onClick={drawCard}>直接换一张（当前卡将记为跳过）</button>}
                {!currentRun && <button className="draw-again" onClick={drawCard}>也可以按这里抽卡</button>}
              </section>

              <aside className="deck-library">
                <div className="section-heading"><div><p className="eyebrow">卡组书架</p><h2>启用的世界</h2></div><button className="small-button" onClick={() => setCardEditor({})}>＋ 制作卡牌</button></div>
                <div className="deck-list">
                  {state.decks.map((deck) => {
                    const count = state.cards.filter((card) => card.deckId === deck.id).length;
                    return (
                      <article className="deck-row" key={deck.id}>
                        <i style={{ background: deck.accent }} />
                        <div><h3>{deck.name}</h3><p>{count} 张 · {deck.builtin ? '内置' : '自定义'}</p></div>
                        {!deck.builtin && <div className="deck-row-actions"><button className="mini-icon" aria-label={`管理 ${deck.name}`} onClick={() => setManagingDeckId(deck.id)}>✎</button><button className="mini-icon" aria-label={`导出 ${deck.name}`} onClick={() => exportDeck(deck)}>↓</button></div>}
                        <label className="tiny-switch"><input type="checkbox" aria-label={`${deck.enabled ? '停用' : '启用'}卡组：${deck.name}`} checked={deck.enabled} onChange={(event) => setDeckEnabled(deck, event.target.checked)} /><span /></label>
                      </article>
                    );
                  })}
                </div>
                <div className="library-actions"><button className="secondary-button" onClick={() => importRef.current?.click()}>导入卡组 JSON</button><button className="ghost-button" onClick={() => setCardEditor({})}>创建学习卡</button></div>
              </aside>
            </div>

            <section className="history-strip">
              <div className="section-heading"><div><p className="eyebrow">最近抽取</p><h2>冒险足迹</h2></div><span>{state.adventureRuns.filter((run) => run.status === 'completed').length} 张已完成</span></div>
              <div className="history-grid">
                {state.adventureRuns.slice(0, 6).map((run) => <article key={run.id}><span className={run.status}>{run.status === 'completed' ? '✓' : run.status === 'skipped' ? '↷' : '…'}</span><div><h3>{run.card.title}</h3><p>{new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(run.startedAt))} · {run.card.minutes} 分钟{run.learningRating ? ` · ${learningRatingLabel(run.learningRating)}` : ''}{run.nextReviewDate ? ` · ${run.nextReviewDate} 复习` : ''}</p></div></article>)}
                {!state.adventureRuns.length && <div className="empty-state compact"><span>◇</span><p>抽出的第一张卡会出现在这里。</p></div>}
              </div>
            </section>
          </div>
        )}

        {view === 'rewards' && (
          <div className="view-page">
            <header className="view-hero rewards-hero">
              <div><p className="eyebrow">现实奖励商店</p><h1>把努力兑换成<br />真实世界的好东西。</h1><p>奖励不是休息的许可，而是一封寄给未来自己的邀请函。</p></div>
              <div className="wallet-card"><span>当前余额</span><strong>◉ {totals.coins}</strong><p>完成任务和微冒险即可获得金币</p></div>
            </header>

            <section className="reward-inbox">
              <div>
                <p className="eyebrow">成就奖励箱</p>
                <h2>{readyAchievements.length ? `${readyAchievements.length} 份奖励等待领取` : '所有已解锁奖励都已领取'}</h2>
                <p>{claimedAchievements} / {achievements.length} 项成就奖励已领取。先看见自己的路，再决定何时收下奖励。</p>
              </div>
              {readyAchievements.length ? (
                <div className="inbox-rewards">
                  {readyAchievements.slice(0, 3).map((achievement) => <button key={achievement.id} onClick={() => collectAchievement(achievement.id)}><span>{achievement.icon}</span><b>{achievement.title}</b><small>领取 +{achievement.xp} XP · +{achievement.coins} 金币</small></button>)}
                  {readyAchievements.length > 3 && <button className="inbox-more" onClick={() => setView('journey')}>还有 {readyAchievements.length - 3} 项 →</button>}
                </div>
              ) : <button className="secondary-button" onClick={() => setView('journey')}>查看成就进度</button>}
            </section>

            <section className="shop-section">
              <div className="section-heading"><div><p className="eyebrow">奖励货架</p><h2>想为自己准备什么？</h2></div><button className="primary-button" onClick={() => setEditingReward('new')}>＋ 添加奖励</button></div>
              <div className="shop-toolbar">
                <div className="filter-pills" role="group" aria-label="奖励状态筛选">
                  {([['active', '全部在架'], ['affordable', '可兑换'], ['locked', '积累中'], ['archived', '已归档']] as const).map(([value, label]) => <button key={value} aria-pressed={shopStatus === value} className={shopStatus === value ? 'active' : ''} onClick={() => setShopStatus(value)}>{label}</button>)}
                </div>
                <label><span>分类</span><select value={shopCategory} onChange={(event) => setShopCategory(event.target.value as 'all' | RewardCategory)}><option value="all">全部分类</option>{Object.entries(rewardCategoryLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label><span>排序</span><select value={shopSort} onChange={(event) => setShopSort(event.target.value as typeof shopSort)}><option value="recommended">优先可兑换</option><option value="low">价格从低到高</option><option value="high">价格从高到低</option><option value="newest">最近添加</option></select></label>
              </div>
              <div className="shop-grid">
                {visibleShop.map((item) => {
                  const affordable = totals.coins >= item.cost;
                  const progress = Math.min(100, Math.round((totals.coins / item.cost) * 100));
                  return (
                    <article className={`shop-card ${item.active ? '' : 'archived'} ${affordable && item.active ? 'affordable' : ''}`} key={item.id} style={{ '--shop-accent': item.accent } as React.CSSProperties}>
                      <div className="shop-card-top"><span className="shop-symbol">✦</span><span className="category-chip">{rewardCategoryLabel[item.category]}</span></div>
                      <div><p className="eyebrow">{item.active ? affordable ? '现在可兑换' : '正在积累' : '已归档'}</p><h2>{item.title}</h2><p>{item.description || '为这份奖励写下一条具体的领取方式。'}</p></div>
                      <div className="shop-cost-line"><span>◉ {Math.min(totals.coins, item.cost)} / {item.cost}</span><b>{item.active ? affordable ? '已经解锁' : `还差 ${item.cost - totals.coins}` : '不可兑换'}</b></div>
                      <div className="shop-progress" role="progressbar" aria-label={`${item.title} 兑换进度`} aria-valuemin={0} aria-valuemax={item.cost} aria-valuenow={Math.min(totals.coins, item.cost)}><i style={{ width: `${progress}%` }} /></div>
                      <footer><strong>◉ {item.cost}</strong>{item.active ? <button disabled={!affordable} onClick={() => redeem(item)}>{affordable ? '兑换奖励' : '继续积累'}</button> : <button onClick={() => toggleRewardActive(item)}>重新上架</button>}</footer>
                      <button className="edit-reward" aria-label={`编辑奖励：${item.title}`} onClick={() => setEditingReward(item)}>编辑</button>
                    </article>
                  );
                })}
                {!visibleShop.length && <div className="empty-state shop-empty"><span>✦</span><h3>这个筛选下还没有奖励</h3><p>换一个筛选，或为未来的自己添加一份具体期待。</p></div>}
              </div>
            </section>

            <section className="coupon-section">
              <div className="section-heading"><div><p className="eyebrow">奖励背包</p><h2>已兑换的奖励券</h2></div><span>{state.redemptions.filter((item) => item.status === 'pending').length} 张待领取</span></div>
              <div className="filter-pills coupon-filters" role="group" aria-label="奖励券状态筛选">{([['pending', '待领取'], ['used', '已领取'], ['cancelled', '已取消'], ['all', '全部']] as const).map(([value, label]) => <button key={value} aria-pressed={couponFilter === value} className={couponFilter === value ? 'active' : ''} onClick={() => setCouponFilter(value)}>{label} {value === 'all' ? state.redemptions.length : state.redemptions.filter((item) => item.status === value).length}</button>)}</div>
              <div className="coupon-list">
                {visibleCoupons.map((item) => (
                  <article className={`coupon-row ${item.status}`} key={item.id}>
                    <div className="coupon-punch" aria-hidden="true" />
                    <span className="ticket-mini">✦</span>
                    <div><h3>{item.itemTitle}</h3><p>{item.itemDescription || '没有附加领取说明'}</p><small>{item.status === 'pending' ? '等待在现实世界领取' : item.status === 'used' ? '已经领取' : '已取消并退款'} · {new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' }).format(new Date(item.usedAt ?? item.cancelledAt ?? item.createdAt))}</small></div>
                    <strong>◉ {item.cost}</strong>
                    {item.status === 'pending' && <div className="coupon-actions"><button onClick={() => { if (window.confirm(`确认已经领取“${item.itemTitle}”了吗？`)) updateRedemption(item.id, 'use'); }}>标记已领取</button><button className="ghost-button" onClick={() => { if (window.confirm(`取消兑换“${item.itemTitle}”并退回 ${item.cost} 金币吗？`)) updateRedemption(item.id, 'cancel'); }}>取消兑换</button></div>}
                  </article>
                ))}
                {!visibleCoupons.length && <div className="empty-state"><span>✦</span><h3>{state.redemptions.length ? '这个分类暂时为空' : '背包里还没有奖励券'}</h3><p>慢慢积累，不必急着把每一枚金币花掉。</p></div>}
              </div>
            </section>
          </div>
        )}

        {view === 'journey' && (
          <div className="view-page">
            <header className="view-hero journey-hero">
              <div><p className="eyebrow">成长旅程</p><h1>不是打卡纪录，<br />是你走过的路。</h1><p>这里记录行动，不记录失败。没有行动的日子也只是空白，不是扣分。</p></div>
              <div className="journey-score"><span>累计经验</span><strong>{totals.xp}</strong><p>Lv.{level.level} · 连续 {streak(state.ledger)} 天</p></div>
            </header>

            <section className="growth-overview">
              <div className="growth-kpis">
                <article><span>本期有效 XP</span><strong>+{growth.earnedXp}</strong><small>{growth.xpDelta > 0 ? `比前一期多 ${growth.xpDelta}` : growth.xpDelta < 0 ? `比前一期少 ${Math.abs(growth.xpDelta)}` : '与前一期持平'}</small></article>
                <article><span>完成行动</span><strong>{growth.actionCount}</strong><small>前一期 {growth.previousActionCount} 次</small></article>
                <article><span>行动日</span><strong>{growth.activeDays}</strong><small>{growth.windowDays} 天窗口内</small></article>
                <article><span>最佳一天</span><strong>{growth.bestDay?.totalXp ?? 0}</strong><small>{growth.bestDay ? new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(new Date(`${growth.bestDay.date}T12:00:00`)) : '还没有行动记录'}</small></article>
              </div>

              <article className="chart-card growth-card">
                <div className="section-heading">
                  <div><p className="eyebrow">有效成长归因</p><h2>{growthWindow} 天行动曲线</h2></div>
                  <div className="window-switch" role="group" aria-label="成长曲线时间范围">{([7, 28] as const).map((value) => <button key={value} aria-pressed={growthWindow === value} className={growthWindow === value ? 'active' : ''} onClick={() => setGrowthWindow(value)}>近 {value} 天</button>)}</div>
                </div>
                <div className="growth-legend"><span><i className="task" />任务 XP</span><span><i className="adventure" />冒险 XP</span><span><i className="bonus" />成就奖励</span></div>
                <div className={`growth-chart days-${growthWindow}`} role="list" tabIndex={0} aria-label={`近 ${growthWindow} 天每日成长明细`}>
                  {growth.days.map((day, index) => {
                    const height = growth.maxDayXp ? Math.round((day.totalXp / growth.maxDayXp) * 100) : 0;
                    const showLabel = growthWindow === 7 || index % 7 === 0 || day.date === today;
                    return (
                      <div key={day.date} className={`growth-column ${day.date === today ? 'today' : ''}`} role="listitem" aria-label={`${day.date}：任务 ${day.taskXp} XP，冒险 ${day.adventureXp} XP，成就 ${day.bonusXp} XP`}>
                        <span>{day.totalXp || ''}</span>
                        <div className="growth-bar" style={{ height: `${height}%` }}>
                          {day.bonusXp > 0 && <i className="bonus" style={{ flex: day.bonusXp }} />}
                          {day.adventureXp > 0 && <i className="adventure" style={{ flex: day.adventureXp }} />}
                          {day.taskXp > 0 && <i className="task" style={{ flex: day.taskXp }} />}
                        </div>
                        <b>{showLabel ? new Intl.DateTimeFormat('zh-CN', growthWindow === 7 ? { weekday: 'short' } : { month: 'numeric', day: 'numeric' }).format(new Date(`${day.date}T12:00:00`)) : ''}</b>
                      </div>
                    );
                  })}
                </div>
                {!growth.earnedXp && <p className="chart-empty-note">这段时间还没有有效行动；第一步出现后，曲线会从这里长出来。</p>}
              </article>

              <div className="growth-detail-grid">
                <article className="composition-card">
                  <p className="eyebrow">行动构成</p><h2>能量去了哪里</h2>
                  <div className="composition-bar" aria-label={`任务 ${growth.taskXp} XP，冒险 ${growth.adventureXp} XP`}>
                    <i className="task" style={{ width: `${growthActionXp ? Math.round((growth.taskXp / growthActionXp) * 100) : 0}%` }} />
                    <i className="adventure" style={{ width: `${growthActionXp ? Math.round((growth.adventureXp / growthActionXp) * 100) : 0}%` }} />
                  </div>
                  <div className="composition-stats"><span><i className="task" /><b>{growth.taskXp}</b> 任务 XP</span><span><i className="adventure" /><b>{growth.adventureXp}</b> 冒险 XP</span><span><i className="bonus" /><b>{growth.bonusXp}</b> 成就 XP</span></div>
                </article>
                <article className="cumulative-card">
                  <p className="eyebrow">累计曲线</p><h2>一步一步成为现在</h2>
                  <div className="cumulative-ridge" aria-label={`截至今天累计 ${growth.days.at(-1)?.cumulativeXp ?? totals.xp} XP`}>
                    {growth.days.map((day) => <i key={day.date} title={`${day.date} · ${day.cumulativeXp} XP`} style={{ height: `${Math.max(2, Math.round((day.cumulativeXp / growthMaxCumulative) * 100))}%` }} />)}
                  </div>
                  <p>从 {growth.days[0]?.cumulativeXp ?? 0} XP 到 {growth.days.at(-1)?.cumulativeXp ?? totals.xp} XP。撤销的行动不会留下虚假成长。</p>
                </article>
              </div>
            </section>

            <section className="achievement-section">
              <div className="section-heading"><div><p className="eyebrow">成就星图</p><h2>不是贴纸，是走过的证据</h2></div><span>{achievements.filter((achievement) => achievement.status !== 'locked').length} / {achievements.length} 已解锁 · {readyAchievements.length} 待领取</span></div>
              <div className="achievement-grid">
                {achievements.map((achievement) => (
                  <article className={`achievement-card ${achievement.status} tier-${achievement.tier}`} key={achievement.id}>
                    <div className="achievement-head"><span>{achievement.icon}</span><div><small>{achievement.tier === 'gold' ? '金阶' : achievement.tier === 'silver' ? '银阶' : '铜阶'} · {achievement.category === 'action' ? '行动' : achievement.category === 'adventure' ? '冒险' : achievement.category === 'learning' ? '学习' : achievement.category === 'reflection' ? '复盘' : '兑现'}</small><h3>{achievement.title}</h3></div></div>
                    <p>{achievement.description}</p>
                    <div className="achievement-progress-line"><span>{achievement.status === 'locked' ? `${Math.min(achievement.value, achievement.target)} / ${achievement.target}` : '已经解锁'}</span><b>+{achievement.xp} XP · +{achievement.coins} 金币</b></div>
                    <div className="achievement-progress" role="progressbar" aria-label={`${achievement.title} 进度`} aria-valuemin={0} aria-valuemax={achievement.target} aria-valuenow={Math.min(achievement.value, achievement.target)}><i style={{ width: `${achievement.percent}%` }} /></div>
                    {achievement.status === 'ready' && <button onClick={() => collectAchievement(achievement.id)}>领取成就奖励</button>}
                    {achievement.status === 'claimed' && <span className="claimed-label">✓ 奖励已领取</span>}
                  </article>
                ))}
              </div>
            </section>

            <section className="ledger-section">
              <div className="section-heading"><div><p className="eyebrow">奖励账本</p><h2>每一次获得与花费都有来处</h2></div><button className="secondary-button" onClick={exportBackup}>导出全部数据</button></div>
              <div className="ledger-list">
                {state.ledger.slice(0, 30).map((entry) => <article key={entry.id}><span className={entry.coinDelta < 0 || entry.xpDelta < 0 ? 'negative' : 'positive'}>{entry.coinDelta < 0 || entry.xpDelta < 0 ? '−' : '+'}</span><div><h3>{entry.note}</h3><p>{new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(entry.createdAt))}</p></div><strong>{entry.xpDelta ? `${entry.xpDelta > 0 ? '+' : ''}${entry.xpDelta} XP` : ''}{entry.coinDelta ? ` ${entry.coinDelta > 0 ? '+' : ''}${entry.coinDelta} 金币` : ''}</strong></article>)}
                {!state.ledger.length && <div className="empty-state"><span>◷</span><h3>旅程刚刚开始</h3><p>完成一项任务后，第一条记录会出现在这里。</p></div>}
              </div>
            </section>
          </div>
        )}
      </section>

      <input ref={importRef} hidden type="file" accept=".json,.html,application/json,text/html" onChange={importFile} />
      {editingTask && <TaskEditor task={editingTask === 'new' ? undefined : editingTask} structureLocked={editingTask !== 'new' && taskStructureLocked(editingTask, state.ledger)} onSave={saveTask} onArchive={editingTask === 'new' ? undefined : () => archiveTask(editingTask.id)} onClose={() => setEditingTask(null)} />}
      {editingReward && <RewardEditor item={editingReward === 'new' ? undefined : editingReward} onClose={() => setEditingReward(null)} onSave={saveReward} onArchive={editingReward === 'new' ? undefined : () => toggleRewardActive(editingReward)} />}
      {cardEditor && <CardEditor decks={state.decks} card={cardEditor.card} initialDeckId={cardEditor.initialDeckId} onClose={() => setCardEditor(null)} onSave={saveCard} />}
      {managingDeck && <DeckManager key={managingDeck.id} deck={managingDeck} cards={state.cards.filter((card) => card.deckId === managingDeck.id)} onClose={() => setManagingDeckId(null)} onSave={saveDeck} onExport={() => exportDeck(managingDeck)} onAddCard={() => { setManagingDeckId(null); setCardEditor({ initialDeckId: managingDeck.id }); }} onEditCard={(card) => { setManagingDeckId(null); setCardEditor({ card }); }} onDeleteCard={deleteCard} onDeleteDeck={() => deleteDeck(managingDeck)} />}
      {showSettings && <SettingsModal state={state} storageIssue={storageIssue} onUpdate={(patch) => commit({ ...stateRef.current, ...patch })} onExport={exportBackup} onExportRaw={exportRawData} onImport={() => importRef.current?.click()} onReset={resetAll} onClose={() => setShowSettings(false)} />}
      {achievementNotice && <aside className="achievement-notice" role="status"><span>✦</span><div><b>新成就已解锁</b><p>{achievementNotice}</p></div><button aria-label="关闭成就提示" onClick={() => setAchievementNotice('')}>×</button></aside>}
      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </main>
  );
}
