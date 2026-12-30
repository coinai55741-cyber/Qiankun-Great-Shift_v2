'use strict';
/* 預習生字頁：毛筆挖空字的筆順動畫、逐筆分解與例句。由遊戲首頁以 iframe 開啟，也可單獨打開。 */
const $ = id => document.getElementById(id);
const CHARS = ['𠊎', '尞', '係', '恁', '兜', '仰'];   // 要和 app.js 的 TARGET_CHARS 一致
const query = new URLSearchParams(window.location.search);
const embedded = query.get('embedded') === '1';
const isOpaqueOrigin = window.location.protocol === 'file:' || window.location.origin === 'null';
const hostOrigin = isOpaqueOrigin ? '*' : window.location.origin;
const tell = data => { if (embedded && window.parent !== window) window.parent.postMessage(data, hostOrigin); };
const loadScript = src => new Promise(resolve => {
  const s = document.createElement('script');
  s.src = src; s.onload = () => resolve(true); s.onerror = () => resolve(false);
  document.head.appendChild(s);
});

const GS = .38, GO = (512 - 1024 * GS) / 2;   // 與 app.js 相同的 1024 字格換算
const stage = $('stage'), ctx = stage.getContext('2d');
const audio = new Audio();
let strokeData = null, current = CHARS[0], animId = 0, lists = null, listToken = 0;

const glyphSpace = g => g.setTransform(GS, 0, 0, -GS, GO, GO + 900 * GS);

function drawGrid(g) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, 512, 512);
  g.strokeStyle = '#d4cbb8'; g.lineWidth = 1; g.setLineDash([5, 7]);
  g.beginPath();
  g.moveTo(256, 20); g.lineTo(256, 492); g.moveTo(20, 256); g.lineTo(492, 256);
  g.stroke(); g.setLineDash([]);
}

/* done 之前的筆畫畫成黑色；第 done 筆依 progress（0–1）沿中心線展開，用筆畫外框裁切 */
function paint(g, sd, done, progress = 0) {
  drawGrid(g);
  glyphSpace(g);
  sd.s.forEach((path, i) => {
    g.fillStyle = i < done ? '#24221d' : '#ddd6c6';
    g.fill(new Path2D(path));
  });
  if (done >= sd.s.length || !progress) return;
  const median = sd.m[done];
  const lengths = median.slice(1).map((p, i) => Math.hypot(p[0] - median[i][0], p[1] - median[i][1]));
  let left = lengths.reduce((a, b) => a + b, 0) * progress;
  g.save();
  g.clip(new Path2D(sd.s[done]));
  g.strokeStyle = '#b3402e'; g.lineWidth = 160; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); g.moveTo(...median[0]);
  for (let i = 0; i < lengths.length && left > 0; i++) {
    const r = Math.min(1, left / lengths[i]);
    g.lineTo(median[i][0] + (median[i + 1][0] - median[i][0]) * r, median[i][1] + (median[i + 1][1] - median[i][1]) * r);
    left -= lengths[i];
  }
  g.stroke();
  g.restore();
}

function animate() {
  cancelAnimationFrame(animId);
  const sd = strokeData?.[current];
  if (!sd) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { paint(ctx, sd, sd.s.length); return; }
  const PER = 550, GAP = 200, start = performance.now();
  const frame = now => {
    const t = Math.max(0, now - start), done = Math.floor(t / (PER + GAP));   // 第一格的時間戳可能比 start 早
    if (done >= sd.s.length) { paint(ctx, sd, sd.s.length); return; }
    paint(ctx, sd, done, Math.max(.01, Math.min(1, (t - done * (PER + GAP)) / PER)));
    animId = requestAnimationFrame(frame);
  };
  animId = requestAnimationFrame(frame);
}

function showSteps() {
  const sd = strokeData?.[current];
  if (!sd) return;
  $('stepsTitle').textContent = `逐筆分解（共 ${sd.s.length} 筆）`;
  $('steps').replaceChildren(...sd.s.map((_, n) => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.setTransform(.11, 0, 0, -.11, 8, 8 + 900 * .11);
    for (let i = 0; i <= n; i++) { g.fillStyle = i === n ? '#d2342a' : '#24221d'; g.fill(new Path2D(sd.s[i])); }
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', `第 ${n + 1} 筆`);
    return c;
  }));
}

function stopAudio() {
  audio.pause();
  tell({ type: 'preview-audio', playing: false });
}

/* 例句：取題庫裡含這個字、長度 4–12 字的句子，由淺到深最多三句 */
function showExamples() {
  stopAudio();
  const clean = s => Array.from(s.replace(/[\p{P}\p{Z}\s]/gu, ''));
  const all = (lists || []).flat().filter(q => q.audio_url && q.hakka_hanji.split(current).length === 2
    && clean(q.hakka_hanji).length >= 4 && clean(q.hakka_hanji).length <= 12);
  const byLevel = new Map();
  for (const q of all) if (!byLevel.has(q.level)) byLevel.set(q.level, q);
  const picked = [...byLevel.values()].slice(0, 3);
  $('examples').replaceChildren(...picked.map(q => {
    const li = document.createElement('li'), button = document.createElement('button'), text = document.createElement('div');
    button.type = 'button'; button.textContent = '▶';
    button.setAttribute('aria-label', `聽例句：${q.hakka_hanji}`);
    button.onclick = () => {
      audio.src = q.audio_url.replace(/^data\//, '../data/');
      audio.play().then(() => { $('status').textContent = ''; }, () => { $('status').textContent = '音檔暫時無法播放，請稍後再試。'; });
    };
    text.append(Object.assign(document.createElement('strong'), { textContent: q.hakka_hanji }),
      Object.assign(document.createElement('span'), { textContent: q.chinese_sentence || '' }));
    li.append(button, text);
    return li;
  }));
}

async function loadSentences() {
  const token = ++listToken, dialect = $('dialect').value;
  let next;
  try {
    next = await Promise.all([1, 2, 3, 4, 5].map(async n => {
      const r = await fetch(`../data/quiz/questions_dialect_${dialect}_level_${n}.json?v=20261031-audio`);
      if (!r.ok) throw Error();
      return r.json();
    }));
  } catch {
    if (!window.QUIZ_OFFLINE) await loadScript('../data/quiz/questions_offline.js?v=20261031-audio');
    const offline = window.QUIZ_OFFLINE?.[dialect];
    next = offline ? [offline] : [];
  }
  if (token !== listToken) return;
  lists = next;
  $('status').textContent = next.length ? '' : '例句載入失敗，請重新整理再試。';
  showExamples();
}

function choose(ch) {
  current = ch;
  document.querySelectorAll('#chars button').forEach(b => b.setAttribute('aria-pressed', String(b.textContent === ch)));
  stage.setAttribute('aria-label', `「${ch}」的筆順動畫`);
  animate(); showSteps(); showExamples();
}

$('chars').append(...CHARS.map(ch => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = ch; b.onclick = () => choose(ch);
  return b;
}));
const hostDialect = query.get('dialect');
if (hostDialect && $('dialect').querySelector(`option[value="${CSS.escape(hostDialect)}"]`)) $('dialect').value = hostDialect;
$('dialect').onchange = loadSentences;
$('replay').onclick = animate;
audio.addEventListener('play', () => tell({ type: 'preview-audio', playing: true }));
audio.addEventListener('pause', () => tell({ type: 'preview-audio', playing: false }));
audio.addEventListener('ended', () => tell({ type: 'preview-audio', playing: false }));
document.addEventListener('keydown', event => { if (event.key === 'Escape') tell({ type: 'preview-close-request' }); });

fetch('strokes/strokes.json?v=20261231-dou').then(r => r.json())
  .catch(async () => (await loadScript('strokes/strokes.js')) ? window.STROKE_DATA_FILE : null)
  .then(data => {
    strokeData = data;
    if (!data) $('status').textContent = '筆順資料載入失敗，請重新整理再試。';
    choose(current);
  });
loadSentences();
