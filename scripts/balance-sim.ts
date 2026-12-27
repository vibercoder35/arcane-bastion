/**
 * Headless balance simulator for Arcane Bastion (npm run sim).
 *
 * It plays full runs with the real engine: Oath at run start, second-spell
 * choice (when Focused Attunement is owned), Threat scaling and Threat rules,
 * stage rules, automatic draft picks, and every spell with its evolution.
 * Each configuration uses a seeded RNG so numbers repeat between runs. The
 * output is a table of win rates, average wave reached, and average run time.
 */
import { STAGES } from '../src/game/data/stages';
import { envValue, PRESETS, pad, padLeft, simulatePresetRun } from './sim-lib';

interface Config {
  stage: number;
  preset: keyof typeof PRESETS;
  threat: number;
  runs?: number;
}

export const CONFIGS: Config[] = [
  { stage: 0, preset: 'fresh', threat: 0, runs: 80 },
  { stage: 0, preset: 'starter', threat: 0, runs: 50 },
  { stage: 1, preset: 's2early', threat: 0, runs: 60 },
  { stage: 1, preset: 's2mid', threat: 0, runs: 60 },
  { stage: 2, preset: 's3mid', threat: 0, runs: 50 },
  { stage: 3, preset: 's4late', threat: 0, runs: 50 },
  { stage: 4, preset: 's5end', threat: 0, runs: 50 },
  { stage: 0, preset: 's2mid', threat: 1, runs: 50 },
  { stage: 0, preset: 's2mid', threat: 3, runs: 50 },
  { stage: 0, preset: 's2mid', threat: 5, runs: 50 },
  { stage: 0, preset: 's5end', threat: 5, runs: 40 },
  { stage: 1, preset: 's2mid', threat: 1, runs: 50 },
  { stage: 2, preset: 's4late', threat: 3, runs: 50 },
  { stage: 4, preset: 's10', threat: 3, runs: 50 },
  { stage: 4, preset: 's15', threat: 5, runs: 50 },
  { stage: 5, preset: 's6', threat: 0, runs: 50 },
  { stage: 9, preset: 's10', threat: 0, runs: 50 },
  { stage: 14, preset: 's15', threat: 0, runs: 50 },
  { stage: 19, preset: 's20', threat: 0, runs: 50 },
  { stage: 24, preset: 's25', threat: 0, runs: 50 },
  { stage: 29, preset: 's30', threat: 0, runs: 50 },
  // Threat V on later stages (stages 6–30), using stage-appropriate presets.
  { stage: 5, preset: 's10', threat: 5, runs: 50 },
  { stage: 7, preset: 's10', threat: 5, runs: 50 },
  { stage: 9, preset: 's15', threat: 5, runs: 50 },
  { stage: 11, preset: 's15', threat: 5, runs: 50 },
  { stage: 14, preset: 's20', threat: 5, runs: 50 },
  { stage: 17, preset: 's20', threat: 5, runs: 50 },
  { stage: 19, preset: 's25', threat: 5, runs: 50 },
  { stage: 21, preset: 's25', threat: 5, runs: 50 },
  { stage: 24, preset: 's30', threat: 5, runs: 50 },
  { stage: 27, preset: 's30', threat: 5, runs: 50 },
  { stage: 29, preset: 's30', threat: 5, runs: 50 },
  { stage: 29, preset: 's30a10', threat: 5, runs: 50 },
];

// Optional filters for quick tuning: SIM_STAGES=6,10,30 and/or SIM_THREAT=5 npm run sim
const ONLY_STAGES = envValue('SIM_STAGES')
  .split(',')
  .filter((x) => x.length > 0)
  .map(Number);
const ONLY_THREATS = envValue('SIM_THREAT')
  .split(',')
  .filter((x) => x.length > 0)
  .map(Number);
const ACTIVE_CONFIGS = CONFIGS.filter(
  (c) =>
    (ONLY_STAGES.length === 0 || ONLY_STAGES.includes(c.stage)) &&
    (ONLY_THREATS.length === 0 || ONLY_THREATS.includes(c.threat)),
);

/** Stable seed per configuration, so filtered runs match the full table. */
function baseSeedFor(config: Config): number {
  const key = `${config.stage}:${config.threat}:${config.preset}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 100000;
}

function main(): void {
  const header = `${pad('Stage', 26)} ${pad('Preset', 10)} ${padLeft('Asc', 4)} ${padLeft('Threat', 6)} ${padLeft('Runs', 5)} ${padLeft('Win%', 6)} ${padLeft('AvgWave', 8)} ${padLeft('AvgTime', 8)} ${padLeft('AvgLv', 6)}`;
  console.log('Arcane Bastion balance sim (seeded, real engine)');
  console.log(header);
  console.log('-'.repeat(header.length));
  const overallStart = Date.now();
  for (let c = 0; c < ACTIVE_CONFIGS.length; c++) {
    const config = ACTIVE_CONFIGS[c];
    const preset = PRESETS[config.preset];
    const runs = config.runs ?? 40;
    let wins = 0;
    let waveSum = 0;
    let timeSum = 0;
    let levelSum = 0;
    let killsSum = 0;
    let timeouts = 0;
    const baseSeed = baseSeedFor(config);
    for (let i = 0; i < runs; i++) {
      const outcome = simulatePresetRun(preset, config.stage, config.threat, i, baseSeed + i * 7919);
      if (outcome.win) wins += 1;
      if (outcome.timedOut) timeouts += 1;
      waveSum += outcome.wave;
      timeSum += outcome.time;
      levelSum += outcome.level;
      killsSum += outcome.kills;
    }
    const stage = STAGES[config.stage];
    const label = `S${config.stage + 1} ${stage.name}`;
    const line = `${pad(label, 26)} ${pad(preset.name, 10)} ${padLeft(String(preset.ascension ?? 0), 4)} ${padLeft(String(config.threat), 6)} ${padLeft(String(runs), 5)} ${padLeft(((wins / runs) * 100).toFixed(0), 6)} ${padLeft((waveSum / runs).toFixed(1), 8)} ${padLeft((timeSum / runs).toFixed(0) + 's', 8)} ${padLeft((levelSum / runs).toFixed(1), 6)}${timeouts > 0 ? `  timeouts: ${timeouts}` : ''}`;
    console.log(line);
  }
  console.log('-'.repeat(header.length));
  console.log(`Done in ${((Date.now() - overallStart) / 1000).toFixed(1)}s. Win% = full 20-wave clears.`);
}

main();
