import { describe, expect, it } from 'vitest';
import { createDefaultState } from './defaults';
import { normalizeState, parseImportText, serializeBackup } from './persistence';

describe('backup normalization', () => {
  it('round-trips a complete backup', () => {
    const state = createDefaultState(new Date(2026, 7, 30, 12, 0));
    state.profile.name = '测试旅人';
    state.journals.push({
      localDate: '2026-08-30',
      title: '第一步',
      note: '<img src=x onerror=alert(1)>',
      tomorrowSeed: '继续',
      mood: 4,
    });
    const result = parseImportText(serializeBackup(state), 'backup.json');
    expect(result.kind).toBe('backup');
    if (result.kind === 'backup') {
      expect(result.state.profile.name).toBe('测试旅人');
      expect(result.state.journals[0].note).toBe('<img src=x onerror=alert(1)>');
      expect(result.state.tasks).toHaveLength(state.tasks.length);
    }
  });

  it('rejects an unknown future schema', () => {
    expect(() =>
      normalizeState({
        ...createDefaultState(),
        schemaVersion: 999,
      }),
    ).toThrow(/更高版本/);
  });

  it('clamps imported rewards and text lengths', () => {
    const raw = createDefaultState();
    raw.tasks[0].xp = Number.POSITIVE_INFINITY;
    raw.tasks[0].coins = -99;
    raw.tasks[0].title = 'x'.repeat(500);
    const normalized = normalizeState(raw);
    expect(normalized.tasks[0].xp).toBe(20);
    expect(normalized.tasks[0].coins).toBe(0);
    expect(normalized.tasks[0].title).toHaveLength(160);
  });

  it('imports the legacy four-bucket deck format', () => {
    const result = parseImportText(
      JSON.stringify({
        name: '旧卡库',
        decks: {
          '2': [{ title: '两分钟卡', text: '完成一个小动作。' }],
          '5': [],
          '10': [],
          '15': [],
        },
      }),
      'micro_adventures.json',
    );
    expect(result.kind).toBe('deck');
    if (result.kind === 'deck') {
      expect(result.deck.name).toBe('旧卡库');
      expect(result.cards).toHaveLength(1);
      expect(result.cards[0].minutes).toBe(2);
    }
  });
});

