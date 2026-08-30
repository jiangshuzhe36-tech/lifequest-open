# 人生副本 · LifeQuest

把生活玩成一场值得期待的冒险。

人生副本是一个本地优先、隐私友好的开源游戏化生活面板。它把日常行动组织成任务、微冒险、成长记录和现实奖励，尤其适合用碎片时间替代无意识刷短视频，并把编程、音乐、化学等学习内容拆成可以立刻开始的小卡牌。

[在线体验（当前为站点所有者私有预览）](https://lifequest-open.jiangshuzhe36.chatgpt.site)

![人生副本](public/og.png)

## 为什么做这个项目

传统待办工具擅长记录“还没完成什么”，却很少让行动本身变得有趣。人生副本采用温和游戏化：

- 奖励行动，不惩罚空白日。
- 允许跳过不合适的卡牌，不制造抽卡压力。
- 把短视频依赖外化成 Boss 与反制行动，减少自责。
- 让休息、恢复和现实奖励成为生活的一部分，而不是完成工作的许可。

它是行动与习惯辅助工具，不是医疗产品，也不承诺治疗成瘾。

## 功能

- 每日、每周和一次性任务，支持主线、支线、学习、恢复等类型。
- XP、等级、金币、连续行动、徽章和完整奖励账本。
- 任务奖励幂等结算；撤销、消费与退款保持账本守恒。
- 按 2 / 5 / 10 / 15 分钟、精力、场景、主题匹配微冒险。
- 内置“逃离短视频”“编程火种”“音乐练习室”“化学探索”卡组。
- 自建学习卡牌，导入和导出独立卡组。
- 奖励商店、待领取奖励券、领取与取消退款。
- 每日称号、能量、复盘与明日种子。
- 7 日经验图、冒险足迹、奖励与兑换历史。
- 完整 JSON 备份与恢复；支持迁移旧版 v4 导出的 HTML。
- 响应式、键盘可操作、支持减弱动画与离线应用壳。

## 隐私与数据

默认无登录、无遥测、无广告，也不会把任务或复盘上传到服务器。数据保存在当前浏览器的本地存储中。

**清理浏览器数据、换浏览器、换域名或换设备都不会自动迁移数据。请定期在“角色与数据”中导出备份。** 备份是明文 JSON，可能包含私人笔记，请妥善保管。

详见 [PRIVACY.md](PRIVACY.md)。

## 本地运行

要求 Node.js 22.13 或更高版本。

```bash
npm install
npm run dev
```

浏览器打开终端显示的本地地址。

发布前检查：

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## 从旧版迁移

1. 在旧版中使用“保存为今日新文件”导出 HTML。
2. 在人生副本右上角打开“角色与数据”。
3. 选择“导入备份、旧版 HTML 或卡组”并选中旧 HTML。
4. 确认迁移摘要。应用会先自动下载一份当前数据备份，再替换数据。

旧版的 XP 与金币会作为期初余额导入；已完成任务不会再次发奖。

## 自制卡组

你可以直接在“冒险”页创建卡牌，也可以导入符合格式的 JSON。完整字段、限制和示例见 [卡组格式文档](docs/DECK_FORMAT.md) 与 [JSON Schema](schemas/lifequest-deck.schema.json)。

最小示例：

```json
{
  "format": "lifequest-deck",
  "schemaVersion": 1,
  "decks": [
    {
      "id": "deck_demo",
      "name": "我的学习卡组",
      "description": "把课程拆成碎片行动",
      "accent": "#6d5ee8"
    }
  ],
  "cards": [
    {
      "id": "card_demo",
      "deckId": "deck_demo",
      "title": "解释一个概念",
      "instruction": "不看资料，用自己的话解释今天学到的一个概念。",
      "minutes": 5,
      "energy": "low",
      "context": "any",
      "category": "学习",
      "xp": 15,
      "coins": 3,
      "tags": ["回忆"],
      "noPhone": true
    }
  ]
}
```

## 项目结构

```text
app/                 页面、交互与视觉
lib/                 领域规则、默认内容、导入导出
public/              PWA 与分享资源
schemas/             卡组 JSON Schema
docs/                架构与格式说明
.github/              CI、Issue 与 PR 模板
```

核心原则与数据流见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 路线图

1.0 聚焦可靠的本地单人体验。后续可选方向：

- IndexedDB 大数据量存储与多角色档案。
- 学习卡牌的间隔复习与掌握度。
- 可选的端到端加密同步。
- 卡组社区与内容审核机制。
- 浏览器扩展或原生端的主动防刷屏能力。

账号、社交排行榜和系统级应用拦截不属于当前 1.0。

## 参与贡献

欢迎报告问题、优化无障碍、贡献卡组与改进规则。请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## 许可证

- 源代码：[MIT License](LICENSE)
- 原创内置卡牌与文案：[CC BY 4.0](CONTENT_LICENSE.md)

English overview: [README.en.md](README.en.md)
