'use client';

import { CSSProperties, useEffect, useMemo, useState } from 'react';

type StoredStreakState = {
  habitName: string;
  completedDates: string[];
  currentStreak: number;
  bestStreak: number;
};

type HeatmapDay = {
  key: string;
  isToday: boolean;
  isCompleted: boolean;
};

const STORAGE_KEY = 'glow-streak-state-v1';
const DEFAULT_HABIT_NAME = 'Deep Work Session';
const MILESTONES = [7, 30, 90] as const;
const HEATMAP_DAYS = 90;

function pad(value: number) {
  return value.toString().padStart(2, '0');
}

function toDayKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function fromDayKey(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function addDays(base: Date, amount: number) {
  const next = new Date(base);
  next.setDate(next.getDate() + amount);
  return next;
}

function dayNumber(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

function computeCurrentStreak(completed: Set<string>, todayKey: string) {
  if (completed.size === 0) return 0;

  const todayDone = completed.has(todayKey);
  let cursor = todayDone ? fromDayKey(todayKey) : addDays(fromDayKey(todayKey), -1);
  let streak = 0;

  while (completed.has(toDayKey(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }

  return streak;
}

function computeBestStreak(completed: Set<string>) {
  if (completed.size === 0) return 0;

  const sorted = Array.from(completed).sort();
  let best = 1;
  let running = 1;

  for (let index = 1; index < sorted.length; index += 1) {
    const previous = dayNumber(sorted[index - 1]);
    const current = dayNumber(sorted[index]);
    if (current - previous === 1) {
      running += 1;
      if (running > best) best = running;
    } else {
      running = 1;
    }
  }

  return best;
}

function createHeatmap(todayKey: string, completed: Set<string>) {
  const days: HeatmapDay[] = [];
  const today = fromDayKey(todayKey);
  const start = addDays(today, -(HEATMAP_DAYS - 1));

  for (let index = 0; index < HEATMAP_DAYS; index += 1) {
    const date = addDays(start, index);
    const key = toDayKey(date);
    days.push({
      key,
      isToday: key === todayKey,
      isCompleted: completed.has(key),
    });
  }

  return days;
}

function getCooldownLabel(now: Date) {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const diffMs = Math.max(0, tomorrow.getTime() - now.getTime());
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}h ${pad(minutes)}m`;
}

function seededValue(seed: number, index: number, offset = 0) {
  const raw = Math.sin(seed * 131 + index * 53 + offset * 17) * 10_000;
  return raw - Math.floor(raw);
}

export default function GlowStreakPage() {
  const [habitName, setHabitName] = useState(DEFAULT_HABIT_NAME);
  const [completedDates, setCompletedDates] = useState<string[]>([]);
  const [currentStreak, setCurrentStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [todayKey, setTodayKey] = useState(toDayKey(new Date()));
  const [cooldownLabel, setCooldownLabel] = useState(getCooldownLabel(new Date()));
  const [hydrated, setHydrated] = useState(false);
  const [milestone, setMilestone] = useState<number | null>(null);
  const [confettiSeed, setConfettiSeed] = useState(0);

  useEffect(() => {
    const now = new Date();
    const nextTodayKey = toDayKey(now);
    setTodayKey(nextTodayKey);
    setCooldownLabel(getCooldownLabel(now));

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        setHydrated(true);
        return;
      }

      const parsed = JSON.parse(raw) as Partial<StoredStreakState>;
      const safeHabit = typeof parsed.habitName === 'string' && parsed.habitName.trim() ? parsed.habitName : DEFAULT_HABIT_NAME;
      const safeDates = Array.isArray(parsed.completedDates)
        ? Array.from(
            new Set(
              parsed.completedDates.filter((item): item is string => typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item)),
            ),
          ).sort()
        : [];
      const safeSet = new Set(safeDates);
      const recomputedCurrent = computeCurrentStreak(safeSet, nextTodayKey);
      const recomputedBest = computeBestStreak(safeSet);

      setHabitName(safeHabit);
      setCompletedDates(safeDates);
      setCurrentStreak(typeof parsed.currentStreak === 'number' ? Math.max(recomputedCurrent, parsed.currentStreak) : recomputedCurrent);
      setBestStreak(typeof parsed.bestStreak === 'number' ? Math.max(recomputedBest, parsed.bestStreak) : recomputedBest);
    } catch {
      setHabitName(DEFAULT_HABIT_NAME);
      setCompletedDates([]);
      setCurrentStreak(0);
      setBestStreak(0);
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setTodayKey(toDayKey(now));
      setCooldownLabel(getCooldownLabel(now));
    }, 60_000);

    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const payload: StoredStreakState = {
      habitName: habitName.trim() || DEFAULT_HABIT_NAME,
      completedDates,
      currentStreak,
      bestStreak,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }, [habitName, completedDates, currentStreak, bestStreak, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const set = new Set(completedDates);
    const recomputedCurrent = computeCurrentStreak(set, todayKey);
    const recomputedBest = computeBestStreak(set);

    if (recomputedCurrent !== currentStreak) setCurrentStreak(recomputedCurrent);
    if (recomputedBest !== bestStreak) setBestStreak(recomputedBest);
  }, [bestStreak, completedDates, currentStreak, hydrated, todayKey]);

  useEffect(() => {
    if (!milestone) return;
    const timer = window.setTimeout(() => setMilestone(null), 3200);
    return () => window.clearTimeout(timer);
  }, [milestone]);

  const completedSet = useMemo(() => new Set(completedDates), [completedDates]);
  const completedToday = completedSet.has(todayKey);
  const heatmap = useMemo(() => createHeatmap(todayKey, completedSet), [todayKey, completedSet]);

  const completionCount = completedDates.length;
  const todayNumber = dayNumber(todayKey);
  const last30Completions = completedDates.filter((key) => dayNumber(key) >= todayNumber - 29).length;
  const completionRate30 = Math.round((last30Completions / 30) * 100);
  const nextMilestone = MILESTONES.find((item) => currentStreak < item) ?? null;
  const progressPercent = nextMilestone ? Math.min(100, Math.round((currentStreak / nextMilestone) * 100)) : 100;
  const displayHabitName = habitName.trim() || DEFAULT_HABIT_NAME;

  const confettiPieces = useMemo(
    () =>
      Array.from({ length: 54 }, (_, index) => {
        const x = Math.round((seededValue(confettiSeed + 1, index, 1) * 2 - 1) * 360);
        const drift = Math.round((seededValue(confettiSeed + 1, index, 2) * 2 - 1) * 170);
        const rotate = Math.round((seededValue(confettiSeed + 1, index, 3) * 1080 - 540));
        const delay = `${(seededValue(confettiSeed + 1, index, 4) * 0.18).toFixed(3)}s`;
        const duration = `${(1.4 + seededValue(confettiSeed + 1, index, 5) * 0.8).toFixed(2)}s`;
        const colorIndex = Math.floor(seededValue(confettiSeed + 1, index, 6) * 5);
        const colors = ['#7bf7d4', '#7f83ff', '#f7cc7b', '#ff8ad5', '#b4ff8a'];
        const style: CSSProperties & Record<string, string> = {
          '--x': `${x}px`,
          '--drift': `${drift}px`,
          '--spin': `${rotate}deg`,
          '--delay': delay,
          '--duration': duration,
          '--confetti': colors[colorIndex],
        };
        return { id: `${confettiSeed}-${index}`, style };
      }),
    [confettiSeed],
  );

  function completeTodayHabit() {
    if (completedToday) return;

    const updatedSet = new Set(completedDates);
    updatedSet.add(todayKey);

    const updatedDates = Array.from(updatedSet).sort();
    const updatedCurrent = computeCurrentStreak(updatedSet, todayKey);
    const updatedBest = Math.max(bestStreak, computeBestStreak(updatedSet));

    setCompletedDates(updatedDates);
    setCurrentStreak(updatedCurrent);
    setBestStreak(updatedBest);

    if (MILESTONES.includes(updatedCurrent as (typeof MILESTONES)[number])) {
      setMilestone(updatedCurrent);
      setConfettiSeed((seed) => seed + 1);
    }
  }

  return (
    <main className="glow-app">
      <div className="aurora-layer" aria-hidden="true" />
      {milestone && (
        <div className="confetti-stage" aria-hidden="true">
          {confettiPieces.map((piece) => (
            <span className="confetti-piece" style={piece.style} key={piece.id} />
          ))}
        </div>
      )}

      <section className="glow-shell">
        <header className="glow-header">
          <p className="kicker">Joffre AI OS</p>
          <h1>Glow Streak</h1>
          <p className="subtitle">One daily action. One visible streak. Pure momentum.</p>
        </header>

        <section className="habit-card" aria-label="Habit controls">
          <label htmlFor="habitName">Habit Name</label>
          <input
            id="habitName"
            type="text"
            maxLength={70}
            value={habitName}
            onChange={(event) => setHabitName(event.target.value)}
            onBlur={() => setHabitName((value) => value.trim() || DEFAULT_HABIT_NAME)}
            placeholder={DEFAULT_HABIT_NAME}
          />
          <p className="habit-summary">
            Tracking: <strong>{displayHabitName}</strong>
          </p>

          <button
            className="glow-cta"
            type="button"
            onClick={completeTodayHabit}
            disabled={completedToday || !hydrated}
            aria-live="polite"
          >
            {completedToday ? `Completed Today • resets in ${cooldownLabel}` : `Complete "${displayHabitName}"`}
          </button>

          {!completionCount ? (
            <p className="state empty">No streak yet. Complete today to start your chain.</p>
          ) : completedToday ? (
            <p className="state success">Today is locked in. Keep the chain alive tomorrow.</p>
          ) : (
            <p className="state pending">You are {currentStreak > 0 ? `${currentStreak} day${currentStreak === 1 ? '' : 's'}` : '0 days'} in. Do not break it.</p>
          )}
          {milestone && <p className="milestone">Milestone reached: {milestone} day streak.</p>}
        </section>

        <section className="stats-grid" aria-label="Streak statistics">
          <article>
            <h2>{currentStreak}</h2>
            <p>Current Streak</p>
          </article>
          <article>
            <h2>{bestStreak}</h2>
            <p>Best Streak</p>
          </article>
          <article>
            <h2>{completionCount}</h2>
            <p>Total Completions</p>
          </article>
          <article>
            <h2>{completionRate30}%</h2>
            <p>Last 30 Days</p>
          </article>
        </section>

        <section className="progress-card" aria-label="Milestone progress">
          <div className="progress-meta">
            <p>Milestone Progress</p>
            <strong>{nextMilestone ? `${currentStreak}/${nextMilestone} days` : `${currentStreak}/90+ days`}</strong>
          </div>
          <div className="progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent}>
            <span style={{ width: `${progressPercent}%` }} />
          </div>
          <p className="progress-note">
            {nextMilestone
              ? `${Math.max(nextMilestone - currentStreak, 0)} day${nextMilestone - currentStreak === 1 ? '' : 's'} to the next celebration.`
              : 'You cleared all milestone tiers.'}
          </p>
        </section>

        <section className="heatmap-card" aria-label="90 day completion heatmap">
          <div className="card-head">
            <h3>90-Day Heatmap</h3>
            <p>{heatmap[0]?.key} to {heatmap[heatmap.length - 1]?.key}</p>
          </div>
          <div className="heatmap-grid">
            {heatmap.map((day) => (
              <span
                key={day.key}
                title={`${day.key}${day.isToday ? ' (Today)' : ''}${day.isCompleted ? ' • Completed' : ''}`}
                className={`heatmap-day${day.isCompleted ? ' completed' : ''}${day.isToday ? ' today' : ''}`}
                aria-label={`${day.key}${day.isCompleted ? ' completed' : ' not completed'}${day.isToday ? ', today' : ''}`}
              />
            ))}
          </div>
          <div className="legend">
            <span><i className="dot pending" /> Not completed</span>
            <span><i className="dot done" /> Completed</span>
            <span><i className="dot now" /> Today</span>
          </div>
        </section>

        <aside className="workflow-card" aria-label="Codex workflow support">
          <h3>Codex Workflow Support</h3>
          <p>This app is fully local and works offline. Use this panel to keep your daily execution loop clear.</p>
          <ul>
            <li>Define one measurable daily habit name.</li>
            <li>Complete it once and lock the streak before midnight.</li>
            <li>Review the heatmap weekly and adjust the habit scope if consistency drops.</li>
          </ul>
        </aside>
      </section>
    </main>
  );
}
