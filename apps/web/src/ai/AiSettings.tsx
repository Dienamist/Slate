import {
  AiError,
  chatValidated,
  estimateCost,
  z,
  type AiSettings as AiSettingsValues,
} from '@slate/core/ai';
import { Button, Card, TextInput, Toggle } from '@slate/ui';
import { useRef, useState } from 'react';
import { SecretField } from '../sections/settings/SecretField';
import { loadAiSettings, requireAiKey, saveAiSettings } from './engine';

const OK_PROMPT = 'Reply with JSON only: {"ok":true}';

const OK_SCHEMA = z.object({ ok: z.literal(true) });

export function AiSettings() {
  const [settings, setSettings] = useState<AiSettingsValues>(() => loadAiSettings());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const latest = useRef(settings);
  latest.current = settings;

  function change<K extends keyof AiSettingsValues>(key: K, value: AiSettingsValues[K]): void {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  function saveField<K extends keyof AiSettingsValues>(key: K, value: AiSettingsValues[K]): void {
    const next = { ...latest.current, [key]: value };
    latest.current = next;
    setSettings(next);
    saveAiSettings(next);
  }

  function setAutoApply(value: boolean): void {
    saveField('autoApply', value);
  }

  async function test(): Promise<void> {
    setTesting(true);
    setTestResult(null);
    setTestError(null);
    try {
      const key = requireAiKey();
      const res = await chatValidated(OK_SCHEMA, {
        settings: latest.current,
        key,
        tier: 'fast',
        messages: [{ role: 'user', content: OK_PROMPT }],
      });
      const cost = estimateCost(res.model, res.usage);
      setTestResult(`Working — ${res.model}, ${cost === null ? 'cost unknown' : `$${cost.toFixed(4)}`}`);
    } catch (err) {
      setTestError(err instanceof AiError ? err.message : err instanceof Error ? err.message : 'The test failed.');
    } finally {
      setTesting(false);
    }
  }

  const autoLabel = settings.autoApply ? 'ON' : 'OFF';

  return (
    <Card title="AI">
      <div className="st-stack">
        <SecretField
          name="ai"
          label="AI KEY"
          hint="DeepSeek key from platform.deepseek.com (or an OpenRouter key with the address https://openrouter.ai/api/v1). Stored on this device only, sealed with your passcode."
        />
        <TextInput
          label="ADDRESS"
          value={settings.baseUrl}
          autoComplete="off"
          spellCheck={false}
          inputMode="url"
          onChange={(event) => change('baseUrl', event.currentTarget.value)}
          onBlur={(event) => saveField('baseUrl', event.currentTarget.value.trim())}
        />
        <TextInput
          label="FAST MODEL"
          value={settings.fastModel}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change('fastModel', event.currentTarget.value)}
          onBlur={(event) => saveField('fastModel', event.currentTarget.value.trim())}
        />
        <TextInput
          label="STRONG MODEL"
          value={settings.strongModel}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change('strongModel', event.currentTarget.value)}
          onBlur={(event) => saveField('strongModel', event.currentTarget.value.trim())}
        />
        <div className="st-row">
          <span className="st-label">AUTO-APPLY ≥ 95%</span>
          <Toggle label={autoLabel} checked={settings.autoApply} onChange={setAutoApply} />
        </div>
        <div className="st-actions">
          <Button disabled={testing} onClick={() => void test()}>
            {testing ? 'TESTING…' : 'TEST'}
          </Button>
        </div>
        {testResult ? <p className="st-hint">{testResult}</p> : null}
        {testError ? (
          <p className="st-hint st-secret__error" role="alert">
            {testError}
          </p>
        ) : null}
      </div>
    </Card>
  );
}

export default AiSettings;
