import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  DATA_DIR,
  addExpression,
  addRecord,
  audioPath,
  buildDrills,
  ensureData,
  getSettings,
  getState,
  removeRecord,
  saveAudio,
  saveSettings,
  setVocabularyMastered,
  publicSettings,
} from './store.mjs';
import { analyzeAnswer, callAnthropic, transcribeAudio } from './ai.mjs';

const json = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};

function readBody(req, limit = 32 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}

export async function handleApi(req, res, next) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);
  ensureData();

  if (pathname === '/api/health' && req.method === 'GET') {
    return json(res, 200, { ok: true, dataDir: DATA_DIR });
  }

  if (pathname === '/api/state' && req.method === 'GET') {
    return json(res, 200, getState());
  }

  if (pathname === '/api/settings' && req.method === 'POST') {
    const patch = await readBody(req);
    const allowed = [
      'baseUrl',
      'protocol',
      'authMode',
      'apiKey',
      'model',
      'asrModel',
      'dailyGoal',
      'ttsRate',
      'ttsVoice',
      'autostart',
    ];
    const clean = {};
    for (const key of allowed) if (key in patch) clean[key] = patch[key];
    if (clean.apiKey === '____KEEP____') delete clean.apiKey;
    const saved = saveSettings(clean);
    return json(res, 200, publicSettings(saved));
  }

  if (pathname === '/api/ai/analyze' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body.transcript || !String(body.transcript).trim()) {
      return json(res, 400, { error: '转写内容为空，无法评分。' });
    }
    try {
      const analysis = await analyzeAnswer(body);
      return json(res, 200, analysis);
    } catch (error) {
      return json(res, 502, { error: error.message });
    }
  }

  if (pathname === '/api/ai/transcribe' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body.audioBase64) return json(res, 400, { error: '没有收到录音数据。' });
    try {
      const text = await transcribeAudio({
        audioBase64: body.audioBase64,
        mimeType: body.mimeType,
        settings: getSettings(),
      });
      return json(res, 200, { text });
    } catch (error) {
      return json(res, 502, { error: error.message });
    }
  }

  if (pathname === '/api/ai/test' && req.method === 'POST') {
    try {
      const text = await callAnthropic({
        messages: [{ role: 'user', content: '只回复两个字：可用' }],
        maxTokens: 32,
      });
      return json(res, 200, { ok: true, text });
    } catch (error) {
      return json(res, 502, { ok: false, error: error.message });
    }
  }

  if (pathname === '/api/records' && req.method === 'POST') {
    const body = await readBody(req);
    let audioFile = '';
    if (body.audioBase64) audioFile = saveAudio(body.audioBase64, body.mimeType);
    const record = {
      id: body.id || crypto.randomUUID(),
      questionId: body.questionId,
      questionType: body.questionType,
      category: body.category || '',
      title: body.title || '',
      prompt: body.prompt || '',
      transcript: String(body.transcript || ''),
      durationSec: Number(body.durationSec) || 0,
      audioFile,
      analysis: body.analysis || null,
      createdAt: body.createdAt || new Date().toISOString(),
    };
    addRecord(record);
    return json(res, 200, { record });
  }

  const recordMatch = pathname.match(/^\/api\/records\/([^/]+)$/);
  if (recordMatch && req.method === 'DELETE') {
    const ok = removeRecord(recordMatch[1]);
    return json(res, ok ? 200 : 404, { ok });
  }

  if (pathname === '/api/drills' && req.method === 'GET') {
    // 每次最多推荐 3 个值得学习的项目，控制训练负担
    return json(res, 200, { drills: buildDrills(3) });
  }

  const masteredMatch = pathname.match(/^\/api\/vocabulary\/([^/]+)\/mastered$/);
  if (masteredMatch && req.method === 'POST') {
    const body = await readBody(req);
    const ok = setVocabularyMastered(masteredMatch[1], Boolean(body.mastered));
    return json(res, ok ? 200 : 404, { ok });
  }

  if (pathname === '/api/profile/expressions' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body.text || !String(body.text).trim()) {
      return json(res, 400, { error: '表达内容不能为空。' });
    }
    const profile = addExpression(String(body.text).trim(), String(body.context || ''));
    return json(res, 200, { profile });
  }

  const audioMatch = pathname.match(/^\/api\/audio\/([^/]+)$/);
  if (audioMatch && req.method === 'GET') {
    const file = audioPath(audioMatch[1]);
    if (!fs.existsSync(file)) return json(res, 404, { error: '录音不存在' });
    const ext = file.split('.').pop();
    const mime = ext === 'wav' ? 'audio/wav' : ext === 'm4a' ? 'audio/mp4' : 'audio/webm';
    res.writeHead(200, { 'Content-Type': mime, 'Content-Length': fs.statSync(file).size });
    return fs.createReadStream(file).pipe(res);
  }

  if (typeof next === 'function') return next();
  return json(res, 404, { error: '接口不存在' });
}
