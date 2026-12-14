import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function readEnvFile() {
  const file = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(file)) return {};
  const out = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx < 0) continue;
    out[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const fileEnv = readEnvFile();
const envValue = (key, fallback = '') => process.env[key] || fileEnv[key] || fallback;

export const DATA_DIR = path.resolve(
  envValue('SPEAKLAB_DATA_DIR') || path.join(process.cwd(), 'data')
);
export const AUDIO_DIR = path.join(DATA_DIR, 'audio');

const DEFAULT_SETTINGS = {
  baseUrl: envValue('SPEAKLAB_AI_URL'),
  protocol: envValue('SPEAKLAB_AI_PROTOCOL', 'openai'),
  authMode: envValue('SPEAKLAB_AI_AUTH', 'bearer'),
  apiKey: envValue('SPEAKLAB_AI_KEY'),
  model: envValue('SPEAKLAB_AI_MODEL', 'qwen3.8-flash'),
  asrModel: envValue('SPEAKLAB_ASR_MODEL', 'qwen3.8-omni-flash'),
  dailyGoal: 3,
  ttsRate: 1,
  ttsVoice: '',
  autostart: false,
};

// 与 ai.mjs 的 CATEGORY_LABELS / DRILL_KIND_LABELS 保持一致。
const CATEGORY_LABELS = {
  actual_error: '需要修正',
  improvement: '值得优化',
  stylistic_alternative: '另一种风格',
  vocabulary_gap: '可以补充的词',
  good_expression: '值得保留',
};
const DRILL_KIND_LABELS = {
  vocabulary_extraction: '词汇提取',
  semantic_discrimination: '语义辨析',
  collocation: '词语搭配',
  sentence_rewrite: '句子改写',
  self_sentence: '自主造句',
  situational: '情境表达',
};

const FILES = {
  settings: 'settings.json',
  records: 'records.json',
  vocabulary: 'vocabulary.json',
  weaknesses: 'weaknesses.json',
  questionState: 'question-state.json',
  expressionProfile: 'expression-profile.json',
};

const DEFAULT_EXPRESSION_PROFILE = { expressions: [], concepts: [], updatedAt: '' };

function ensureDirs() {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
}

export function ensureData() {
  ensureDirs();
  for (const [name, fallback] of Object.entries({
    [FILES.settings]: DEFAULT_SETTINGS,
    [FILES.records]: [],
    [FILES.vocabulary]: [],
    [FILES.weaknesses]: [],
    [FILES.questionState]: {},
    [FILES.expressionProfile]: DEFAULT_EXPRESSION_PROFILE,
  })) {
    const file = path.join(DATA_DIR, name);
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file, `${JSON.stringify(fallback, null, 2)}\n`, 'utf8');
    }
  }
}

export function readJson(name, fallback) {
  ensureData();
  const file = path.join(DATA_DIR, name);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(name, value) {
  ensureDirs();
  const file = path.join(DATA_DIR, name);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  fs.renameSync(tmp, file);
}

export function getSettings() {
  return { ...DEFAULT_SETTINGS, ...readJson(FILES.settings, {}) };
}

export function saveSettings(patch) {
  const next = { ...getSettings(), ...patch };
  writeJson(FILES.settings, next);
  return next;
}

export function publicSettings(settings = getSettings()) {
  const masked = settings.apiKey
    ? `${settings.apiKey.slice(0, 6)}…${settings.apiKey.slice(-4)}`
    : '';
  return { ...settings, apiKey: masked, hasKey: Boolean(settings.apiKey) };
}

export function getState() {
  ensureData();
  return {
    settings: publicSettings(),
    records: readJson(FILES.records, []),
    vocabulary: readJson(FILES.vocabulary, []),
    weaknesses: readJson(FILES.weaknesses, []),
    questionState: readJson(FILES.questionState, {}),
    expressionProfile: readJson(FILES.expressionProfile, DEFAULT_EXPRESSION_PROFILE),
  };
}

export function saveAudio(base64, mime = 'audio/webm') {
  const id = crypto.randomUUID();
  const ext = mime.includes('mp4') ? 'm4a' : mime.includes('wav') ? 'wav' : 'webm';
  const filename = `${id}.${ext}`;
  fs.writeFileSync(path.join(AUDIO_DIR, filename), Buffer.from(base64, 'base64'));
  return filename;
}

export function audioPath(filename) {
  const safe = path.basename(filename);
  return path.join(AUDIO_DIR, safe);
}

export function deleteAudio(filename) {
  if (!filename) return;
  const file = audioPath(filename);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

// 旧三级分级 → 新五分类，兼容历史词库和记录
function normalizeCategory(item) {
  const legacy = { 必须修改: 'actual_error', 值得优化: 'improvement', 风格选择: 'stylistic_alternative' };
  if (['actual_error', 'improvement', 'stylistic_alternative', 'vocabulary_gap', 'good_expression'].includes(item.category)) {
    return item.category;
  }
  return legacy[item.level] || 'improvement';
}

// 个人表达档案：记录的不是「哪里错了」，而是「正在形成哪些语言资源」。
// status=emerging 表示还在发展（可能有些语境用得不够准），established 表示已能稳定主动使用。
function upsertExpression(profile, item, createdAt, source) {
  const text = String(item.original || '').trim();
  if (!text) return;
  if (item.focus?.type === 'concept') {
    // 概念档案记概念名本身（「锚定效应」），而不是用户说出的那个词（「anchor」）
    const conceptTerm = String(item.focus.term || text).trim();
    const existing = profile.concepts.find((c) => c.term === conceptTerm);
    if (existing) {
      existing.useCount = (existing.useCount || 1) + 1;
      existing.updatedAt = createdAt;
    } else {
      profile.concepts.unshift({
        id: crypto.randomUUID(),
        term: conceptTerm,
        note: String(item.note || ''),
        useCount: 1,
        createdAt,
        updatedAt: createdAt,
      });
      profile.concepts = profile.concepts.slice(0, 150);
    }
    return;
  }
  const existing = profile.expressions.find((e) => e.text === text);
  if (existing) {
    existing.useCount = (existing.useCount || 1) + 1;
    existing.updatedAt = createdAt;
    if (item.note && !existing.note) existing.note = String(item.note);
    if (item.usage && !existing.context) existing.context = String(item.usage);
    if (existing.useCount >= 3) existing.status = 'established';
    return;
  }
  profile.expressions.unshift({
    id: crypto.randomUUID(),
    text,
    status: 'emerging',
    source,
    context: String(item.usage || ''),
    note: String(item.note || ''),
    useCount: 1,
    createdAt,
    updatedAt: createdAt,
  });
  profile.expressions = profile.expressions.slice(0, 300);
}

export function addExpression(text, context = '') {
  const profile = readJson(FILES.expressionProfile, DEFAULT_EXPRESSION_PROFILE);
  upsertExpression(
    profile,
    { original: text, usage: context, note: '用户主动收录的表达' },
    new Date().toISOString(),
    'user_created'
  );
  profile.updatedAt = new Date().toISOString();
  writeJson(FILES.expressionProfile, profile);
  return profile;
}

export function setVocabularyMastered(id, mastered) {
  const vocab = readJson(FILES.vocabulary, []);
  const item = vocab.find((v) => v.id === id);
  if (!item) return false;
  item.mastered = Boolean(mastered);
  item.masteredAt = mastered ? new Date().toISOString() : '';
  writeJson(FILES.vocabulary, vocab);
  return true;
}

export function addRecord(record) {
  const records = readJson(FILES.records, []);
  records.unshift(record);
  writeJson(FILES.records, records.slice(0, 2000));

  const state = readJson(FILES.questionState, {});
  const prev = state[record.questionId] || { attempts: 0 };
  state[record.questionId] = {
    attempts: (prev.attempts || 0) + 1,
    lastAt: record.createdAt,
    lastScore: record.analysis?.overall ?? 0,
    bestScore: Math.max(prev.bestScore || 0, record.analysis?.overall ?? 0),
    mastered: Math.max(prev.bestScore || 0, record.analysis?.overall ?? 0) >= 85,
  };
  writeJson(FILES.questionState, state);

  // ---- 语言点词库 ----
  // 只有实际错误、词汇缺口和真正值得训练的改进会进词库；
  // stylistic_alternative 原表达完全合理，不进错误词库、不计入弱点统计。
  const vocab = readJson(FILES.vocabulary, []);
  const profile = readJson(FILES.expressionProfile, DEFAULT_EXPRESSION_PROFILE);
  let added = 0;
  for (const item of record.analysis?.betterExpressions || []) {
    if (!item?.original) continue;
    const category = normalizeCategory(item);
    const term = String(item.focus?.term || item.original).trim();

    if (category === 'good_expression') {
      upsertExpression(profile, item, record.createdAt, 'good_expression');
      continue;
    }
    // 风格差异的原表达完全合理：不进错误词库，也不计入弱点统计。
    if (category === 'stylistic_alternative') continue;

    // 短词/概念即使被判为「值得优化」，也属于用户正在发展中的个人语言资源。
    // 例如「惊觉」「裹挟」这类词：用得不够准不代表该丢弃，而是值得一边训练一边保留。
    if ((category === 'improvement' || category === 'vocabulary_gap') && item.original.length <= 8) {
      upsertExpression(profile, item, record.createdAt, 'emerging_word');
    }

    const existing = vocab.find(
      (v) => v.category === category && String(v.focus?.term || v.original).trim() === term
    );
    if (existing) {
      // 同类语言问题合并，不为同一问题生成多条相似记录
      existing.reviewCount = (existing.reviewCount || 1) + 1;
      existing.lastReviewedAt = record.createdAt;
      for (const alt of item.alternatives || []) {
        if (alt && !(existing.alternatives || []).includes(alt)) {
          existing.alternatives = (existing.alternatives || []).concat(alt).slice(0, 3);
        }
      }
      if (item.usage && !existing.usage) existing.usage = String(item.usage);
      if (item.note && !existing.note) existing.note = String(item.note);
      if (item.drillWorthy) existing.drillWorthy = true;
      continue;
    }
    // 每次训练最多录入 3 个值得学习的项目
    if (added >= 3) continue;
    added += 1;
    vocab.unshift({
      id: crypto.randomUUID(),
      original: String(item.original),
      category,
      note: String(item.note || item.reason || ''),
      focus: item.focus?.term
        ? { type: item.focus.type || 'vocabulary', term: String(item.focus.term) }
        : { type: 'vocabulary', term: String(item.original) },
      alternatives: (item.alternatives || []).filter(Boolean).slice(0, 3),
      usage: String(item.usage || ''),
      drillWorthy: Boolean(item.drillWorthy) || category === 'actual_error' || category === 'vocabulary_gap',
      mastered: false,
      reviewCount: 1,
      lastReviewedAt: record.createdAt,
      sourceId: record.id,
      createdAt: record.createdAt,
      // 兼容旧字段
      improved: String(item.improved || item.alternatives?.[0] || ''),
      reason: String(item.reason || item.note || ''),
      level: String(item.level || CATEGORY_LABELS[category]),
    });
  }
  writeJson(FILES.vocabulary, vocab.slice(0, 1000));

  // 专项练习里用户主动说出的准确表达，也进入个人表达档案
  for (const text of record.analysis?.drillEvaluation?.recognizedExpressions || []) {
    upsertExpression(
      profile,
      { original: text, note: '在专项练习中主动使用' },
      record.createdAt,
      'recognized'
    );
  }
  profile.updatedAt = record.createdAt;
  writeJson(FILES.expressionProfile, profile);

  // ---- 维度弱点 ----
  // 语言点的弱点不在这里统计，而是从词库动态派生（drillWorthy 且未掌握）。
  // 这样「风格差异」和「已掌握」的项目天然不会出现在短板统计里。
  const weaknesses = readJson(FILES.weaknesses, []);
  for (const scoreKey of Object.keys(record.analysis?.scores || {})) {
    const value = record.analysis.scores[scoreKey];
    if (typeof value !== 'number' || value >= 75) continue;
    const found = weaknesses.find((w) => w.key === scoreKey);
    if (found) {
      found.count += 1;
      found.lastScore = value;
      found.updatedAt = record.createdAt;
    } else {
      weaknesses.push({
        key: scoreKey,
        count: 1,
        lastScore: value,
        updatedAt: record.createdAt,
      });
    }
  }
  writeJson(FILES.weaknesses, weaknesses);

  return record;
}

export function removeRecord(id) {
  const records = readJson(FILES.records, []);
  const target = records.find((r) => r.id === id);
  writeJson(
    FILES.records,
    records.filter((r) => r.id !== id)
  );
  if (target) deleteAudio(target.audioFile);
  return Boolean(target);
}

// 按语言点类型和出现次数轮换题型，避免反复生成同一种「替换练习」。
function chooseDrillKind(item) {
  const type = item.focus?.type || 'vocabulary';
  const n = item.reviewCount || 1;
  if (item.category === 'vocabulary_gap') {
    return ['vocabulary_extraction', 'self_sentence', 'situational'][n % 3];
  }
  if (item.category === 'actual_error') {
    if (type === 'collocation') return n % 2 ? 'collocation' : 'self_sentence';
    if (type === 'concept') return n % 2 ? 'semantic_discrimination' : 'situational';
    if (type === 'grammar') return n % 2 ? 'sentence_rewrite' : 'collocation';
    return ['vocabulary_extraction', 'semantic_discrimination', 'self_sentence'][n % 3];
  }
  // 语法/句式层面的改进，最适合用「换一种说法但保留原意」来练
  if (type === 'grammar') return n % 3 === 2 ? 'self_sentence' : 'sentence_rewrite';
  if (type === 'collocation') return 'collocation';
  if (type === 'concept') return 'semantic_discrimination';
  return ['sentence_rewrite', 'self_sentence', 'situational'][n % 3];
}

function drillPromptFor(item, kind) {
  const original = item.original;
  const term = item.focus?.term || original;
  const note = item.note || item.reason || '';
  switch (kind) {
    case 'vocabulary_extraction':
      return `你说过「${original}」。${note ? `${note}。` : ''}先不看备选，直接说出一个你认为更准确的词或短语，再用它说一句完整的话。`;
    case 'semantic_discrimination':
      return `「${term}」和相近的说法容易混。请说出它们的区别，各举一个使用场景，然后选一个放进你自己的句子里。`;
    case 'collocation':
      return `「${term}」这个搭配在什么语境下成立、什么语境下不成立？各举一个例子，再说一句你自己的话。`;
    case 'sentence_rewrite':
      return `把你说过的「${original}」换一种说法，意思要保持一致。可以有多种合理答案，不必接近任何示范。${note ? ` 关注点：${note}。` : ''}`;
    case 'self_sentence':
      return `用「${term}」说一句你自己真正想说的话。${item.usage ? ` 使用场景：${item.usage}。` : ''}`;
    case 'situational':
      return `在日常交流或科研交流中遇到「${item.usage || term}」这种情境，你会怎么说？用「${term}」说一段完整的话。`;
    default:
      return `围绕「${term}」做一次 45 秒表达练习：先说结论，再补一个具体例子。`;
  }
}

export function buildDrills(limit = 3) {
  const records = readJson(FILES.records, []);
  const vocab = readJson(FILES.vocabulary, []);
  const weaknesses = readJson(FILES.weaknesses, []);
  const drills = [];

  // 语言点练习：会反复训练的、还没掌握的项目排前面。
  // 已掌握的项目不是删除，而是降低出现频率。
  const candidates = vocab
    .filter((v) => v.drillWorthy && !v.mastered)
    .sort((a, b) => (b.reviewCount || 1) - (a.reviewCount || 1));
  const masteredCandidates = vocab.filter((v) => v.drillWorthy && v.mastered);

  for (const item of [...candidates, ...masteredCandidates]) {
    if (drills.length >= limit) break;
    const kind = chooseDrillKind(item);
    drills.push({
      id: `lang-${item.id}-${kind}`,
      kind,
      label: DRILL_KIND_LABELS[kind] || kind,
      prompt: drillPromptFor(item, kind),
      reference: (item.alternatives || []).slice(0, 3).join(' / '),
      reason: `${CATEGORY_LABELS[item.category] || item.category} · ${item.focus?.term || item.original} · 出现 ${item.reviewCount || 1} 次${item.mastered ? ' · 已掌握，保持手感' : ''}`,
      focus: item.focus,
      alternatives: item.alternatives || [],
      vocabId: item.id,
    });
  }

  const labelMap = {
    coreMessage: '核心信息传递',
    logicConsistency: '逻辑自洽与解释充分性',
    organization: '表达组织与自然度',
    vocabulary: '词汇准确度',
    idea: '立意与深度',
    logic: '逻辑结构',
    fluency: '口语流畅度',
    naturalness: '表达自然度',
    fidelity: '内容忠实度（旧版）',
  };
  for (const weakness of weaknesses.slice(0, Math.max(0, limit - drills.length))) {
    const prompt =
      weakness.key === 'logic' || weakness.key === 'logicConsistency'
        ? '把最近一次回答重新组织一遍：先给结论，再说清「为什么」，把因果或转折讲完整，最后收尾。控制在 40 秒内。'
        : weakness.key === 'coreMessage'
          ? '选一段短文，读完后只用两三句话说出它最重要的意思，不许照搬原句。练的是抓重点，不是记细节。'
          : weakness.key === 'organization'
            ? '选一段 150 字左右的短文，用自己的话重新组织后说出来，尽量简洁清楚，不要背书式复述。'
            : weakness.key === 'fluency'
              ? '选一段 150 字左右的短文，不看稿复述一遍，尽量一次说完整，不要反复重来。'
              : `围绕「${labelMap[weakness.key] || weakness.key}」做一次 45 秒专项练习：先说结论，再补一个具体例子。`;
    drills.push({
      id: `weak-${weakness.key}`,
      kind: 'situational',
      label: DRILL_KIND_LABELS.situational,
      prompt,
      reference: '',
      reason: `最近 ${weakness.count} 次该项得分偏低（最近 ${weakness.lastScore} 分）`,
      focus: { type: 'concept', term: labelMap[weakness.key] || weakness.key },
      alternatives: [],
    });
  }

  const lowRecords = records.filter((r) => (r.analysis?.overall ?? 100) < 70).slice(0, 2);
  for (const record of lowRecords) {
    if (drills.length >= limit) break;
    const missed = record.analysis?.missingPoints || [];
    drills.push({
      id: `redo-${record.id}`,
      kind: 'sentence_rewrite',
      label: DRILL_KIND_LABELS.sentence_rewrite,
      prompt: `重说「${record.title}」。这次试着换一种组织方式，把意思说完整：${missed.slice(0, 3).join('、') || '完整的结构和具体例子'}。`,
      reference: record.analysis?.modelAnswer || '',
      reason: `上次得分 ${record.analysis?.overall}，示范只是一种可行说法`,
      focus: { type: 'concept', term: record.title },
      alternatives: [],
    });
  }

  return drills.slice(0, limit);
}

export { FILES, DEFAULT_EXPRESSION_PROFILE };
