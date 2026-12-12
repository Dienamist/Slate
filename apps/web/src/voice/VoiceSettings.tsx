import { Card, Select } from '@slate/ui';
import { useState } from 'react';
import { SecretField } from '../sections/settings/SecretField';
import { loadVoiceLang, saveVoiceLang, type VoiceLang } from './deepgram';

const LANGS: Array<{ id: VoiceLang; label: string }> = [
  { id: 'multi', label: 'English + Urdu/Hindi mix (Urdu comes out in Hindi script)' },
  { id: 'ur', label: 'Urdu (Urdu script; English words may be transliterated)' },
  { id: 'en', label: 'English' },
];

const LABELS = LANGS.map((lang) => lang.label);
const DEFAULT_LABEL = LANGS[0]?.label ?? '';

/** Voice settings (SPEC §9): the Deepgram key and the dictation language. */
export function VoiceSettings() {
  const [lang, setLang] = useState<VoiceLang>(() => loadVoiceLang());
  const label = LANGS.find((entry) => entry.id === lang)?.label ?? DEFAULT_LABEL;

  function change(value: string): void {
    const next = LANGS.find((entry) => entry.label === value)?.id ?? 'multi';
    setLang(next);
    saveVoiceLang(next);
  }

  return (
    <Card title="VOICE">
      <div className="st-stack">
        <SecretField
          name="deepgram"
          label="DEEPGRAM KEY"
          hint="Stored on this device only, sealed with your passcode. Anyone who unlocks this device can use it."
        />
        <Select label="LANGUAGE" value={label} options={LABELS} onChange={change} />
      </div>
    </Card>
  );
}

export default VoiceSettings;
