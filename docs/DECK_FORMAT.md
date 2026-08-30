# 微冒险卡组格式

卡组文件是 UTF-8 JSON，顶层 `format` 必须为 `lifequest-deck`，当前 `schemaVersion` 为 1。

## Deck

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 卡组内稳定 ID |
| `name` | string | 1–100 字符 |
| `description` | string | 最多 300 字符 |
| `accent` | string | 六位十六进制颜色 |

导入时会给卡组和卡牌生成新的本地 ID，因此重复导入不会覆盖原卡组。

## Card

| 字段 | 类型 | 范围或枚举 |
| --- | --- | --- |
| `id` | string | 卡组内稳定 ID |
| `deckId` | string | 对应 Deck.id |
| `title` | string | 1–120 字符 |
| `instruction` | string | 1–800 字符，以明确行动为佳 |
| `minutes` | integer | 1–240 |
| `energy` | string | `low` / `medium` / `high` / `any` |
| `context` | string | `home` / `desk` / `outdoors` / `any` |
| `category` | string | 最多 60 字符 |
| `xp` | integer | 1–200 |
| `coins` | integer | 0–50 |
| `tags` | string[] | 最多 20 个，每个最多 40 字符 |
| `noPhone` | boolean | 是否可以完全不看手机完成 |

## 旧版兼容

也可以导入旧版的四档对象：

```json
{
  "name": "旧卡库",
  "decks": {
    "2": [{ "title": "现实锚点", "text": "观察五个同色物体。" }],
    "5": [],
    "10": [],
    "15": []
  }
}
```

旧格式会映射为一个新卡组，并自动补全奖励、精力与场景字段。

