// YDS Serdar — sınav modları, soru üretimi ve sınav ekranı
import * as store from './storage.js';
import * as speech from './speech.js';

export const MODES = [
  { id: 'meaning', icon: '🇹🇷', title: 'Anlam', desc: 'İngilizce kelime → 4 Türkçe şık' },
  { id: 'listening', icon: '🎧', title: 'Dinleme', desc: 'Kelime seslendirilir → 4 Türkçe şık' },
  { id: 'image', icon: '🖼️', title: 'Görsel', desc: 'Görsel → 4 İngilizce şık (ipucu yarı XP)' },
  { id: 'synonym', icon: '🔁', title: 'Eş Anlamlı', desc: 'Kelime → doğru eş anlamlıyı bul' },
  { id: 'cloze', icon: '🧩', title: 'YDS Cümle Tamamlama', desc: 'Boşluğa uygun kelime, 5 şık + çözüm' },
];

// ---------- yardımcılar ----------
const shuffle = (a) => {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s) => s.toLocaleLowerCase('tr').trim();
const meaningParts = (m) => new Set(norm(m).replace(/\([^)]*\)/g, ' ').split(/[,/;]+/).map((x) => x.trim()).filter(Boolean));
const overlap = (a, b) => {
  for (const x of a) if (b.has(x)) return true;
  return false;
};

// ---------- cümle tamamlama: çekimli hâller ----------
export function inflections(w) {
  const f = new Set([w, w + 's', w + 'es', w + 'ed', w + 'd', w + 'ing', w + 'ly']);
  if (w.endsWith('e')) f.add(w.slice(0, -1) + 'ing');
  if (/[^aeiou]y$/.test(w)) { f.add(w.slice(0, -1) + 'ies'); f.add(w.slice(0, -1) + 'ied'); }
  if (/[^aeiou][aeiou][bdgklmnprt]$/.test(w)) { f.add(w + w.at(-1) + 'ed'); f.add(w + w.at(-1) + 'ing'); }
  if (w.endsWith('ie')) f.add(w.slice(0, -2) + 'ying');
  return [...f].sort((a, b) => b.length - a.length);
}
export function findCloze(sentence, lemma) {
  if (!sentence || !lemma) return null;
  const toks = lemma.toLowerCase().split(/\s+/);
  const pats = [];
  if (toks.length > 1) for (const f of inflections(toks[0])) pats.push(`\\b${reEsc(f)}\\s+${toks.slice(1).map(reEsc).join('\\s+')}\\b`);
  for (const f of inflections(toks[0])) pats.push(`\\b${reEsc(f)}\\b`);
  for (const p of pats) {
    const m = sentence.match(new RegExp(p, 'i'));
    if (m) return m[0];
  }
  return null;
}
const clozeOf = (w) => (w.cloze && w.exampleEn.includes(w.cloze) ? w.cloze : findCloze(w.exampleEn, w.lemma));

function inflectLike(base, form, other) {
  const b = base.toLowerCase().split(/\s+/)[0];
  const f = form.toLowerCase().split(/\s+/)[0];
  const o = other.split(/\s+/);
  let w = o[0];
  if (f !== b) {
    if (/ing$/.test(f)) w = /ie$/.test(w) ? w.slice(0, -2) + 'ying' : /[^aeiou]e$/.test(w) && !/ee$/.test(w) ? w.slice(0, -1) + 'ing' : w + 'ing';
    else if (/ed$/.test(f) || (/d$/.test(f) && b.endsWith('e'))) w = w.endsWith('e') ? w + 'd' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ied' : w + 'ed';
    else if (/s$/.test(f) && !/s$/.test(b)) w = /(s|sh|ch|x|z)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's';
  }
  // çok kelimeli cevapta (abstain from) çeldiricinin kendi edatı korunur
  return [w, ...o.slice(1)].join(' ');
}

/** Çeldiriciler: önce aynı pos, anlamı çakışmayan, etiketi tekrar etmeyen kelimeler */
function distractors(target, all, n, labelFn, extraOk = () => true) {
  const tParts = meaningParts(target.meaning);
  const used = new Set([norm(labelFn(target))]);
  const ok = (w) => w.id !== target.id && w.lemma !== target.lemma && !overlap(tParts, meaningParts(w.meaning)) && extraOk(w);
  const out = [];
  const take = (list) => {
    for (const w of shuffle(list)) {
      if (out.length >= n) break;
      const lbl = labelFn(w);
      if (!lbl || used.has(norm(lbl)) || !ok(w)) continue;
      used.add(norm(lbl));
      out.push(w);
    }
  };
  take(all.filter((w) => w.pos === target.pos));
  if (out.length < n) take(all);
  return out;
}

export function eligible(mode, w) {
  if (mode === 'synonym') return w.synonyms && w.synonyms.length > 0;
  if (mode === 'cloze') return !!clozeOf(w);
  return true;
}

/** Soru listesi üret */
export function buildQuestions({ mode, count, pool, all }) {
  let items = shuffle(pool.filter((w) => eligible(mode, w)));
  if (count !== 'all') items = items.slice(0, count);
  return items
    .map((w) => {
      if (mode === 'meaning' || mode === 'listening') {
        const ds = distractors(w, all, 3, (x) => x.meaning);
        return { mode, word: w, options: shuffle([w, ...ds].map((x) => ({ label: x.meaning, correct: x.id === w.id }))) };
      }
      if (mode === 'image') {
        const ds = distractors(w, all, 3, (x) => x.lemma);
        return { mode, word: w, options: shuffle([w, ...ds].map((x) => ({ label: x.lemma, correct: x.id === w.id }))) };
      }
      if (mode === 'synonym') {
        const right = shuffle(w.synonyms)[0];
        const tSyn = new Set(w.synonyms.map(norm));
        const ds = distractors(w, all, 3, (x) => (x.synonyms[0] || ''), (x) => x.synonyms.length && !x.synonyms.some((s) => tSyn.has(norm(s))));
        const opts = [{ label: right, correct: true }, ...ds.map((x) => ({ label: shuffle(x.synonyms)[0], correct: false }))];
        return { mode, word: w, options: shuffle(opts) };
      }
      // cloze
      const c = clozeOf(w);
      const ds = distractors(w, all, 4, (x) => x.lemma, (x) => x.lemma.split(' ').length <= 3);
      const answer = c.toLowerCase();
      const opts = [{ label: answer, correct: true }, ...ds.map((x) => ({ label: inflectLike(w.lemma, c, x.lemma), correct: false }))];
      const sentence = w.exampleEn.replace(c, '\u0000');
      return { mode, word: w, cloze: c, sentence, options: shuffle(opts) };
    })
    .filter((q) => q.options.length >= (q.mode === 'cloze' ? 3 : 2));
}

// ---------- ekran ----------
const quizState = { setup: { mode: 'meaning', count: 10, scope: 'all', pack: 1 }, run: null };

export function renderQuiz(view, ctx, sub) {
  if (sub === 'quick') {
    quizState.setup = { ...quizState.setup, mode: 'meaning', count: 10, scope: 'all' };
    start(view, ctx);
    return;
  }
  if (quizState.run && !quizState.run.finished) return renderQuestion(view, ctx);
  renderSetup(view, ctx);
}

function renderSetup(view, ctx) {
  const s = quizState.setup;
  const packs = [...new Set(ctx.words.map((w) => w.pack))];
  const speechOk = speech.supported();
  view.innerHTML = `
    <div class="section-head"><h2>📝 Sınav</h2><small>${ctx.words.length} kelime hazır</small></div>
    <div class="modes" role="group" aria-label="Sınav modu">
      ${MODES.map((m) => `
        <button type="button" class="mode" data-mode="${m.id}" aria-pressed="${s.mode === m.id}" ${m.id === 'listening' && !speechOk ? 'disabled title="Bu cihazda ses desteği yok"' : ''}>
          <span class="mi" aria-hidden="true">${m.icon}</span>
          <span><b>${m.title}</b><small>${m.desc}</small></span>
        </button>`).join('')}
    </div>
    <div class="field"><span class="lbl" id="cntL">Soru sayısı</span>
      <div class="seg" role="group" aria-labelledby="cntL">
        ${[10, 20, 'all'].map((c) => `<button type="button" data-count="${c}" aria-pressed="${String(s.count) === String(c)}">${c === 'all' ? 'Tüm paket' : c}</button>`).join('')}
      </div>
    </div>
    <div class="field"><span class="lbl" id="scpL">Kapsam</span>
      <div class="seg" role="group" aria-labelledby="scpL">
        <button type="button" data-scope="all" aria-pressed="${s.scope === 'all'}">Tüm kelimeler</button>
        <button type="button" data-scope="pack" aria-pressed="${s.scope === 'pack'}">Seçili paket</button>
        <button type="button" data-scope="hard" aria-pressed="${s.scope === 'hard'}">Zorlandıklarım</button>
      </div>
    </div>
    <div class="field" id="packField" ${s.scope === 'pack' ? '' : 'hidden'}>
      <label for="packSel">Paket</label>
      <select id="packSel" class="input">${packs.map((p) => `<option value="${p}" ${p === s.pack ? 'selected' : ''}>Paket ${p} (${(p - 1) * 50 + 1}–${p * 50})</option>`).join('')}</select>
    </div>
    <button type="button" class="btn primary block" id="startQuiz" style="margin-top:18px">Sınavı Başlat ▶</button>`;
  view.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { s.mode = b.dataset.mode; renderSetup(view, ctx); }));
  view.querySelectorAll('[data-count]').forEach((b) => b.addEventListener('click', () => { s.count = b.dataset.count === 'all' ? 'all' : +b.dataset.count; renderSetup(view, ctx); }));
  view.querySelectorAll('[data-scope]').forEach((b) => b.addEventListener('click', () => { s.scope = b.dataset.scope; renderSetup(view, ctx); }));
  view.querySelector('#packSel')?.addEventListener('change', (e) => { s.pack = +e.target.value; });
  view.querySelector('#startQuiz').addEventListener('click', () => start(view, ctx));
}

function start(view, ctx) {
  const s = quizState.setup;
  let pool = ctx.words;
  if (s.scope === 'pack') pool = ctx.words.filter((w) => w.pack === s.pack);
  if (s.scope === 'hard') {
    const ids = new Set(store.strugglingWords(ctx.words));
    pool = ctx.words.filter((w) => ids.has(w.id));
  }
  if (s.mode === 'image') {
    // görseli olanlar öne
    const withImg = pool.filter((w) => ctx.hasImage(w));
    if (withImg.length >= 4) pool = withImg;
  }
  const questions = buildQuestions({ mode: s.mode, count: s.count, pool, all: ctx.words });
  if (!questions.length) {
    ctx.toast(s.scope === 'hard' ? 'Henüz zorlandığın kelime yok. Önce kartlarla çalış 💪' : 'Bu seçimle soru üretilemedi.');
    quizState.run = null;
    renderSetup(view, ctx);
    return;
  }
  quizState.run = { questions, i: 0, answered: false, correct: 0, xp: 0, wrong: [], hint: false, finished: false };
  renderQuestion(view, ctx);
}

function renderQuestion(view, ctx) {
  const r = quizState.run;
  if (r.answered) {
    // cevaplanmış soruya geri dönüldüyse (sekme değişimi) bir sonrakine geç
    r.i++;
    r.answered = false;
    r.hint = false;
  }
  if (r.i >= r.questions.length) return renderResult(view, ctx);
  const q = r.questions[r.i];
  const w = q.word;
  const keys = q.mode === 'cloze' ? ['A', 'B', 'C', 'D', 'E'] : ['1', '2', '3', '4'];
  let prompt = '';
  if (q.mode === 'meaning') {
    prompt = `<div class="q-prompt"><div class="qsub">Bu kelimenin anlamı nedir?</div><div class="qword">${esc(w.word)}</div><div class="qsub">${esc(w.phonetic)} · ${esc(w.trPronunciation)}</div></div>`;
  } else if (q.mode === 'listening') {
    prompt = `<div class="q-prompt"><div class="qsub">Dinle ve anlamını seç</div><button type="button" class="big-speak" id="qSpeak" aria-label="Kelimeyi tekrar dinle">🔊</button><div class="qsub">Tekrar dinlemek için dokun</div></div>`;
  } else if (q.mode === 'image') {
    prompt = `<div class="q-media" style="--accent:${w.accentColor}">${ctx.media(w, { hideHook: true, eager: true })}</div>
      <div class="q-prompt"><div class="qsub">Bu görsel hangi kelimeyi anlatıyor?</div></div>
      ${r.hint ? `<div class="hint-reveal">💡 ${esc(w.mnemonicHook)}</div>` : ''}`;
  } else if (q.mode === 'synonym') {
    prompt = `<div class="q-prompt"><div class="qsub">Eş anlamlısı hangisi?</div><div class="qword">${esc(w.word)}</div><div class="qsub">${esc(w.meaning)}</div></div>`;
  } else {
    const [a, b] = q.sentence.split('\u0000');
    prompt = `<div class="qsub" style="color:var(--muted);font-size:13px;margin-bottom:6px">Boşluğa en uygun ifadeyi seçin.</div>
      <p class="q-sentence" lang="en">${esc(a)}<span class="blank" aria-label="boşluk">-------</span>${esc(b)}</p>`;
  }
  view.innerHTML = `
    <div class="session-head">
      <button type="button" class="icon-btn" id="qExit" aria-label="Sınavdan çık">✕</button>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${r.questions.length}" aria-valuenow="${r.i}"><i style="width:${(r.i / r.questions.length) * 100}%"></i></div>
      <small>${r.i + 1}/${r.questions.length}</small>
    </div>
    <div class="card q-card">
      ${prompt}
      <div class="options" role="group" aria-label="Şıklar">
        ${q.options.map((o, k) => `<button type="button" class="opt" data-k="${k}" ${q.mode === 'image' || q.mode === 'cloze' || q.mode === 'synonym' ? 'lang="en"' : ''}><span class="key">${keys[k]}</span><span>${esc(o.label)}</span></button>`).join('')}
      </div>
      <div id="qAfter"></div>
      <div class="q-foot">
        ${q.mode === 'image' ? `<button type="button" class="btn small hint-btn" id="qHint" aria-pressed="${r.hint}">💡 İpucu ${r.hint ? '(XP yarı)' : ''}</button>` : '<span></span>'}
        <span class="muted" style="font-size:13px">✨ ${r.xp} XP</span>
      </div>
    </div>`;

  const say = () => speech.speak(w.lemma, { lang: ctx.settings().accent, rate: ctx.settings().rate });
  if (q.mode === 'listening') {
    view.querySelector('#qSpeak').addEventListener('click', say);
    setTimeout(say, 250);
  }
  view.querySelector('#qExit').addEventListener('click', async () => {
    if (await ctx.confirm('Sınavdan çık', 'Bu sınavdaki ilerlemen kaydedilmeyecek. Çıkmak istiyor musun?', 'Çık')) {
      quizState.run = null;
      renderSetup(view, ctx);
    }
  });
  view.querySelector('#qHint')?.addEventListener('click', () => {
    if (r.answered || r.hint) return;
    r.hint = true;
    renderQuestion(view, ctx);
  });
  view.querySelectorAll('.opt').forEach((b) => b.addEventListener('click', () => answer(view, ctx, +b.dataset.k)));
  ctx.onKey((e) => {
    if (r.answered) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') { e.preventDefault(); next(view, ctx); }
      return;
    }
    const k = keys.indexOf(e.key.toUpperCase());
    if (k >= 0 && k < q.options.length) answer(view, ctx, k);
  });
}

function answer(view, ctx, k) {
  const r = quizState.run;
  if (r.answered) return;
  r.answered = true;
  const q = r.questions[r.i];
  const w = q.word;
  const ok = q.options[k].correct;
  const xp = ok ? (r.hint ? Math.round(store.XP.quiz / 2) : store.XP.quiz) : 0;
  if (ok) r.correct++;
  else r.wrong.push(w.id);
  r.xp += xp;
  store.quizResult(w.id, ok, xp);
  ctx.refreshHeader();

  view.querySelectorAll('.opt').forEach((b, i) => {
    b.disabled = true;
    if (q.options[i].correct) b.classList.add('correct');
    else if (i === k) b.classList.add('wrong');
  });
  const right = q.options.find((o) => o.correct).label;
  const after = view.querySelector('#qAfter');
  if (q.mode === 'cloze') {
    after.innerHTML = `<div class="solution" role="region" aria-label="Çözüm">
      <h3>${ok ? '✅ Doğru!' : '❌ Yanlış'} — ÇÖZÜM</h3>
      <p><span class="lbl">Doğru cevap</span><br><b lang="en">${esc(right)}</b> (${esc(w.word)}: ${esc(w.meaning)})</p>
      <p><span class="lbl">Cümlenin Türkçesi</span><br>${esc(w.exampleTr)}</p>
      <p><span class="lbl">Sınav tüyosu</span><br>${esc(w.examTip)}</p>
    </div>`;
  } else {
    after.innerHTML = `<div class="solution" role="status">
      <h3>${ok ? '✅ Doğru!' : '❌ Yanlış'}</h3>
      <p><b lang="en">${esc(w.word)}</b> = ${esc(w.meaning)}</p>
      <p>💡 <b>${esc(w.mnemonicHook)}</b>: ${esc(w.mnemonicSentence)}</p>
    </div>`;
  }
  after.insertAdjacentHTML('beforeend', `<button type="button" class="btn primary block" id="qNext" style="margin-top:12px">${r.i + 1 < r.questions.length ? 'Sonraki soru →' : 'Sonuçları gör 🏁'}</button>`);
  const nb = view.querySelector('#qNext');
  nb.addEventListener('click', () => next(view, ctx));
  nb.focus({ preventScroll: true });
  nb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function next(view, ctx) {
  const r = quizState.run;
  r.i++;
  r.answered = false;
  r.hint = false;
  renderQuestion(view, ctx);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderResult(view, ctx) {
  const r = quizState.run;
  r.finished = true;
  const total = r.questions.length;
  const pct = Math.round((r.correct / total) * 100);
  const wrongWords = r.wrong.map((id) => ctx.byId.get(id));
  const msg = pct >= 90 ? 'Muhteşem! 🏆' : pct >= 70 ? 'Çok iyi! 💪' : pct >= 50 ? 'İyi gidiyorsun 👍' : 'Tekrar zamanı 📚';
  view.innerHTML = `
    <div class="card done">
      <span class="big" aria-hidden="true">${pct >= 70 ? '🎉' : '📈'}</span>
      <h2>${msg}</h2>
      <div class="score-ring">${r.correct}/${total}</div>
      <div class="res-stats">
        <div class="card stat good"><b>%${pct}</b><span>Başarı</span></div>
        <div class="card stat"><b>${r.correct}</b><span>Doğru</span></div>
        <div class="card stat bad"><b>${r.wrong.length}</b><span>Yanlış</span></div>
      </div>
      <p class="muted">Bu sınavdan <b style="color:var(--gold)">✨ ${r.xp} XP</b> kazandın. Sonuçlar tekrar planına işlendi.</p>
      ${wrongWords.length ? `<h3 style="text-align:left;margin-top:16px;font-size:16px">Yanlışlar</h3>
        <ul class="wrong-list">${wrongWords.map((w) => `<li><b lang="en">${esc(w.word)}</b> — ${esc(w.meaning)}<br><small class="muted">💡 ${esc(w.mnemonicHook)}</small></li>`).join('')}</ul>` : ''}
      <div class="row">
        ${wrongWords.length ? `<a class="btn primary" href="#/study/ids/${r.wrong.join(',')}">🃏 Yanlışları karta ekle</a>` : ''}
        <button type="button" class="btn" id="again">🔄 Yeni sınav</button>
        <a class="btn ghost" href="#/home">Ana sayfa</a>
      </div>
    </div>`;
  view.querySelector('#again').addEventListener('click', () => { quizState.run = null; renderSetup(view, ctx); });
  quizState.run = null;
}
