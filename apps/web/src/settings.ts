import { useEffect, useState } from 'react';

/** Preferências do jogador, guardadas no navegador. */
export interface Settings {
  // sons
  sounds: boolean;          // batida da peça, passe, compra, vitória
  // narração
  voice: boolean;           // liga/desliga toda a narração
  voicePass: boolean;       // "Fulano passou"
  voiceTurn: boolean;       // "Sua vez"
  voiceResult: boolean;     // resultado da rodada / partida
  // efeitos visuais
  fxBatida: boolean;        // efeito de tela cheia ao bater
  confetti: boolean;        // confete nos efeitos
  shake: boolean;           // tremor da tela e da mesa
  playAnim: boolean;        // peça voando e impacto ao jogar
  comboTag: boolean;        // aviso "Carroça de 5!"
  chatBubbles: boolean;     // balões de chat/passou em cima dos jogadores
}

export const DEFAULT_SETTINGS: Settings = {
  sounds: true,
  voice: true, voicePass: true, voiceTurn: true, voiceResult: true,
  fxBatida: true, confetti: true, shake: true, playAnim: true, comboTag: true, chatBubbles: true,
};

function load(): Settings {
  try {
    const s = { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('settings') ?? '{}') };
    // compatibilidade com as chaves antigas de som e voz
    if (localStorage.getItem('muted') === '1' && !localStorage.getItem('settings')) s.sounds = false;
    if (localStorage.getItem('voice') === '0' && !localStorage.getItem('settings')) s.voice = false;
    return s;
  } catch { return { ...DEFAULT_SETTINGS }; }
}

let current = load();
const listeners = new Set<(s: Settings) => void>();
applyBodyClasses();

function applyBodyClasses() {
  const b = document.body.classList;
  b.toggle('no-play-anim', !current.playAnim);
  b.toggle('no-shake', !current.shake);
  b.toggle('no-confetti', !current.confetti);
}

export const settings = {
  get: () => current,
  set(patch: Partial<Settings>) {
    current = { ...current, ...patch };
    try { localStorage.setItem('settings', JSON.stringify(current)); } catch { /* sem storage */ }
    applyBodyClasses();
    listeners.forEach((fn) => fn(current));
  },
  reset() { settings.set({ ...DEFAULT_SETTINGS }); },
  subscribe(fn: (s: Settings) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
};

export function useSettings(): [Settings, (p: Partial<Settings>) => void] {
  const [s, setS] = useState(current);
  useEffect(() => settings.subscribe(setS), []);
  return [s, settings.set];
}
