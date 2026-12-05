/**
 * Filtro simples de palavrões para chat e apelidos (pt-BR).
 * Normaliza acentos, troca de letras por números (p0rr4) e letras repetidas (porrrra)
 * antes de comparar. A palavra trocada vira asteriscos.
 */
const BAD = [
  'porra', 'caralho', 'buceta', 'boceta', 'xoxota', 'piroca', 'pica', 'rola', 'cacete', 'merda', 'bosta',
  'puta', 'puto', 'putao', 'putona', 'putinha', 'putaria', 'fdp', 'filhodaputa', 'vagabunda', 'vagabundo', 'arrombado', 'arrombada',
  'cuzao', 'cuzão', 'cu', 'viado', 'viadinho', 'bicha', 'traveco', 'sapatao', 'macaco', 'crioulo',
  'retardado', 'mongol', 'otario', 'babaca', 'idiota', 'imbecil', 'corno', 'vsf', 'vtnc', 'tnc', 'pqp',
  'foder', 'fuder', 'fodase', 'foda', 'fodido', 'punheta', 'gozar', 'safada', 'safado', 'piranha',
  'nazista', 'hitler',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

const norm = (s: string) => s
  .toLowerCase()
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[013457@$!]/g, (c) => LEET[c] ?? c)
  .replace(/(.)\1+/g, '$1');

const BAD_SET = new Set(BAD.map(norm));
// palavras curtas que viram falso positivo dentro de outras ("cu" em "custa"), só contam isoladas
const SHORT = new Set(['cu', 'tnc', 'vsf', 'pqp', 'fdp', 'pica', 'rola', 'puto', 'puta', 'foda']);
const LONG = [...BAD_SET].filter((w) => !SHORT.has(w) && w.length >= 5);

export function hasProfanity(text: string) {
  const words = text.split(/[^\p{L}\p{N}@$!]+/u).filter(Boolean).map(norm);
  if (words.some((w) => BAD_SET.has(w))) return true;
  const joined = norm(text.replace(/[^\p{L}\p{N}@$!]/gu, ''));
  return LONG.some((w) => joined.includes(w));
}

/** Troca as palavras ofensivas por asteriscos, mantendo o resto da frase. */
export function censor(text: string) {
  return text.replace(/[\p{L}\p{N}@$!]+/gu, (w) => {
    const n = norm(w);
    if (BAD_SET.has(n) || (!SHORT.has(n) && LONG.some((b) => n.includes(b)))) return '*'.repeat(Math.min(w.length, 6));
    return w;
  });
}

/** Apelido ofensivo vira "Jogador" + número. */
export function cleanNickname(nick: string) {
  return hasProfanity(nick) ? `Jogador${Math.floor(1000 + Math.random() * 9000)}` : nick;
}
