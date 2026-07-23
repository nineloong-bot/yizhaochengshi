import { describe, expect, it } from 'vitest';

import { CULTURE_CARDS, PHASE_CONTENT, SOURCE_LINKS } from '../../src/content/content';
import { CARVING_PHASE_CONFIG } from '../../src/core/phase-config';

describe('project content', () => {
  it('keeps interaction rules in one phase configuration record', () => {
    expect(CARVING_PHASE_CONFIG.polishing).toMatchObject({
      regions: ['lion_face'],
      sectionMode: 'single',
      threshold: 0.7,
      audio: 'scrape',
      toolLabel: '磨石',
    });
    expect(CARVING_PHASE_CONFIG.finishing.audio).toBe('scrape');
  });

  it('labels every experience phase as an experience summary', () => {
    expect(Object.keys(PHASE_CONTENT)).toEqual([
      'tutorial',
      'roughing',
      'shaping',
      'detailing',
      'polishing',
      'finishing',
    ]);

    for (const content of Object.values(PHASE_CONTENT)) {
      expect(content.title).not.toBe('');
      expect(content.instruction).not.toBe('');
      expect(content.culturalLine).not.toBe('');
      expect(content.disclaimer).toBe('本游戏根据代表性曲阳石雕技法进行体验化概括');
    }
  });

  it('contains the three approved completion facts', () => {
    expect(CULTURE_CARDS).toEqual([
      '曲阳石雕已有两千多年历史。',
      '汉白玉与石狮是曲阳石雕的重要文化形象。',
      '剥荒、定型、雕琢、磨光、打亮展现了游戏所概括的由石成艺过程。',
    ]);
  });

  it('links to the four approved source pages without copying article bodies', () => {
    expect(SOURCE_LINKS).toEqual([
      {
        label: '中国非物质文化遗产网：曲阳石雕',
        url: 'https://www.ihchina.cn/project_details/14011.html',
      },
      {
        label: '中国非物质文化遗产网：曲阳石雕——艺术的传承，文化的记录',
        url: 'https://www.ihchina.cn/project_details/27925.html',
      },
      {
        label: '河北省文化和旅游厅：曲阳石雕，融合发展镌刻中华之美',
        url: 'https://whly.hebei.gov.cn/c/2024-08-23/577991.html',
      },
      {
        label: '河北省市场监督管理局：曲阳石雕工艺规程公开征求意见资料',
        url: 'https://scjg.hebei.gov.cn/info/112697',
      },
    ]);
    expect(SOURCE_LINKS.every((item) => Object.keys(item).sort().join(',') === 'label,url')).toBe(true);
  });
});
