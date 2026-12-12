import {
  Button,
  Card,
  Checkbox,
  DatePicker,
  Grain,
  GridCell,
  Icon,
  Modal,
  ScrollBar,
  Select,
  Sheet,
  SignalCard,
  StatusLine,
  TextArea,
  TextInput,
  Toast,
  Toggle,
  flashRegion,
  fullRefresh,
  loadAppearance,
  saveAppearance,
  setRefreshMode,
  sound,
  themeById,
} from '@slate/ui';
import type {
  Appearance,
  GridCellState,
  IconName,
  RefreshMode,
  SignalStreakState,
  SoundName,
  StatusState,
} from '@slate/ui';
import { useEffect, useRef, useState } from 'react';
import { navigate } from '../router';
import './kit.css';

interface SignalItem {
  id: string;
  text: string;
  done: boolean;
}

const INITIAL_SIGNAL: SignalItem[] = [
  { id: 'signal-1', text: 'MORNING REVIEW', done: false },
  { id: 'signal-2', text: 'DEEP WORK', done: false },
  { id: 'signal-3', text: 'EVENING WALK', done: false },
];

const SAMPLE_STREAK: SignalStreakState[] = [
  'done',
  'done',
  'missed',
  'done',
  'skipped',
  'done',
  'none',
  'done',
  'missed',
  'done',
  'skipped',
  'done',
  'done',
  'missed',
];

const ICON_NAMES: IconName[] = [
  'today',
  'business',
  'school',
  'tasks',
  'notes',
  'capture',
  'inbox',
  'search',
  'sync',
  'check',
  'close',
  'mic',
  'chevron',
  'plus',
];

const SOUND_NAMES: SoundName[] = ['key', 'button', 'check', 'signalDone', 'signalAll', 'refresh', 'nag'];

const STATUS_STATES: StatusState[] = ['synced', 'pending', 'offline', 'conflict', 'error'];

const GRID_STATES: GridCellState[] = ['idle', 'selected', 'editing', 'conflict'];

const BUTTON_VARIANTS = ['default', 'primary', 'ghost', 'signal'] as const;

const VOLUME_OPTIONS = ['0', '25', '50', '75', '100'];
const REFRESH_OPTIONS = ['full', 'partial', 'off'];
const SELECT_OPTIONS = ['ONE', 'TWO', 'THREE'];

const FIXED_REFRESHED_AT = new Date(2026, 0, 1, 9, 41, 0);

export default function Kit() {
  const [appearance, setAppearance] = useState<Appearance>(() => loadAppearance());
  const [volume, setVolumeState] = useState(() => String(Math.round(sound.getVolume() * 100)));
  const [muted, setMuted] = useState(() => sound.isMuted());
  const [refreshMode, setRefreshModeState] = useState<RefreshMode>('full');
  const [text, setText] = useState('PAPER NOTES');
  const [area, setArea] = useState('A PAGE OF QUIET TEXT.\nNO SHADOWS, NO GRADIENTS.');
  const [selectValue, setSelectValue] = useState('ONE');
  const [checkbox, setCheckbox] = useState(true);
  const [toggleOn, setToggleOn] = useState(false);
  const [date, setDate] = useState<string | null>('2026-01-15');
  const [items, setItems] = useState<SignalItem[]>(() => INITIAL_SIGNAL.map((item) => ({ ...item })));
  const [toastOpen, setToastOpen] = useState(false);
  const [sheetRight, setSheetRight] = useState(false);
  const [sheetBottom, setSheetBottom] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [status, setStatus] = useState<StatusState>('synced');
  const headerRef = useRef<HTMLDivElement>(null);
  const scrollDemoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sound.unlockOnFirstGesture();
  }, []);

  useEffect(() => {
    if (!toastOpen) return;
    const timer = window.setTimeout(() => setToastOpen(false), 5000);
    return () => window.clearTimeout(timer);
  }, [toastOpen]);

  function updateAppearance(next: Appearance): void {
    setAppearance(next);
    saveAppearance(next);
  }

  function handleNight(next: boolean): void {
    sound.play('button');
    updateAppearance({ ...appearance, theme: next ? 'paper-night' : 'paper' });
  }

  function handleMono(next: boolean): void {
    sound.play('button');
    updateAppearance({ ...appearance, mono: next });
  }

  function handleVolume(next: string): void {
    setVolumeState(next);
    sound.setVolume(Number(next) / 100);
  }

  function handleMute(next: boolean): void {
    setMuted(next);
    sound.setMuted(next);
    if (!next) sound.play('button');
  }

  function handleRefreshMode(next: string): void {
    const mode = next as RefreshMode;
    setRefreshMode(mode);
    setRefreshModeState(mode);
  }

  function handleCardRefresh(): void {
    sound.play('refresh');
    if (headerRef.current) flashRegion(headerRef.current);
  }

  async function handleFullRefresh(): Promise<void> {
    sound.play('refresh');
    await fullRefresh();
  }

  function handleToggleSignal(id: string): void {
    const next = items.map((item) => (item.id === id ? { ...item, done: !item.done } : item));
    const toggled = next.find((item) => item.id === id);
    if (toggled?.done) {
      sound.play(next.every((item) => item.done) ? 'signalAll' : 'signalDone');
    }
    setItems(next);
  }

  function handleHome(): void {
    sound.play('button');
    navigate('/');
  }

  return (
    <>
      <Grain />
      <main className="kit">
        <div className="kit__panel kit__wide" data-testid="kit-header" ref={headerRef}>
          <Card title="PAPER KIT" kicker="COMPONENTS · STATES">
            <div className="kit__stack">
              <div className="kit__row">
                <Toggle label="Night" checked={themeById(appearance.theme).dark} onChange={handleNight} />
                <Toggle label="Pure mono" checked={appearance.mono} onChange={handleMono} />
                <Select label="VOLUME" value={volume} options={VOLUME_OPTIONS} onChange={handleVolume} />
                <Select label="REFRESH" value={refreshMode} options={REFRESH_OPTIONS} onChange={handleRefreshMode} />
              </div>
              <div className="kit__row">
                <Toggle label="Mute" checked={muted} onChange={handleMute} />
                <Button variant="primary" onClick={handleFullRefresh}>
                  FULL REFRESH
                </Button>
                <Button onClick={handleCardRefresh}>REFRESH CARD</Button>
                <Button variant="ghost" onClick={handleHome}>
                  ← HOME
                </Button>
              </div>
            </div>
          </Card>
        </div>

        <div className="kit__panel kit__wide" data-testid="kit-buttons">
          <Card title="BUTTONS" kicker="VARIANTS · STATES">
            <div className="kit__buttons">
              {BUTTON_VARIANTS.map((variant) => (
                <div className="kit__stack" key={variant}>
                  <Button variant={variant} onClick={() => sound.play('button')}>
                    {variant.toUpperCase()} · NORMAL
                  </Button>
                  <Button variant={variant} pressed onClick={() => sound.play('button')}>
                    {variant.toUpperCase()} · PRESSED
                  </Button>
                  <Button variant={variant} disabled>
                    {variant.toUpperCase()} · DISABLED
                  </Button>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="kit__panel" data-testid="kit-inputs">
          <Card title="INPUTS" kicker="TEXT · CHOICE · DATE">
            <div className="kit__stack">
              <TextInput
                label="TEXT INPUT"
                value={text}
                onChange={(event) => setText(event.currentTarget.value)}
                onKeyDown={() => sound.play('key')}
              />
              <TextArea
                label="TEXT AREA"
                value={area}
                onChange={(event) => setArea(event.currentTarget.value)}
                onKeyDown={() => sound.play('key')}
              />
              <div className="kit__row">
                <Select
                  label="SELECT"
                  value={selectValue}
                  options={SELECT_OPTIONS}
                  onChange={(next) => {
                    setSelectValue(next);
                    sound.play('button');
                  }}
                />
                <DatePicker label="DATE" value={date} onChange={setDate} />
              </div>
              <div className="kit__row">
                <Checkbox
                  label="Checkbox"
                  checked={checkbox}
                  onChange={(next) => {
                    setCheckbox(next);
                    sound.play('check');
                  }}
                />
                <Toggle
                  label="Toggle"
                  checked={toggleOn}
                  onChange={(next) => {
                    setToggleOn(next);
                    sound.play('button');
                  }}
                />
              </div>
            </div>
          </Card>
        </div>

        <div className="kit__panel" data-testid="kit-signal">
          <SignalCard items={items} streak={SAMPLE_STREAK} onToggle={handleToggleSignal} />
        </div>

        <div className="kit__panel" data-testid="kit-grid">
          <Card title="GRID" kicker="CELL STATES">
            <div className="kit__grid">
              {GRID_STATES.map((state) => (
                <div className="kit__grid-row" key={state}>
                  <GridCell state={state} align="left" value={`${state.toUpperCase()} · LEFT`} />
                  <GridCell state={state} align="right" value={`${state.toUpperCase()} · RIGHT`} />
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="kit__panel kit__wide" data-testid="kit-scrollbar">
          <Card title="SCROLLBAR" kicker="HORIZONTAL · VERTICAL">
            <div style={{ position: 'relative', paddingRight: 12, paddingBottom: 12 }}>
              <div
                ref={scrollDemoRef}
                style={{
                  height: 160,
                  overflow: 'hidden',
                  border: 'var(--border) solid var(--rule)',
                  borderRadius: 'var(--radius-ctl)',
                }}
              >
                <div
                  style={{
                    width: 1200,
                    height: 600,
                    padding: 'var(--space-3)',
                    fontFamily: 'var(--font-display)',
                    color: 'var(--ink-2)',
                  }}
                >
                  DRAG THE THUMBS · CLICK THE TRACK TO PAGE
                </div>
              </div>
              <ScrollBar target={scrollDemoRef} orientation="horizontal" />
              <ScrollBar target={scrollDemoRef} orientation="vertical" />
            </div>
          </Card>
        </div>

        <div className="kit__panel" data-testid="kit-feedback">
          <Card title="FEEDBACK" kicker="TOAST · SHEET · MODAL">
            <div className="kit__buttons">
              <Button
                onClick={() => {
                  sound.play('button');
                  setToastOpen(true);
                }}
              >
                TOAST · UNDO
              </Button>
              <Button
                onClick={() => {
                  sound.play('button');
                  setSheetRight(true);
                }}
              >
                SHEET · RIGHT
              </Button>
              <Button
                onClick={() => {
                  sound.play('button');
                  setSheetBottom(true);
                }}
              >
                SHEET · BOTTOM
              </Button>
              <Button
                onClick={() => {
                  sound.play('button');
                  setModalOpen(true);
                }}
              >
                MODAL
              </Button>
            </div>
          </Card>
        </div>

        <div className="kit__panel kit__wide" data-testid="kit-icons">
          <Card title="ICONS" kicker="16 · 24">
            <div className="kit__icons">
              {ICON_NAMES.map((name) => (
                <div className="kit__icon" key={name}>
                  <div className="kit__icon-sizes">
                    <Icon name={name} size={16} />
                    <Icon name={name} size={24} />
                  </div>
                  <span className="kit__icon-name">{name}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="kit__panel" data-testid="kit-status">
          <Card title="STATUS" kicker="FIVE STATES">
            <div className="kit__stack">
              <p className="kit__note">The status line is pinned to the bottom of the viewport.</p>
              <div className="kit__status-buttons">
                {STATUS_STATES.map((state) => (
                  <Button
                    key={state}
                    pressed={status === state}
                    onClick={() => {
                      setStatus(state);
                      sound.play('button');
                    }}
                  >
                    {state.toUpperCase()}
                  </Button>
                ))}
              </div>
            </div>
          </Card>
        </div>

        <div className="kit__panel" data-testid="kit-sound">
          <Card title="SOUND" kicker="SYNTH · NO SAMPLES">
            <div className="kit__buttons">
              {SOUND_NAMES.map((name) => (
                <Button key={name} onClick={() => sound.play(name)}>
                  {name.toUpperCase()}
                </Button>
              ))}
            </div>
          </Card>
        </div>
      </main>

      <StatusLine state={status} refreshedAt={FIXED_REFRESHED_AT} pending={2} conflicts={1} />

      {toastOpen ? (
        <Toast
          message="NOTE SAVED"
          actionLabel="UNDO"
          onAction={() => {
            sound.play('button');
            setToastOpen(false);
          }}
          onClose={() => setToastOpen(false)}
        />
      ) : null}

      <Sheet open={sheetRight} side="right" title="SHEET RIGHT" onClose={() => setSheetRight(false)}>
        <p className="kit__note">A right-hand sheet for quick edits.</p>
        <Button onClick={() => setSheetRight(false)}>CLOSE</Button>
      </Sheet>

      <Sheet open={sheetBottom} side="bottom" title="SHEET BOTTOM" onClose={() => setSheetBottom(false)}>
        <p className="kit__note">A bottom sheet for heavier actions.</p>
        <Button onClick={() => setSheetBottom(false)}>CLOSE</Button>
      </Sheet>

      <Modal open={modalOpen} title="MODAL" onClose={() => setModalOpen(false)}>
        <p className="kit__note">A centred modal for confirmations.</p>
        <Button onClick={() => setModalOpen(false)}>CLOSE</Button>
      </Modal>
    </>
  );
}
