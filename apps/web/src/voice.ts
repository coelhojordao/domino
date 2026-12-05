// Narrador usando a voz do próprio navegador (Web Speech API): grátis e funciona sem internet.
let enabled = (() => { try { return localStorage.getItem('voice') !== '0'; } catch { return true; } })();
let voice: SpeechSynthesisVoice | null = null;

function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const all = speechSynthesis.getVoices();
  // prefere vozes pt-BR mais naturais (Google / Microsoft "Online")
  voice =
    all.find((v) => /pt-BR/i.test(v.lang) && /google|natural|online/i.test(v.name)) ??
    all.find((v) => /pt-BR/i.test(v.lang)) ??
    all.find((v) => /^pt/i.test(v.lang)) ??
    null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

export const voiceFx = {
  /** Fala uma frase. `urgent` corta o que estava falando (ex.: resultado da rodada). */
  say(text: string, urgent = false) {
    if (!enabled || !('speechSynthesis' in window)) return;
    try {
      if (urgent) speechSynthesis.cancel();
      // não deixa acumular fila de falas atrasadas
      if (!urgent && speechSynthesis.pending) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'pt-BR';
      if (voice) u.voice = voice;
      u.rate = 1.12;
      u.pitch = 1.05;
      speechSynthesis.speak(u);
    } catch { /* navegador sem suporte */ }
  },
  isOn: () => enabled,
  toggle() {
    enabled = !enabled;
    try { localStorage.setItem('voice', enabled ? '1' : '0'); } catch { /* ignora */ }
    if (!enabled && 'speechSynthesis' in window) speechSynthesis.cancel();
    return enabled;
  },
};

const KIND_SPEECH: Record<string, string> = {
  simples: 'bateu',
  carroca: 'bateu de carroça',
  'la-e-lo': 'bateu de lá e lô',
  cruzada: 'bateu de cruzada',
  'cinco-carrocas': 'recebeu cinco carroças e ganhou a rodada',
};

/** Frase do resultado da rodada. */
export function resultSpeech(opts: {
  kind: string; winnerName: string | null; teamName: string | null; points: number; matchOver: boolean; iWon: boolean | null;
}) {
  if (opts.kind === 'trancado') {
    if (!opts.winnerName) return 'Jogo trancado! Empate, ninguém pontua.';
    return `Jogo trancado! ${opts.winnerName} tinha menos pontos. Mais ${opts.points} para ${opts.teamName}.`;
  }
  let s = `${opts.winnerName} ${KIND_SPEECH[opts.kind]}! Mais ${opts.points} ${opts.points === 1 ? 'ponto' : 'pontos'} para ${opts.teamName}.`;
  if (opts.matchOver) s += opts.iWon === null ? ' Fim de jogo, empate!' : opts.iWon ? ' Fim de jogo. Vitória!' : ' Fim de jogo.';
  return s;
}
