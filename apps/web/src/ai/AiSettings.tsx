import {
  AI_PROVIDERS,
  AiError,
  chatValidated,
  estimateCost,
  providerFor,
  z,
  type AiSettings as AiSettingsValues,
} from '@slate/core/ai';
import { Button, Card, Select, TextInput, Toggle } from '@slate/ui';
import { useRef, useState } from 'react';
import { SecretField } from '../sections/settings/SecretField';
import { loadAiSettings, requireAiKey, saveAiSettings } from './engine';

const OK_PROMPT = 'Reply with JSON only: {"ok":true}';

const OK_SCHEMA = z.object({ ok: z.literal(true) });

const CUSTOM = 'Custom address (relay)';
const PROVIDER_LABELS = [...AI_PROVIDERS.map((p) => p.label), CUSTOM];

const KEY_HINTS: Record<string, string> = {
  deepseek: 'DeepSeek key from platform.deepseek.com.',
  'opencode-go':
    'Your OpenCode Go key (opencode.ai → Console → API keys). OpenCode blocks calls from web pages, so it starts working once the Slate relay is set up: then put the relay address below.',
  openrouter: 'OpenRouter key from openrouter.ai/keys.',
  custom: 'The key your relay or provider expects.',
};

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

  function setProvider(label: string): void {
    const preset = AI_PROVIDERS.find((p) => p.label === label);
    if (!preset) return; // Custom: keep the current address and models for the owner to edit.
    const next = { ...latest.current, baseUrl: preset.baseUrl, fastModel: preset.fastModel, strongModel: preset.strongModel };
    latest.current = next;
    setSettings(next);
    saveAiSettings(next);
    setTestResult(null);
    setTestError(null);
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
  const providerId = providerFor(settings.baseUrl);
  const providerLabel = AI_PROVIDERS.find((p) => p.id === providerId)?.label ?? CUSTOM;

  return (
    <Card title="AI">
      <div className="st-stack">
        <Select label="PROVIDER" value={providerLabel} options={PROVIDER_LABELS} onChange={setProvider} />
        <SecretField
          name="ai"
          label="AI KEY"
          hint={`${KEY_HINTS[providerId ?? 'custom']} Stored on this device only, sealed with your passcode.`}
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
