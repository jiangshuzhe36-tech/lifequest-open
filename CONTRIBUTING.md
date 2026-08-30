# 贡献指南

感谢你帮助人生副本变得更可靠、更温和。

## 开发流程

1. 使用 Node.js 22.13 或更高版本。
2. Fork 仓库并从默认分支创建短生命周期分支。
3. 运行 `npm install` 与 `npm run dev`。
4. 修改领域规则时同步添加或更新单元测试。
5. 提交前运行：

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Pull Request 要求

- 说明用户问题、解决方式与没有采用的范围。
- 标记数据格式、迁移、隐私和无障碍影响。
- UI 变化请提供桌面与 360px 手机截图。
- 不提交真实备份、个人复盘、密钥或构建目录。
- 新卡组必须说明来源和许可；不要复制受版权保护的教材、题库或歌词。

## 产品原则

- 奖励行动，不羞辱未完成。
- 休息不需要被“赚取”。
- 跳过和恢复都是合法选择。
- 避免赌博式无限抽卡和惩罚性连击。
- 不把产品描述为成瘾治疗或医疗替代。

## 提交信息

推荐使用简洁的命令式说明，例如：

- `fix: prevent duplicate weekly reward`
- `feat: add chemistry starter deck`
- `docs: clarify backup privacy`

