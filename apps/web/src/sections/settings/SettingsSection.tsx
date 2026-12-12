import { DEFAULT_CONFIG } from '@slate/core';
import {
  Button,
  Card,
  loadAppearance,
  loadOmarchyPalette,
  Modal,
  saveAppearance,
  Select,
  sound,
  THEMES,
  themeById,
  Toggle,
  type Appearance,
  type FontPair,
  type RefreshMode,
} from '@slate/ui';
import { useState } from 'react';
import { useSession } from '../../data/session';
import { usePrefs } from '../../shell/prefs';
import { AiSettings } from '../../ai/AiSettings';
import { VoiceSettings } from '../../voice/VoiceSettings';
import './settings.css';

const TZ = DEFAULT_CONFIG.time_zone;
const AUTO_LOCK = ['5', '15', '30', '60', 'Never'];
const VOLUME = ['0', '25', '50', '75', '100'];
const REFRESH = ['full', 'partial', 'off'];
const FONTS: { id: FontPair; label: string; stack: string }[] = [
  { id: 'grotesk', label: 'Space Grotesk + Inter', stack: "'Space Grotesk', 'Inter', system-ui, sans-serif" },
  { id: 'manrope', label: 'Manrope', stack: "'Manrope', system-ui, sans-serif" },
  { id: 'plex', label: 'IBM Plex Sans', stack: "'IBM Plex Sans', system-ui, sans-serif" },
];

function stamp(ms: number | null): string {
  if (!ms) return '—';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(ms));
}

/** Per-device settings (SPEC §6 and §11): appearance, sound, refresh, security, sync, device. */
export default function SettingsSection() {
  const conn = useSession((s) => s.conn);
  const engine = useSession((s) => s.engine);
  const status = useSession((s) => s.status);
  const setAutoLock = useSession((s) => s.setAutoLock);
  const lock = useSession((s) => s.lock);
  const disconnect = useSession((s) => s.disconnect);

  const volume = usePrefs((s) => s.volume);
  const muted = usePrefs((s) => s.muted);
  const refresh = usePrefs((s) => s.refresh);
  const setVolume = usePrefs((s) => s.setVolume);
  const setMuted = usePrefs((s) => s.setMuted);
  const setRefresh = usePrefs((s) => s.setRefresh);

  const [appearance, setAppearance] = useState<Appearance>(() => loadAppearance());
  const [confirm, setConfirm] = useState(false);

  function changeTheme(theme: string): void {
    const next: Appearance = { ...appearance, theme };
    setAppearance(next);
    saveAppearance(next);
    sound.play('button');
  }

  function changeFont(font: FontPair): void {
    const next: Appearance = { ...appearance, font };
    setAppearance(next);
    saveAppearance(next);
    sound.play('button');
  }

  function changeMono(mono: boolean): void {
    const next: Appearance = { ...appearance, mono };
    setAppearance(next);
    saveAppearance(next);
    sound.play('button');
  }

  const autoLockMin = conn?.autoLockMin ?? 15;
  const syncing = status?.state === 'syncing';
  const conflicts = status?.conflicts ?? [];
  const rate = engine?.rateLimit ?? null;

  const omarchyPalette = loadOmarchyPalette();
  const omarchyColors = omarchyPalette ?? themeById('paper');
  const omarchySelected = appearance.theme === 'omarchy';

  return (
    <div className="st-section">
      <h1 className="st-title">SETTINGS</h1>

      <Card title="APPEARANCE">
        <div className="st-stack">
          <div className="st-row st-row--start">
            <span className="st-label">THEME</span>
            <div className="st-themes" role="group" aria-label="THEME">
              <button
                type="button"
                className="st-theme"
                aria-pressed={omarchySelected}
                style={{
                  background: omarchyColors.paper,
                  color: omarchyColors.ink,
                  borderColor: omarchyColors.ink,
                  borderWidth: omarchySelected ? 'calc(var(--border) * 2)' : 'var(--border)',
                }}
                onClick={() => changeTheme('omarchy')}
              >
                <span className="st-theme__name">Omarchy</span>
                {omarchyPalette?.name ? (
                  <span className="st-theme__omarchy-name">{omarchyPalette.name}</span>
                ) : null}
                <span className="st-theme__sample" style={{ color: omarchyColors.ink2 }}>
                  Aa 123
                </span>
                <span className="st-theme__bar" aria-hidden="true">
                  <span style={{ background: omarchyColors.ink }} />
                  <span style={{ background: omarchyColors.ink2 }} />
                  <span style={{ background: omarchyColors.ink3 }} />
                </span>
                <span
                  className="st-theme__signal"
                  style={{ background: omarchyColors.signal }}
                  aria-hidden="true"
                />
                {omarchyPalette ? null : (
                  <span className="st-theme__wait">Waiting for the Omarchy plugin</span>
                )}
              </button>
              {THEMES.map((theme) => {
                const selected = appearance.theme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    className="st-theme"
                    aria-pressed={selected}
                    style={{
                      background: theme.paper,
                      color: theme.ink,
                      borderColor: theme.ink,
                      borderWidth: selected ? 'calc(var(--border) * 2)' : 'var(--border)',
                    }}
                    onClick={() => changeTheme(theme.id)}
                  >
                    <span className="st-theme__name">{theme.name}</span>
                    <span className="st-theme__sample" style={{ color: theme.ink2 }}>
                      Aa 123
                    </span>
                    <span className="st-theme__bar" aria-hidden="true">
                      <span style={{ background: theme.ink }} />
                      <span style={{ background: theme.ink2 }} />
                      <span style={{ background: theme.ink3 }} />
                    </span>
                    <span className="st-theme__signal" style={{ background: theme.signal }} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
          <div className="st-row st-row--start">
            <span className="st-label">FONT</span>
            <div className="st-fonts" role="group" aria-label="FONT">
              {FONTS.map((font) => {
                const selected = appearance.font === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    className="st-font"
                    aria-pressed={selected}
                    style={{ fontFamily: font.stack }}
                    onClick={() => changeFont(font.id)}
                  >
                    {font.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="st-row">
            <span className="st-label">PURE MONO</span>
            <Toggle label={appearance.mono ? 'ON' : 'OFF'} checked={appearance.mono} onChange={changeMono} />
          </div>
        </div>
      </Card>

      <Card title="SOUND">
        <div className="st-stack">
          <Select
            label="VOLUME"
            value={String(Math.round(volume * 100))}
            options={VOLUME}
            onChange={(value) => setVolume(Number(value) / 100)}
          />
          <div className="st-row">
            <span className="st-label">MUTE</span>
            <Toggle label={muted ? 'ON' : 'OFF'} checked={muted} onChange={setMuted} />
          </div>
          <div className="st-actions">
            <Button onClick={() => sound.play('button')}>TEST SOUND</Button>
          </div>
        </div>
      </Card>

      <Card title="REFRESH FLASH">
        <div className="st-stack">
          <Select
            label="MODE"
            value={refresh}
            options={REFRESH}
            onChange={(value) => setRefresh(value as RefreshMode)}
          />
          <p className="st-hint">
            Full flashes the whole screen, partial inverts only the changed region, off keeps the screen still.
          </p>
        </div>
      </Card>

      <AiSettings />

      <VoiceSettings />

      <Card title="SECURITY">
        <div className="st-stack">
          <Select
            label="AUTO-LOCK"
            value={autoLockMin === 0 ? 'Never' : String(autoLockMin)}
            options={AUTO_LOCK}
            onChange={(value) => {
              void setAutoLock(value === 'Never' ? 0 : Number(value));
              sound.play('button');
            }}
          />
          <div className="st-actions">
            <Button
              onClick={() => {
                sound.play('button');
                lock();
              }}
            >
              LOCK NOW
            </Button>
          </div>
        </div>
      </Card>

      <Card
        title="SYNC"
        actions={
          <Button
            disabled={syncing}
            onClick={() => {
              void engine?.sync().catch(() => undefined);
            }}
          >
            {syncing ? 'SYNCING…' : 'SYNC NOW'}
          </Button>
        }
      >
        <dl className="st-debug">
          <div className="st-debug__row">
            <dt>PENDING</dt>
            <dd>{status?.pending ?? 0}</dd>
          </div>
          <div className="st-debug__row">
            <dt>LAST PULL</dt>
            <dd>{stamp(status?.lastPullAt ?? null)}</dd>
          </div>
          <div className="st-debug__row">
            <dt>LAST PUSH</dt>
            <dd>{stamp(status?.lastPushAt ?? null)}</dd>
          </div>
          <div className="st-debug__row">
            <dt>CONFLICTS</dt>
            <dd>{conflicts.length}</dd>
          </div>
          <div className="st-debug__row">
            <dt>RATE LIMIT</dt>
            <dd>{rate ? `${rate.remaining} / ${rate.limit}` : '—'}</dd>
          </div>
          <div className="st-debug__row">
            <dt>REQUESTS</dt>
            <dd>{engine?.requestCount ?? 0}</dd>
          </div>
        </dl>
        {conflicts.length > 0 ? (
          <ul className="st-conflicts">
            {conflicts.map((path) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
        ) : null}
      </Card>

      <Card title="DEVICE">
        <div className="st-stack">
          <dl className="st-debug">
            <div className="st-debug__row">
              <dt>REPOSITORY</dt>
              <dd>{conn ? `${conn.owner}/${conn.repo}` : '—'}</dd>
            </div>
            <div className="st-debug__row">
              <dt>DEVICE</dt>
              <dd>{conn?.device ?? '—'}</dd>
            </div>
          </dl>
          <div className="st-actions">
            <Button onClick={() => setConfirm(true)}>DISCONNECT THIS DEVICE</Button>
          </div>
        </div>
      </Card>

      <Modal open={confirm} title="DISCONNECT THIS DEVICE?" onClose={() => setConfirm(false)}>
        <p className="st-hint">
          This clears the local cache and passcode on this device. Your notes and data stay on GitHub. You can
          reconnect with a token.
        </p>
        <div className="st-actions st-actions--end">
          <Button onClick={() => setConfirm(false)}>CANCEL</Button>
          <Button variant="primary" onClick={() => void disconnect()}>
            DISCONNECT
          </Button>
        </div>
      </Modal>
    </div>
  );
}
