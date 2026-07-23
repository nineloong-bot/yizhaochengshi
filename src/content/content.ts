const EXPERIENCE_DISCLAIMER = '本游戏根据代表性曲阳石雕技法进行体验化概括';

export interface PhaseContent {
  title: string;
  instruction: string;
  culturalLine: string;
  disclaimer: string;
}

export const PHASE_CONTENT: Record<
  'tutorial' | 'roughing' | 'shaping' | 'detailing' | 'polishing' | 'finishing',
  PhaseContent
> = {
  tutorial: {
    title: '试凿一下',
    instruction: '沿发光区域滑动，让錾子跟随手指。',
    culturalLine: '錾子与锤子是这段石雕体验的主要工具。',
    disclaimer: EXPERIENCE_DISCLAIMER,
  },
  roughing: {
    title: '剥荒',
    instruction: '点击或短划裂纹标记，去掉大块余料。',
    culturalLine: '剥荒让藏在方石中的大致轮廓显现。',
    disclaimer: EXPERIENCE_DISCLAIMER,
  },
  shaping: {
    title: '定型',
    instruction: '沿淡金色轮廓雕出头部、胸部和前爪。',
    culturalLine: '定型使狮身的主要结构逐步清晰。',
    disclaimer: EXPERIENCE_DISCLAIMER,
  },
  detailing: {
    title: '雕琢',
    instruction: '用细錾刻出鬃毛、五官和爪部细节。',
    culturalLine: '细致的刻纹让石狮的神态逐渐苏醒。',
    disclaimer: EXPERIENCE_DISCLAIMER,
  },
  polishing: {
    title: '磨光',
    instruction: '用圆周手势擦拭表面，减少粗糙和粉尘。',
    culturalLine: '磨光后，汉白玉呈现柔和光泽。',
    disclaimer: EXPERIENCE_DISCLAIMER,
  },
  finishing: {
    title: '打亮',
    instruction: '最后轻扫石狮，让光线绕作品一周。',
    culturalLine: '从粗坯到成品，一头汉白玉小石狮由石成艺。',
    disclaimer: EXPERIENCE_DISCLAIMER,
  },
};

export const INTERMISSION_CONTENT: Record<
  'tutorial' | 'roughing' | 'shaping' | 'detailing' | 'polishing' | 'finishing',
  { title: string; description: string; nextLabel: string }
> = {
  tutorial: {
    title: '试凿完成',
    description: '你已熟悉錾子的手感。接下来剥去大块余料，让石狮的轮廓显现。',
    nextLabel: '开始剥荒',
  },
  roughing: {
    title: '剥荒完成',
    description: '粗坯已去除，石狮的大致形状浮现。接下来定型头部、胸部和前爪。',
    nextLabel: '开始定型',
  },
  shaping: {
    title: '定型完成',
    description: '石狮的主要结构已清晰。接下来用细錾雕琢鬃毛和五官。',
    nextLabel: '开始雕琢',
  },
  detailing: {
    title: '雕琢完成',
    description: '鬃毛和五官已刻出，石狮的神态苏醒。接下来磨光表面。',
    nextLabel: '开始磨光',
  },
  polishing: {
    title: '磨光完成',
    description: '汉白玉呈现出柔和光泽。最后轻扫打亮，让光线绕作品一周。',
    nextLabel: '开始打亮',
  },
  finishing: {
    title: '打亮完成',
    description: '从粗坯到成品，一头汉白玉小石狮由石成艺。',
    nextLabel: '查看成果',
  },
};

export const CULTURE_CARDS = [
  '曲阳石雕已有两千多年历史。',
  '汉白玉与石狮是曲阳石雕的重要文化形象。',
  '剥荒、定型、雕琢、磨光、打亮展现了游戏所概括的由石成艺过程。',
];

export const SOURCE_LINKS = [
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
];

export const ASSET_CREDITS = [{
  title: 'Chinese guardian lion',
  creator: 'rvscanners',
  sourceUrl: 'https://sketchfab.com/3d-models/chinese-guardian-lion-afdb632cc23f4c0c9bbaa1100010039f',
  licenseLabel: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
}] as const;
