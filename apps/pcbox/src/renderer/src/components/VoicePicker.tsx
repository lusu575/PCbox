import type { ReadingVoice } from "../../../shared/readingTypes";

interface VoicePickerProps {
  voices: ReadingVoice[];
  busy: boolean;
  onSelect: (voice: ReadingVoice) => void;
}

export function VoicePicker({ voices, busy, onSelect }: VoicePickerProps) {
  return (
    <section className="reading-panel voice-panel">
      <header>
        <div>
          <span className="panel-number">02</span>
          <strong>音色库</strong>
        </div>
        <small>{voices.length} 个可用音色</small>
      </header>
      <div className="voice-list">
        {voices.map((voice) => (
          <button
            className={voice.selected ? "voice-row is-selected" : "voice-row"}
            type="button"
            key={voice.id}
            disabled={busy || !voice.exists}
            onClick={() => onSelect(voice)}
          >
            <span className="voice-avatar" aria-hidden="true">
              {voice.name.slice(0, 1)}
            </span>
            <span>
              <strong>{voice.name}</strong>
              <small>
                {[voice.gender, voice.style, voice.description].filter(Boolean).join(" · ")}
              </small>
            </span>
            <b>{voice.selected ? "使用中" : "选用"}</b>
          </button>
        ))}
      </div>
    </section>
  );
}
