// YDS Serdar — Web Speech API ile seslendirme (ses yoksa sessizce devre dışı)
const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
let voices = [];

function loadVoices() {
  try {
    voices = synth ? synth.getVoices() : [];
  } catch {
    voices = [];
  }
}
if (synth) {
  loadVoices();
  if ('onvoiceschanged' in synth) synth.addEventListener('voiceschanged', loadVoices);
}

export const supported = () => !!synth && typeof window.SpeechSynthesisUtterance === 'function';

function pickVoice(lang) {
  if (!voices.length) loadVoices();
  const norm = (v) => v.lang.replace('_', '-').toLowerCase();
  const want = lang.toLowerCase();
  const exact = voices.filter((v) => norm(v) === want);
  const pref = exact.find((v) => /natural|neural|google|samantha|daniel|aria|jenny|sonia|libby/i.test(v.name));
  return pref || exact[0] || voices.find((v) => norm(v).startsWith('en')) || null;
}

/** text'i okur. opts: {lang:'en-US'|'en-GB', rate:0.75..1, slow:bool} */
export function speak(text, { lang = 'en-US', rate = 0.9, slow = false } = {}) {
  if (!supported() || !text) return false;
  try {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.lang = v ? v.lang : lang;
    u.rate = slow ? Math.min(rate, 0.6) : rate;
    u.onerror = () => {};
    synth.speak(u);
    return true;
  } catch {
    return false;
  }
}
export function stop() {
  try {
    synth && synth.cancel();
  } catch {
    /* sessiz */
  }
}
