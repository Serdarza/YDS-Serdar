// YDS Serdar — ilerleme verisi (localStorage) + Leitner aralıklı tekrar
const KEY = 'yds-serdar';
export const SCHEMA_VERSION = 1;
export const INTERVALS = [0, 1, 3, 7, 14, 30, 60]; // gün — kutu 0..6
const DAY = 864e5;
const HOUR = 36e5;
export const XP = { good: 10, hard: 5, again: 2, quiz: 10 };

function defaults() {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: Date.now(),
    progress: {}, // id -> {box, due, seen, correct, wrong, lapses, last}
    favorites: [],
    settings: {
      dailyGoal: 20,
      showMeaningFirst: false,
      accent: 'en-US',
      rate: 0.9,
      autoSpeak: false,
    },
    stats: { xp: 0, streak: 0, lastActiveDay: null, days: {} }, // days: {YYYY-MM-DD: {reviewed, xp}}
  };
}

// İleride şema değişirse: MIGRATIONS[2] = (s) => { ...; return s; }
const MIGRATIONS = {
  1: (s) => s,
};

export function migrate(data) {
  if (!data || typeof data !== 'object' || !data.schemaVersion) return defaults();
  let s = data;
  for (let v = s.schemaVersion + 1; v <= SCHEMA_VERSION; v++) {
    if (MIGRATIONS[v]) s = MIGRATIONS[v](s);
    s.schemaVersion = v;
  }
  const d = defaults();
  s.settings = { ...d.settings, ...(s.settings || {}) };
  s.stats = { ...d.stats, ...(s.stats || {}) };
  s.progress = s.progress || {};
  s.favorites = s.favorites || [];
  return s;
}

let state = load();
const listeners = new Set();

function load() {
  try {
    return migrate(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    return defaults();
  }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Kaydedilemedi', e);
  }
  listeners.forEach((fn) => fn(state));
}
export const onChange = (fn) => listeners.add(fn);
export const getState = () => state;
export const settings = () => state.settings;
export function setSetting(k, v) {
  state.settings[k] = v;
  save();
}

// ---------- günler / seri ----------
export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function yesterdayKey() {
  return dayKey(Date.now() - DAY);
}
function recordActivity(xp, reviewed = 1) {
  const st = state.stats;
  const today = dayKey();
  if (st.lastActiveDay !== today) {
    st.streak = st.lastActiveDay === yesterdayKey() ? st.streak + 1 : 1;
    st.lastActiveDay = today;
  }
  const d = (st.days[today] ||= { reviewed: 0, xp: 0 });
  d.reviewed += reviewed;
  d.xp += xp;
  st.xp += xp;
}
export function currentStreak() {
  const st = state.stats;
  return st.lastActiveDay === dayKey() || st.lastActiveDay === yesterdayKey() ? st.streak : 0;
}
export function todayStats() {
  return state.stats.days[dayKey()] || { reviewed: 0, xp: 0 };
}

// ---------- Leitner ----------
export const prog = (id) => state.progress[id];

/** result: 'good' (Biliyorum) | 'hard' (Kararsızım) | 'again' (Tekrar Et) */
export function grade(id, result) {
  const now = Date.now();
  const p = (state.progress[id] ||= { box: 0, due: 0, seen: 0, correct: 0, wrong: 0, lapses: 0, last: 0 });
  if (result === 'good') {
    p.box = Math.min(p.box + 1, INTERVALS.length - 1);
    p.due = now + INTERVALS[p.box] * DAY;
    p.correct++;
  } else if (result === 'hard') {
    p.due = now + 12 * HOUR;
  } else {
    if (p.box > 0) p.lapses++;
    p.box = 0;
    p.due = now;
    p.wrong++;
  }
  p.seen++;
  p.last = now;
  const xp = XP[result] || 0;
  recordActivity(xp);
  save();
  return xp;
}

/** Sınav sonucunu Leitner'e işle. Doğru: vadesi gelmiş/yeni ise bir kutu ilerlet. Yanlış: kutu 0. */
export function quizResult(id, correct, xp) {
  const now = Date.now();
  const p = (state.progress[id] ||= { box: 0, due: 0, seen: 0, correct: 0, wrong: 0, lapses: 0, last: 0 });
  if (correct) {
    if (!p.seen || p.due <= now) {
      p.box = Math.min(p.box + 1, INTERVALS.length - 1);
      p.due = now + INTERVALS[p.box] * DAY;
    }
    p.correct++;
  } else {
    if (p.box > 0) p.lapses++;
    p.box = 0;
    p.due = now;
    p.wrong++;
  }
  p.seen++;
  p.last = now;
  recordActivity(xp, 0);
  save();
}

export const isLearned = (p) => !!p && p.box >= 1;
export const isDue = (p, now = Date.now()) => !!p && p.seen > 0 && p.due <= now;
export const isStruggling = (p) => !!p && p.seen > 0 && (p.lapses > 0 || p.wrong > p.correct) && p.box < 4;

export function counts(words) {
  const now = Date.now();
  let learned = 0, due = 0, hard = 0;
  for (const w of words) {
    const p = state.progress[w.id];
    if (isLearned(p)) learned++;
    if (isDue(p, now)) due++;
    if (isStruggling(p)) hard++;
  }
  return { learned, due, hard };
}

/** Günün Tekrarı: önce vadesi gelenler, sonra hedefe kadar yeni kelimeler (paket sırasıyla) */
export function dailyQueue(words) {
  const now = Date.now();
  const due = words
    .filter((w) => isDue(state.progress[w.id], now))
    .sort((a, b) => state.progress[a.id].due - state.progress[b.id].due)
    .map((w) => w.id);
  const goal = state.settings.dailyGoal;
  const remaining = Math.max(0, goal - todayStats().reviewed - due.length);
  const fresh = newWords(words, remaining);
  return [...due, ...fresh];
}
export function newWords(words, n) {
  return words.filter((w) => !state.progress[w.id]).slice(0, n).map((w) => w.id);
}
export function strugglingWords(words) {
  return words.filter((w) => isStruggling(state.progress[w.id])).map((w) => w.id);
}

// ---------- favoriler ----------
export const isFav = (id) => state.favorites.includes(id);
export function toggleFav(id) {
  const i = state.favorites.indexOf(id);
  if (i >= 0) state.favorites.splice(i, 1);
  else state.favorites.push(id);
  save();
  return i < 0;
}

// ---------- dışa / içe aktar / sıfırla ----------
export function exportJSON() {
  return JSON.stringify({ app: 'yds-serdar', exportedAt: new Date().toISOString(), ...state }, null, 1);
}
export function importJSON(text) {
  const data = JSON.parse(text);
  if (!data || data.app !== 'yds-serdar' || !data.schemaVersion) throw new Error('Bu dosya YDS Serdar yedeği değil.');
  if (data.schemaVersion > SCHEMA_VERSION) throw new Error('Yedek, uygulamanın daha yeni bir sürümüne ait.');
  delete data.app;
  delete data.exportedAt;
  state = migrate(data);
  save();
}
export function resetAll() {
  const keep = state.settings;
  state = defaults();
  state.settings = keep;
  save();
}
