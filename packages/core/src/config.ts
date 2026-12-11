/** Defaults for `.slate/config.yml`. Owner answers from kickoff (2026-12-11). */
export interface LadderStep {
  until: string; // "HH:MM" local
  every_min: number;
  level: 1 | 2 | 3;
}

export interface SignalConfig {
  day_start: string;
  day_end: string;
  quiet_hours: [string, string];
  gate_unset_nag_every_min: number;
  ladder: LadderStep[];
}

export interface SlateConfig {
  schema: 1;
  time_zone: string;
  voice_language: 'en' | 'en-ur';
  signal: SignalConfig;
}

export const DEFAULT_CONFIG: SlateConfig = {
  schema: 1,
  time_zone: 'Asia/Karachi',
  voice_language: 'en-ur',
  signal: {
    day_start: '05:00',
    day_end: '23:30',
    quiet_hours: ['00:30', '05:00'],
    gate_unset_nag_every_min: 10,
    ladder: [
      { until: '13:00', every_min: 90, level: 1 },
      { until: '18:00', every_min: 45, level: 2 },
      { until: '23:30', every_min: 20, level: 3 },
    ],
  },
};
