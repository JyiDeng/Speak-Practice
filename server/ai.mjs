import { getSettings } from './store.mjs';

const SCORE_LABELS = {
  // 新版复述题维度：重交际效果，而非复刻原文
  coreMessage: '核心信息传递（是否准确表达文章最重要的意思）',
  logicConsistency: '逻辑自洽与解释充分性（因果、转折、推论是否成立且解释充分）',
  organization: '表达组织与自然度（是否用自己的语言清晰、简洁地重组信息）',
  vocabulary: '词汇准确度（词义、搭配、歧义、不自然之处）',
  // 自由表达维度
  idea: '立意与深度（观点是否明确、有具体例子）',
  logic: '逻辑结构（是否有清晰的开头、展开和收尾）',
  fluency: '口语流畅度（句子是否完整、是否卡顿重复）',
  naturalness: '表达自然度（是否像真人自然说话）',
  // 旧版复述维度：仅用于兼容历史记录，不再对新作答产生
  fidelity: '内容忠实度（旧版）',
};

// 新版复述题权重：核心 35% + 逻辑 30% + 组织 20% + 词汇 15%
const RETELL_WEIGHTS = {
  coreMessage: 0.35,
  logicConsistency: 0.3,
  organization: 0.2,
  vocabulary: 0.15,
};

// 根据用户填的地址和协议，算出真正能用的请求地址。
// Anthropic 网关必须在 /apps/anthropic 后补 /v1/messages；
// OpenAI 兼容统一用 /compatible-mode/v1/chat/completions。
export function normalizeEndpoint(baseUrl, protocol) {
  const url = new URL(baseUrl);
  let pathname = url.pathname.replace(/\/+$/, '');
  if (protocol === 'anthropic') {
    if (!pathname.endsWith('/v1/messages')) pathname = `${pathname}/v1/messages`;
  } else if (!pathname.endsWith('/chat/completions')) {
    if (pathname.endsWith('/compatible-mode/v1')) pathname = `${pathname}/chat/completions`;
    else pathname = '/compatible-mode/v1/chat/completions';
  }
  url.pathname = pathname;
  url.search = '';
  url.hash = '';
  return url.toString();
}

function buildHeaders(cfg, protocol) {
  const headers = { 'content-type': 'application/json' };
  if (protocol === 'anthropic') {
    headers['anthropic-version'] = '2023-06-01';
    if (cfg.authMode === 'bearer') headers.Authorization = `Bearer ${cfg.apiKey}`;
    else headers['x-api-key'] = cfg.apiKey;
  } else {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }
  return headers;
}

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function postJson(url, headers, body, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      const raw = await response.text();
      if (response.ok) {
        try {
          return JSON.parse(raw);
        } catch {
          throw new Error('AI 服务返回内容无法解析。');
        }
      }
      let detail = raw.slice(0, 320);
      try {
        const parsed = JSON.parse(raw);
        detail = parsed.message || parsed.error?.message || detail;
      } catch {
        /* keep raw */
      }
      lastError = new Error(`AI 服务返回 ${response.status}：${detail}`);
      // 上游偶发 502/503 很常见，自动重试；4xx 参数/鉴权错误不重试。
      if (!RETRYABLE_STATUS.has(response.status) || attempt === attempts) break;
    } catch (error) {
      lastError = error;
      if (attempt === attempts || error?.message === 'AI 服务返回内容无法解析。') break;
    }
    await wait(600 * attempt);
  }
  throw lastError || new Error('AI 服务暂时不可用。');
}

function extractText(payload, protocol) {
  if (protocol === 'anthropic') {
    if (payload.type === 'error') throw new Error(payload.error?.message || 'AI 服务错误');
    const text = (payload.content || [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n')
      .trim();
    if (!text) throw new Error('AI 服务未返回文本。');
    return text;
  }
  const message = payload.choices?.[0]?.message;
  if (!message) throw new Error('AI 服务未返回内容。');
  const content = message.content;
  const text = Array.isArray(content)
    ? content.filter((block) => block.type === 'text').map((block) => block.text).join('\n').trim()
    : String(content || '').trim();
  if (!text) throw new Error('AI 服务未返回文本。');
  return text;
}

export async function callLLM({ messages, maxTokens = 1200, model, settings, protocolOverride, urlOverride }) {
  const cfg = settings || getSettings();
  if (!cfg.apiKey) throw new Error('尚未配置 API Key，请在「设置」中填写本机密钥。');
  const protocol = protocolOverride || cfg.protocol || 'anthropic';
  const url = urlOverride || normalizeEndpoint(cfg.baseUrl, protocol);
  const payload = await postJson(
    url,
    buildHeaders(cfg, protocol),
    { model: model || cfg.model, max_tokens: maxTokens, temperature: 0.3, messages }
  );
  return extractText(payload, protocol);
}

// 保留旧名字，供已有调用方使用
export const callAnthropic = callLLM;

export function extractJson(text) {
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('AI 返回的 JSON 格式无效。');
  }
}

// ============ 表达反馈五分类 ============
// 旧三级分级只用于兼容历史记录，新作答一律产出五分类。
export const EXPRESSION_CATEGORIES = [
  'actual_error',
  'improvement',
  'stylistic_alternative',
  'vocabulary_gap',
  'good_expression',
];
export const CATEGORY_LABELS = {
  actual_error: '需要修正',
  improvement: '值得优化',
  stylistic_alternative: '另一种风格',
  vocabulary_gap: '可以补充的词',
  good_expression: '值得保留',
};
const LEGACY_LEVEL_TO_CATEGORY = {
  必须修改: 'actual_error',
  值得优化: 'improvement',
  风格选择: 'stylistic_alternative',
};
const FOCUS_TYPES = ['vocabulary', 'grammar', 'collocation', 'concept'];

export const DRILL_KINDS = [
  'vocabulary_extraction',
  'semantic_discrimination',
  'collocation',
  'sentence_rewrite',
  'self_sentence',
  'situational',
];
export const DRILL_KIND_LABELS = {
  vocabulary_extraction: '词汇提取',
  semantic_discrimination: '语义辨析',
  collocation: '词语搭配',
  sentence_rewrite: '句子改写',
  self_sentence: '自主造句',
  situational: '情境表达',
};

// 通用语言能力原则：两种题型都注入。
// 核心转向：从「把这句话改成 AI 偏好说法」变成「积累可迁移的语言能力」。
const LANGUAGE_GROWTH_PRINCIPLES = `
### 语言能力积累与反模板化原则
你不是标准答案检查器，而是帮助用户提升真实交流能力的口语教练。
最终目标是让用户能在不同场景下自主选择合适的表达，而不是记住 AI 提供的标准句子。
一个好的表达训练系统，不该让每个人最后都说出同样的话，而该让每个人有能力说出自己真正想说的话。

#### 1. 每条表达反馈必须归入五类之一
- actual_error（实际错误）：语义错误、语法错误、搭配错误、指代不清、概念使用不准确。
- improvement（改进空间）：表达本身成立，但有更准确、更清楚、更有说服力或更贴合场景的说法。用建议语气，不能描述为错误。
- stylistic_alternative（风格差异）：只是风格不同，原表达完全合理（正式用词、复杂句式、修辞表达、个人叙述方式）。
- vocabulary_gap（词汇缺口）：想表达的意思清楚，但可能缺少某个更准确的词或概念。
- good_expression（值得保留）：用户用得好、有个人特色、值得积累的表达。
不要把更短、更简单、更接近示范回答等同于更好。
不得默认书面词汇、复杂句式、修辞表达是不自然；不得为了追求简短而牺牲语义精度。

#### 2. 从句子替换转向语言能力积累
每条 betterExpressions 必须描述一条「语言现象」，而不是一条「标准替换句」：
- original：用户转写文本中逐字可找到的片段。
- category：上述五类之一。
- note：这条表达的问题或值得学习的语言现象本身，不要写成「改成……」。
- focus：对应的词汇、语法、搭配或概念，含 type（vocabulary / grammar / collocation / concept）和 term。
- alternatives：多个可选表达方向（0-3 条），只是参考，不是标准答案。禁止要求用户记忆完整的 AI 生成句子。
- usage：使用场景和语义区别，说明哪些表达在什么情境下更合适。
- drillWorthy：是否值得反复训练。只有 actual_error、确实需要反复训练的 improvement、vocabulary_gap 可以为 true；stylistic_alternative 和 good_expression 必须为 false。
- improved：兼容字段，填 alternatives 的第一条；没有就留空。
stylistic_alternative 不得被当作错误，也不得进入错误词库或弱点统计。
good_expression 是用户的个人语言资源，即使某些语境下用法还不够精准，也值得保留并逐渐发展，而不是判错。

#### 3. 反馈应尊重用户原本的表达意图
提出建议前，先判断用户原本想表达什么。不得擅自改变观点、论证方向和表达风格。
如果原句已经清楚准确，明确告诉用户「这句话没有问题，不需要修改」，并标为 good_expression 或 stylistic_alternative。

#### 4. 数量与优先级
betterExpressions 最多 3 条，优先解决实际影响理解的问题。
同一类语言问题合并成一条，不要为同一个问题生成多条相似记录。
不要为了让报告显得丰富而制造问题。
示范回答仅展示一种可行表达，不是用户必须模仿的模板。
所有输出使用简体中文。
`;

// 自由表达题专属：反模板化评分与题目回应度
const FREE_EXPRESSION_PRINCIPLES = `
### 自由表达题的额外约束
题目提供的建议角度、关键词和参考观点仅用于辅助理解题目，不是用户必须覆盖的内容清单。
除非题目明确要求逐项讨论，否则：
- 不得因为用户没有提及某个建议角度而直接扣分。
- 不得把模型自己想到的新观点当作用户遗漏的信息。
- 用户可以选择不同的论证路径，只要与题目相关、逻辑成立，就应获得认可。
- 评价重点是用户选择的观点是否得到充分解释，而不是提出了多少个观点。
- 如果只提出一个观点但论证充分，应优于提出很多观点却缺乏解释的回答。

特别检查用户是否回应了题目中的关键限定词。
例如题目问「为什么明明知道熬夜不好，却仍然忍不住熬夜」，重点是用户是否解释了知识与行为之间的矛盾；
不意味着必须提及即时奖励、报复性熬夜等特定理论。只要用自己的语言解释了这种矛盾，就算有效回应。
`;

const RETELL_PRINCIPLES = `
### 复述题评分原则
你评价的是用户的口头表达能力，而不是用户复刻原文的能力。
最重要的原则：有效传递信息优先于完整复述原文。
用户可以自由调整原文的顺序、句式、用词和详略程度。不要因为用户没有复述某个人名、时间、地点、例子或次要细节而机械扣分。

#### 1. 先分析原文，再评价用户
阅读原文后，先在内部建立信息层级：
- 核心信息：文章最重要的观点、结论、矛盾或故事反转。
- 必要解释：理解核心信息所必需的前提、因果关系和推理过程。
- 辅助细节：背景、人物、时间、例子、数据等，可以根据表达目的省略。
- 可选拓展：不影响主要理解的补充信息。
不要将原文的每个信息点都视为必须复述的内容。

#### 2. 按照交际效果评价
- 核心信息传递：判断用户是否准确表达了文章最重要的意思。允许高度概括和重新组织，不要求保留原文措辞。
- 逻辑自洽与解释充分性：判断用户是否保留了必要的逻辑关系。重点检查因果、转折、条件、推论和必要前提。即使结论正确，如果缺少必要解释导致听众无法理解，也应适当扣分。
- 表达组织与自然度：判断用户是否能够用自己的语言重新组织信息。简洁、清晰、自然的表达应得到鼓励，不要将篇幅长等同于表达好。
- 词汇准确度：只评价真正存在的词义错误、搭配不当、表达歧义或不自然之处。不要为了提出建议而强行替换合理表达。

#### 3. 区分不同类型的遗漏
每个遗漏点必须标记为以下一种：
- 核心遗漏：导致主要观点或结论缺失。
- 逻辑遗漏：导致关键推理不完整，听众难以理解结论。
- 辅助细节省略：不影响主要理解，不应明显扣分。
- 无需补充：用户已经通过其他表达传达了相同含义。
只有核心遗漏和重要逻辑遗漏应显著影响评分。
如果用户虽然没有使用原文术语，但准确表达了相同概念，不得判定为遗漏。

#### 4. 不追求唯一的标准答案
示范回答是表达参考，不是唯一正确答案。
不要要求用户复述全部细节。示范回答应展示如何用自然、简洁的口语传递核心信息，并根据需要保留必要解释。
用户的表达如果比示范回答更简洁，但交际效果相当甚至更好，应当给予同等或更高评价。

#### 5. 评分维度
复述题使用以下四个维度，每项 0-100 分：
- 核心信息传递（coreMessage）：35%
- 逻辑自洽与解释充分性（logicConsistency）：30%
- 表达组织与自然度（organization）：20%
- 词汇准确度（vocabulary）：15%
overall 为四项加权平均后取整。
不要因为表达简短就自动扣分。只有当简短导致信息缺失或理解困难时才扣分。

#### 6. 反馈要求
- 指出用户真正做得好的地方，包括有效概括、合理省略、独立组织语言和准确表达。
- 待改进部分必须指出实际影响表达效果的问题，不要把所有与原文不同的地方都当成错误。
- missingPoints 只列出值得补充的信息，并明确标记遗漏类型（核心遗漏 / 逻辑遗漏 / 辅助细节省略 / 无需补充）；辅助细节省略不应被描述为明显缺陷。
- betterExpressions 只针对用户实际说过且确实值得关注的语言现象，original 必须能在用户转写文本中逐字找到。
- modelAnswer 应优先提供简洁、自然、容易理解的版本，而不是尽可能完整地复述原文。
- 所有建议都应服务于真实交流：让听众更容易理解，而不是让用户说得更像原文。
`;

const FEEDBACK_JSON_SHAPE = `"betterExpressions": [
    {
      "original":"用户原话里的片段（必须逐字存在）",
      "category":"actual_error|improvement|stylistic_alternative|vocabulary_gap|good_expression",
      "note":"这条表达的问题或值得学习的语言现象，不要写成'改成……'",
      "focus":{"type":"vocabulary|grammar|collocation|concept","term":"对应的词、语法点、搭配或概念"},
      "alternatives":["可选方向一","可选方向二"],
      "usage":"使用场景与语义区别；没有就留空字符串",
      "drillWorthy":false,
      "improved":"可选方向的第一条；没有就留空字符串"
    }
  ]`;

function buildAnalysisPrompt(payload) {
  const { type, title, passage, keyPoints = [], transcript, durationSec = 0, prompt } = payload;
  const isFree = type === 'free';
  const scoreKeys = isFree
    ? ['idea', 'logic', 'fluency', 'naturalness']
    : ['coreMessage', 'logicConsistency', 'organization', 'vocabulary'];

  const referenceSection = isFree
    ? `题目：${prompt || title}\n建议角度：${keyPoints.join('、') || '无'}`
    : `原文（评分参照，用户看到的版本可能不同）：\n${passage || '（听力题，用户只听到语音）'}\n\n关键信息点：${keyPoints.join('、') || '无'}`;

  const rules = isFree
    ? `
${FREE_EXPRESSION_PRINCIPLES}
${LANGUAGE_GROWTH_PRINCIPLES}
输出约束：
- 每项分数为 0-100 的整数，overall 为四项简单平均后取整。
- 「口语流畅度」只根据转写文本判断，不要臆测语气；文本过短（少于 40 字）时该维度不超过 55。
- missingPoints 最多 3 条：只对用户已经说出的观点里解释明显不足的地方给出补充；不得列出用户没提到的角度或你自己的新观点。没有值得补充的就留空数组。
- modelAnswer 给出一段 120-200 字、可直接朗读的示范回答，语气现代、口语化，不要书面腔。
`
    : `
${RETELL_PRINCIPLES}
${LANGUAGE_GROWTH_PRINCIPLES}
补充输出约束：
- 每项分数为 0-100 的整数，overall 必须按上面的权重（35%/30%/20%/15%）加权平均后取整，不要简单平均。
- missingPoints 最多 4 条，每条都要带遗漏类型标记，例如「核心遗漏：……」或「逻辑遗漏：……」。
- modelAnswer 给出一段 100-180 字、可直接朗读的简洁口语示范。
`;

  const outputFormat = `
只输出 JSON，不要 Markdown 代码块，格式如下：
{
  "scores": { ${scoreKeys.map((k) => `"${k}": 0`).join(', ')} },
  "overall": 0,
  "summary": "一句话总评",
  "strengths": ["做得好的一点"],
  "issues": ["需要改进的一点"],
  "missingPoints": ["（类型）：遗漏的信息"],
  ${FEEDBACK_JSON_SHAPE},
  "modelAnswer": "示范回答"
}`;

  return [
    {
      role: 'system',
      content:
        '你是中文口语表达教练。你评分严格、具体、友善，只基于用户实际说出的文本评价，不做无依据的猜测。你评价的是表达能力，不是复刻原文的能力，也不是把所有人变成同一种说话风格。',
    },
    {
      role: 'user',
      content: `题型：${isFree ? '自由表达' : type === 'listening' ? '听力复述' : '阅读复述'}\n题目：${title}\n\n${referenceSection}\n\n用户说了（语音转写）：\n${transcript}\n\n作答时长：${durationSec} 秒\n\n${rules}${outputFormat}`,
    },
  ];
}

// 专项练习的评价顺序固定为：语义 → 场景 → 搭配。
// 不要求与参考答案相同；多个合理表达都要认可。
function buildDrillPrompt(drill, transcript) {
  const checks = {
    vocabulary_extraction: '先看用户是否说出了目标词或语义等价的准确表达，再看它是否符合给定情境。',
    semantic_discrimination: '先看用户是否抓住了近义词之间的语义差别，再看选用是否准确。',
    collocation: '先判断用户给出的搭配在语义上是否成立，再判断在具体语境里是否自然。',
    sentence_rewrite: '允许多种合理答案。只看原意是否保留、表达是否成立，绝不要求接近参考答案。',
    self_sentence: '看用户是否用目标词汇说出了自己的真实想法，语义是否准确、搭配是否自然。',
    situational: '看用户是否在给定场景里调用了恰当表达，是否适合交流对象与场合。',
  }[drill.kind] || '先判断语义是否准确，再判断是否适合场景，最后看搭配是否自然。';

  return [
    {
      role: 'system',
      content:
        '你是中文表达教练，正在评价一道专项练习的口语回答。你的任务是识别用户已经做到的事，而不是找茬。合理的表达即使与参考答案不同，也必须给予认可。',
    },
    {
      role: 'user',
      content: `题型：${DRILL_KIND_LABELS[drill.kind] || drill.label || '专项练习'}\n练习要求：${drill.prompt || ''}\n关注的语言点：${drill.focus?.term || drill.focus || ''}\n用户参考过的可选方向：${(drill.alternatives || []).join('、') || '无'}\n\n用户说了：\n${transcript}\n\n评价步骤：\n1. ${checks}\n2. 先判断语义是否准确，再判断是否符合使用场景，最后判断搭配是否自然。\n3. 不要求与任何参考答案相同；对用户说出的多个合理表达逐一认可。\n4. 如果用户用了新的、准确的表达，把它放进 recognizedExpressions，让它有机会进入个人表达档案。\n5. 只有确认存在语义错误、场景不当或搭配错误时，才把对应检查项设为 false。\n\n同时给出四维分数（idea / logic / fluency / naturalness，0-100 整数）用于保持报告格式一致，分数要真实反映这次回答。\n\n只输出 JSON，不要 Markdown 代码块：\n{
  "scores": {"idea":0,"logic":0,"fluency":0,"naturalness":0},
  "overall":0,
  "summary":"一句话总评，先说对方做到了什么",
  "strengths":["做得好的一点"],
  "issues":["真正影响表达的问题；没有问题就留空数组"],
  "missingPoints":[],
  ${FEEDBACK_JSON_SHAPE},
  "modelAnswer":"一种可行的表达示例，仅作参考，不是标准答案",
  "drillEvaluation":{
    "semanticOk":true,
    "contextOk":true,
    "collocationOk":true,
    "feedback":"针对这道专项练习的具体反馈",
    "recognizedExpressions":["用户说出的准确表达"]
  }
}`,
    },
  ];
}

// 把任意一条反馈规整成新结构；旧三级分级在这里映射到五分类。
function normalizeFeedback(item) {
  if (!item || !item.original) return null;
  const category = EXPRESSION_CATEGORIES.includes(item.category)
    ? item.category
    : LEGACY_LEVEL_TO_CATEGORY[item.level] || 'improvement';
  const alternatives = Array.isArray(item.alternatives)
    ? item.alternatives.filter((x) => typeof x === 'string' && x.trim()).slice(0, 3).map(String)
    : [];
  const improved =
    typeof item.improved === 'string' && item.improved.trim()
      ? item.improved.trim()
      : alternatives[0] || '';
  const focusType = FOCUS_TYPES.includes(item.focus?.type) ? item.focus.type : 'vocabulary';
  const focusTerm = String(item.focus?.term || '').trim() || String(item.original).trim();
  const notable = category === 'actual_error' || category === 'improvement' || category === 'vocabulary_gap';
  const drillWorthy = notable && (
    category === 'actual_error' ||
    category === 'vocabulary_gap' ||
    Boolean(item.drillWorthy)
  );
  return {
    original: String(item.original),
    category,
    note: String(item.note || item.reason || ''),
    focus: { type: focusType, term: focusTerm },
    alternatives,
    usage: String(item.usage || ''),
    drillWorthy,
    improved,
    // 兼容字段：旧前端和历史数据仍可读
    reason: String(item.reason || item.note || ''),
    level: CATEGORY_LABELS[category],
  };
}

export async function analyzeAnswer(payload) {
  const messages = payload.drill
    ? buildDrillPrompt(payload.drill, payload.transcript)
    : buildAnalysisPrompt(payload);
  const text = await callLLM({ messages, maxTokens: 2400 });
  const result = extractJson(text);
  const scores = {};
  for (const [key, value] of Object.entries(result.scores || {})) {
    const num = Number(value);
    if (SCORE_LABELS[key] && Number.isFinite(num)) scores[key] = Math.max(0, Math.min(100, num));
  }
  // 复述题按固定权重由本机计算 overall，不依赖模型返回的算数；
  // 缺维度时按已有权重归一化，避免漏评导致总分偏低。
  // 专项练习用自由表达四维，走简单平均。
  const weightEntries = Object.entries(RETELL_WEIGHTS).filter(([key]) => Number.isFinite(scores[key]));
  const isRetell = !payload.drill && weightEntries.length > 0;
  const weightedOverall = isRetell
    ? Math.round(
        weightEntries.reduce((sum, [key, weight]) => sum + scores[key] * weight, 0) /
          weightEntries.reduce((sum, [, weight]) => sum + weight, 0)
      )
    : null;
  const fallbackOverall =
    Number.isFinite(Number(result.overall)) && Number(result.overall) > 0
      ? Math.round(Number(result.overall))
      : Math.round(Object.values(scores).reduce((a, b) => a + b, 0) / (Object.keys(scores).length || 1));

  const feedback = Array.isArray(result.betterExpressions)
    ? result.betterExpressions.slice(0, 3).map(normalizeFeedback).filter(Boolean)
    : [];
  const evaluation = result.drillEvaluation;
  const drillEvaluation = evaluation
    ? {
        semanticOk: evaluation.semanticOk !== false,
        contextOk: evaluation.contextOk !== false,
        collocationOk: evaluation.collocationOk !== false,
        feedback: String(evaluation.feedback || ''),
        recognizedExpressions: Array.isArray(evaluation.recognizedExpressions)
          ? evaluation.recognizedExpressions.filter((x) => typeof x === 'string' && x.trim()).slice(0, 6).map(String)
          : [],
      }
    : undefined;

  return {
    scores,
    overall: weightedOverall ?? fallbackOverall,
    summary: String(result.summary || ''),
    strengths: Array.isArray(result.strengths) ? result.strengths.slice(0, 4) : [],
    issues: Array.isArray(result.issues) ? result.issues.slice(0, 3) : [],
    missingPoints: Array.isArray(result.missingPoints) ? result.missingPoints.slice(0, 4) : [],
    betterExpressions: feedback,
    modelAnswer: String(result.modelAnswer || ''),
    ...(drillEvaluation ? { drillEvaluation } : {}),
  };
}

// 音频输入只有 OpenAI 兼容通道实测可用，Anthropic 通道会拒绝 audio block。
// 因此转写始终走 /compatible-mode/v1/chat/completions，与评分协议互不影响。
export async function transcribeAudio({ audioBase64, mimeType, settings }) {
  const cfg = settings || getSettings();
  if (!cfg.apiKey) throw new Error('尚未配置 API Key，无法转写。');
  const format = mimeType?.includes('mp4') ? 'mp4' : mimeType?.includes('wav') ? 'wav' : 'webm';
  const messages = [
    {
      role: 'user',
      content: [
        { type: 'text', text: '请逐字转写这段中文语音，只输出转写文本，不要解释。' },
        {
          type: 'input_audio',
          input_audio: { data: `data:;base64,${audioBase64}`, format },
        },
      ],
    },
  ];
  const cfgForAsr = { ...cfg, authMode: 'bearer' };
  return callLLM({
    messages,
    maxTokens: 1200,
    model: cfg.asrModel,
    settings: cfgForAsr,
    protocolOverride: 'openai',
  });
}
