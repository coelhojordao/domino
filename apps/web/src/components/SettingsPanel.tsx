import { useSettings, settings, type Settings } from '../settings';
import { voiceFx } from '../voice';
import { sfx } from '../sound';
import { Icon } from './Icon';

type Key = keyof Settings;

function Toggle({ k, label, hint, disabled }: { k: Key; label: string; hint?: string; disabled?: boolean }) {
  const [s, set] = useSettings();
  const on = s[k];
  return (
    <label className={`set-row ${disabled ? 'disabled' : ''}`}>
      <span className="set-text">
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </span>
      <button type="button" role="switch" aria-checked={on} disabled={disabled}
        className={`switch ${on ? 'on' : ''}`} onClick={() => set({ [k]: !on } as Partial<Settings>)}>
        <i />
      </button>
    </label>
  );
}

/** Configurações de som, narração e efeitos. Abre pela engrenagem no menu e na mesa. */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const [s] = useSettings();
  return (
    <div className="hall-bg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="hall settings">
        <div className="hall-tabs">
          <h3 className="set-title"><Icon name="gear" size={20} /> Configurações</h3>
          <button className="icon-btn" onClick={onClose} title="Fechar"><Icon name="close" /></button>
        </div>
        <div className="hall-body">
          <section>
            <h4>Sons</h4>
            <Toggle k="sounds" label="Efeitos sonoros" hint="Batida da peça, passe, compra e fim de rodada." />
            <button className="btn-ghost small test-btn" disabled={!s.sounds} onClick={() => sfx.clack()}>Testar som</button>
          </section>

          <section>
            <h4>Narração</h4>
            <Toggle k="voice" label="Narração por voz" hint="Usa a voz do próprio navegador, em português." />
            <Toggle k="voicePass" label="Avisar quem passou" hint={'"Fulano passou"'} disabled={!s.voice} />
            <Toggle k="voiceTurn" label="Avisar a sua vez" hint={'"Sua vez"'} disabled={!s.voice} />
            <Toggle k="voiceResult" label="Anunciar o resultado" hint={'"Fulano bateu de lá e lô! Mais 2 pontos…"'} disabled={!s.voice} />
            <button className="btn-ghost small test-btn" disabled={!s.voice} onClick={() => voiceFx.test()}>Testar voz</button>
          </section>

          <section>
            <h4>Efeitos visuais</h4>
            <Toggle k="fxBatida" label="Efeito ao bater" hint="Tela cheia com o tipo da batida (BATEU!, LÁ E LÔ!, CRUZADA!…)." />
            <Toggle k="confetti" label="Confete" hint="Nos efeitos de batida." disabled={!s.fxBatida} />
            <Toggle k="shake" label="Tremor da tela" hint="Mesa treme ao jogar carroças e nas batidas fortes." />
            <Toggle k="playAnim" label="Animação das jogadas" hint="Peça voando até a mesa, impacto e poeira." />
            <Toggle k="comboTag" label="Aviso de carroça" hint={'Mostra "Carroça de 5!" na mesa.'} />
            <Toggle k="chatBubbles" label="Balões em cima dos jogadores" hint="Mensagens do chat e avisos de passe." />
          </section>

          <div className="row-btns set-foot">
            <button className="btn-ghost small" onClick={() => settings.reset()}>Restaurar padrão</button>
            <button className="btn-play small" onClick={onClose}>Pronto</button>
          </div>
        </div>
      </div>
    </div>
  );
}
