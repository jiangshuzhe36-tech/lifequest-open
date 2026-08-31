import { APP_VERSION, SCHEMA_VERSION, type AdventureCard, type AppState, type Deck } from './types';

export const BUILTIN_DECKS: Deck[] = [
  {
    id: 'deck_escape',
    name: '逃离短视频',
    description: '把刷屏冲动换成一次短小、真实、无压力的行动。',
    accent: '#6d5ee8',
    builtin: true,
    enabled: true,
  },
  {
    id: 'deck_code',
    name: '编程火种',
    description: '用碎片时间练习阅读、推理、调试与小型创作。',
    accent: '#3ca37a',
    builtin: true,
    enabled: true,
  },
  {
    id: 'deck_music',
    name: '音乐练习室',
    description: '不追求完整练习，把耳朵、节奏和手感唤醒。',
    accent: '#d59626',
    builtin: true,
    enabled: true,
  },
  {
    id: 'deck_chem',
    name: '化学探索',
    description: '从生活现象和微型回忆练习进入化学世界。',
    accent: '#da6b55',
    builtin: true,
    enabled: true,
  },
];

const rewards: Record<number, { xp: number; coins: number }> = {
  2: { xp: 10, coins: 2 },
  5: { xp: 15, coins: 3 },
  10: { xp: 25, coins: 5 },
  15: { xp: 35, coins: 8 },
};

type CardSeed = Omit<AdventureCard, 'id' | 'xp' | 'coins'> & { id?: string; xp?: number; coins?: number };

function card(seed: CardSeed): AdventureCard {
  const reward = rewards[seed.minutes] ?? { xp: 15, coins: 3 };
  const slug = `${seed.deckId}_${seed.title}`.replace(/\s+/g, '_');
  return { ...reward, ...seed, id: seed.id ?? slug };
}

export const BUILTIN_CARDS: AdventureCard[] = [
  card({ deckId: 'deck_escape', title: '现实锚点', instruction: '放下手机，找到身边 5 个同色物体，并说出它们的名字。', minutes: 2, energy: 'low', context: 'any', category: '觉察', tags: ['无手机', '感官'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '水元素补给', instruction: '去喝一杯水。只做这件事，不顺手带走手机。', minutes: 2, energy: 'low', context: 'home', category: '恢复', tags: ['补给', '身体'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '五声侦察', instruction: '闭眼 30 秒，分辨并记住 5 种声音。', minutes: 2, energy: 'low', context: 'any', category: '觉察', tags: ['感官', '现实连接'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '桌面三连', instruction: '把眼前 3 个物品放回它们该在的位置。', minutes: 2, energy: 'low', context: 'desk', category: '整理', tags: ['环境', '启动'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '逃避命名', instruction: '在纸上补完一句：我现在真正想逃避的是____。', minutes: 5, energy: 'low', context: 'desk', category: '觉察', tags: ['情绪', '纸笔'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '无手机巡逻', instruction: '不带手机离开座位，走到门口、窗边或楼下再回来。', minutes: 5, energy: 'medium', context: 'any', category: '探索', tags: ['移动', '离屏'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '呼吸回血', instruction: '吸气 4 秒、停 2 秒、呼气 6 秒，重复 5 轮。', minutes: 5, energy: 'low', context: 'any', category: '恢复', tags: ['呼吸', '低电量'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '真实问候', instruction: '给身边的人一句真诚问候；如果独处，就写一张稍后要送出的便签。', minutes: 5, energy: 'medium', context: 'any', category: '连接', tags: ['社交', '温柔'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '十分钟散步', instruction: '让身体移动 10 分钟，不记录数据，不追求速度。', minutes: 10, energy: 'medium', context: 'outdoors', category: '身体', tags: ['运动', '离线'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '读五页', instruction: '读纸书 5 页，不做笔记也可以，只让注意力慢下来。', minutes: 10, energy: 'low', context: 'home', category: '学习', tags: ['阅读', '专注'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '迷你创作', instruction: '写一段文字或画一个很丑的小图，完成比好看重要。', minutes: 15, energy: 'medium', context: 'desk', category: '创造', tags: ['创作', '输出'], noPhone: true }),
  card({ deckId: 'deck_escape', title: '附近地图探索', instruction: '走一条平时不会走的小路，找出一个从未注意的细节。', minutes: 15, energy: 'medium', context: 'outdoors', category: '探索', tags: ['现实冒险', '好奇'], noPhone: true }),

  card({ deckId: 'deck_code', title: '读懂一个函数', instruction: '打开正在学的代码，只选一个函数，用自己的话写下输入、输出和关键一步。', minutes: 5, energy: 'low', context: 'desk', category: '编程', tags: ['阅读代码', '解释'], noPhone: false }),
  card({ deckId: 'deck_code', title: '变量追踪', instruction: '选 5 行代码，在纸上写出每一行执行后变量的值。', minutes: 5, energy: 'medium', context: 'desk', category: '编程', tags: ['推理', '纸笔'], noPhone: true }),
  card({ deckId: 'deck_code', title: '错误猜想', instruction: '挑一个报错，先不搜索，写下最可能的 3 个原因，再验证其中一个。', minutes: 10, energy: 'medium', context: 'desk', category: '编程', tags: ['调试', '假设'], noPhone: false }),
  card({ deckId: 'deck_code', title: '最小可运行', instruction: '把正在学的概念缩成一个不超过 15 行、可以运行的小例子。', minutes: 15, energy: 'high', context: 'desk', category: '编程', tags: ['实践', '输出'], noPhone: false }),
  card({ deckId: 'deck_code', title: '术语闪回', instruction: '不看资料，写出今天遇到的 3 个术语和自己的解释，再核对。', minutes: 5, energy: 'low', context: 'any', category: '编程', tags: ['回忆', '概念'], noPhone: true }),
  card({ deckId: 'deck_code', title: '测试边界', instruction: '给一个函数想出空值、最小值、最大值三种测试输入。', minutes: 10, energy: 'medium', context: 'desk', category: '编程', tags: ['测试', '边界'], noPhone: true }),
  card({ deckId: 'deck_code', title: '微型重构', instruction: '只改一个变量名或抽出一个小函数，让代码意图更清楚，然后停下。', minutes: 10, energy: 'medium', context: 'desk', category: '编程', tags: ['重构', '可读性'], noPhone: false }),
  card({ deckId: 'deck_code', title: '两分钟伪代码', instruction: '不用打开编辑器，用三到五行中文写出下一步算法。', minutes: 2, energy: 'low', context: 'any', category: '编程', tags: ['规划', '伪代码'], noPhone: true }),

  card({ deckId: 'deck_music', title: '节奏敲击', instruction: '选一个四拍节奏，用手敲 8 遍：先慢、再稳，不追求快。', minutes: 2, energy: 'low', context: 'any', category: '音乐', tags: ['节奏', '无乐器'], noPhone: true }),
  card({ deckId: 'deck_music', title: '单音聆听', instruction: '弹或唱一个音，让它自然消失；描述音量、音色和余韵。', minutes: 2, energy: 'low', context: 'home', category: '音乐', tags: ['听觉', '音色'], noPhone: true }),
  card({ deckId: 'deck_music', title: '困难小节慢放', instruction: '只练最难的两小节，速度减半，连续准确 3 次就停。', minutes: 10, energy: 'medium', context: 'home', category: '音乐', tags: ['练习', '慢速'], noPhone: true }),
  card({ deckId: 'deck_music', title: '旋律回忆', instruction: '合上谱子，唱出或哼出刚练过的一小段，再打开核对。', minutes: 5, energy: 'medium', context: 'any', category: '音乐', tags: ['回忆', '旋律'], noPhone: true }),
  card({ deckId: 'deck_music', title: '四小节即兴', instruction: '用 3 个音做一段四小节即兴，录不录都可以。', minutes: 5, energy: 'medium', context: 'home', category: '音乐', tags: ['即兴', '创作'], noPhone: true }),
  card({ deckId: 'deck_music', title: '完整一次，不回头', instruction: '从头到尾演奏一小段，中间出错也不停，结束后只记一个改进点。', minutes: 15, energy: 'high', context: 'home', category: '音乐', tags: ['完整性', '复盘'], noPhone: true }),

  card({ deckId: 'deck_chem', title: '元素三连', instruction: '随便选一个元素，回忆它的符号、原子序数和一种常见用途。', minutes: 2, energy: 'low', context: 'any', category: '化学', tags: ['元素', '回忆'], noPhone: true }),
  card({ deckId: 'deck_chem', title: '厨房里的变化', instruction: '观察身边一种食物变化，判断更像物理变化还是化学变化，并说出理由。', minutes: 5, energy: 'low', context: 'home', category: '化学', tags: ['生活化学', '判断'], noPhone: true }),
  card({ deckId: 'deck_chem', title: '配平方程式', instruction: '选一条基础反应式，先数原子再配平；完成后解释为什么系数不能改成下标。', minutes: 10, energy: 'medium', context: 'desk', category: '化学', tags: ['方程式', '练习'], noPhone: true }),
  card({ deckId: 'deck_chem', title: '粒子视角', instruction: '画出溶解、融化或蒸发其中一个过程前后的粒子示意图。', minutes: 10, energy: 'medium', context: 'desk', category: '化学', tags: ['模型', '绘图'], noPhone: true }),
  card({ deckId: 'deck_chem', title: '概念对比', instruction: '用两列写出酸与碱、氧化与还原或原子与离子的三个差异。', minutes: 5, energy: 'low', context: 'desk', category: '化学', tags: ['对比', '概念'], noPhone: true }),
  card({ deckId: 'deck_chem', title: '解释一个现象', instruction: '选择铁生锈、肥皂去油或汽水冒泡，用 3 句话做一个化学解释。', minutes: 15, energy: 'high', context: 'desk', category: '化学', tags: ['解释', '生活现象'], noPhone: true }),
];

export function createDefaultState(now = new Date()): AppState {
  const timestamp = now.toISOString();
  return {
    format: 'lifequest-backup',
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    updatedAt: timestamp,
    profile: { name: '冒险者', title: '现实探索者' },
    goals: {
      main: '完成一个真正重要的小成果',
      weekly: '连续 5 天，用微行动代替一次无意识刷屏',
      reward: '去一家没去过的咖啡馆',
    },
    boss: {
      name: '短视频沼泽',
      counter: '手机放远，然后抽一张 2 分钟卡',
    },
    preferences: { weekStartsOn: 1, reduceMotion: false },
    tasks: [
      { id: 'task_main_seed', title: '完成今天最重要工作的一小步', kind: 'main', cadence: 'daily', target: 1, xp: 50, coins: 5, minutes: 25, createdAt: timestamp, checkIns: [], archived: false },
      { id: 'task_read_seed', title: '读 10 页书', kind: 'learning', cadence: 'daily', target: 1, xp: 20, coins: 2, minutes: 15, createdAt: timestamp, checkIns: [], archived: false },
      { id: 'task_recover_seed', title: '离开屏幕散步 10 分钟', kind: 'recovery', cadence: 'daily', target: 1, xp: 15, coins: 2, minutes: 10, createdAt: timestamp, checkIns: [], archived: false },
      { id: 'task_weekly_seed', title: '本周完成 3 次专注学习', kind: 'side', cadence: 'weekly', target: 3, xp: 60, coins: 8, minutes: 25, createdAt: timestamp, checkIns: [], archived: false },
    ],
    ledger: [],
    decks: BUILTIN_DECKS.map((deck) => ({ ...deck })),
    cards: BUILTIN_CARDS.map((item) => ({ ...item, tags: [...item.tags] })),
    adventureRuns: [],
    achievementUnlocks: [],
    shop: [
      { id: 'reward_drink', title: '喜欢的饮品', description: '认真喝完一杯喜欢的饮品，让休息本身成为休息。', cost: 30, category: 'treat', accent: '#ffdc8a', active: true, createdAt: timestamp },
      { id: 'reward_book', title: '一本新书', description: '选一本真正想读的书，不要求立刻读完。', cost: 80, category: 'growth', accent: '#c8f3df', active: true, createdAt: timestamp },
      { id: 'reward_trip', title: '半日小探索', description: '留半天去一个没走过的地方，收集真实世界的新鲜感。', cost: 160, category: 'experience', accent: '#d9d2ff', active: true, createdAt: timestamp },
    ],
    redemptions: [],
    journals: [],
  };
}
