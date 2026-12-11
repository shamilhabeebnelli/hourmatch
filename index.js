#!/usr/bin/env node
// hourmatch - find the hours when everyone can meet
// Copyright (C) 2026 Shamil Habeeb Nelli
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// This program is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
// GNU General Public License for more details.

'use strict';

const VERSION = '1.0.0';

// ---------------------------------------------------------------- time zones

// local(zone, instant) -> {year, month, day, hour, minute, weekday}
function localParts(zone, instant) {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, hour12: false, weekday: 'short',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
  const parts = {};
  for (const p of fmt.formatToParts(instant)) parts[p.type] = p.value;
  let hour = Number(parts.hour);
  if (hour === 24) hour = 0; // some engines print midnight as 24
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour,
    minute: Number(parts.minute),
    weekday: parts.weekday,
  };
}

function isValidZone(zone) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch (e) {
    return false;
  }
}

function label(zone) {
  const tail = zone.split('/').pop() || zone;
  return tail.replace(/_/g, ' ');
}

// ---------------------------------------------------------------- overlap

const WEEKEND = new Set(['Sat', 'Sun']);

// The local date of the first person on the given instant, as YYYY-MM-DD.
function localDate(zone, instant) {
  const p = localParts(zone, instant);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

// Scan the window in `slot` minutes and return the runs where every zone is
// inside its working hours on a working day.
function findWindows(opts) {
  const { zones, from, days, start, end, slot, weekend } = opts;
  const slotMs = slot * 60 * 1000;
  const anchor = from || localDate(zones[0], new Date());
  const startOfDay = Date.parse(`${anchor}T00:00:00Z`);
  const windows = [];

  for (let d = 0; d < days; d++) {
    const dayStart = startOfDay + d * 24 * 60 * 60 * 1000;
    const dayEnd = dayStart + 24 * 60 * 60 * 1000;
    let run = null;
    for (let t = dayStart; t < dayEnd; t += slotMs) {
      const instant = new Date(t);
      const ok = zones.every((zone) => {
        const p = localParts(zone, instant);
        if (!weekend && WEEKEND.has(p.weekday)) return false;
        const minutes = p.hour * 60 + p.minute;
        return minutes >= start * 60 && minutes < end * 60;
      });
      if (ok && run === null) run = t;
      if (!ok && run !== null) {
        windows.push({ day: d, from: run, to: t });
        run = null;
      }
    }
    if (run !== null) windows.push({ day: d, from: run, to: dayEnd });
  }
  return windows;
}

// ---------------------------------------------------------------- formatting

function hhmm(zone, instant) {
  const p = localParts(zone, new Date(instant));
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

function utcLabel(instant) {
  const d = new Date(instant);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

function duration(ms) {
  const total = Math.round(ms / 60000);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

function dayName(instant) {
  return new Date(instant).toISOString().slice(0, 10);
}

function toReport(windows, zones) {
  return windows.map((w) => ({
    date: dayName(w.from),
    from_utc: new Date(w.from).toISOString(),
    to_utc: new Date(w.to).toISOString(),
    minutes: Math.round((w.to - w.from) / 60000),
    local: zones.map((zone) => ({
      zone,
      from: hhmm(zone, w.from),
      to: hhmm(zone, w.to),
    })),
  }));
}

function printReport(report, zones, opts) {
  console.log(`hourmatch ${VERSION} - ${zones.map(label).join(', ')}`);
  console.log(`working hours ${opts.start}:00-${opts.end}:00 local, ${opts.slot} minute slots\n`);
  if (!report.length) {
    console.log('no overlap: nobody is inside their working hours at the same time.');
    console.log('try wider hours (--start/--end), more days (--days) or --weekend.');
    return;
  }
  for (const w of report) {
    console.log(`${w.date}  ${w.from_utc.slice(11, 16)}-${w.to_utc.slice(11, 16)} UTC  (${duration(w.minutes * 60000)})`);
    for (const l of w.local) {
      console.log(`  ${label(l.zone).padEnd(18)} ${l.from}-${l.to}`);
    }
  }
  const best = report.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  console.log(`\nbest: ${best.date}, ${duration(best.minutes * 60000)} together.`);
}

// ---------------------------------------------------------------- cli

function usage() {
  return [
    'usage: hourmatch --people <zone,zone,...> [options]',
    '',
    '  --people   comma separated IANA zones, e.g. Asia/Kolkata,Europe/London',
    '  --from     first day to check, YYYY-MM-DD (default: today where the first zone is)',
    '  --days     how many days to check (default 5)',
    '  --start    working day starts at this local hour (default 9)',
    '  --end      working day ends at this local hour (default 18)',
    '  --slot     minutes per slot (default 30)',
    '  --weekend  include Saturday and Sunday',
    '  --json     print the windows as JSON',
    '  --version  print the version',
  ].join('\n');
}

function parseArgs(argv) {
  const opts = { days: 5, start: 9, end: 18, slot: 30, weekend: false, json: false, people: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    switch (a) {
      case '--people': opts.people = next(); break;
      case '--from': opts.from = next(); break;
      case '--days': opts.days = Number(next()); break;
      case '--start': opts.start = Number(next()); break;
      case '--end': opts.end = Number(next()); break;
      case '--slot': opts.slot = Number(next()); break;
      case '--weekend': opts.weekend = true; break;
      case '--json': opts.json = true; break;
      case '--version': opts.version = true; break;
      case '--help': case '-h': opts.help = true; break;
      default: throw new Error(`unknown option ${a}`);
    }
  }
  return opts;
}

function validate(opts) {
  if (!opts.people) throw new Error('give at least one zone with --people');
  const zones = opts.people.split(',').map((z) => z.trim()).filter(Boolean);
  if (!zones.length) throw new Error('give at least one zone with --people');
  for (const zone of zones) {
    if (!isValidZone(zone)) throw new Error(`unknown time zone ${zone}`);
  }
  if (!Number.isFinite(opts.days) || opts.days < 1 || opts.days > 60) throw new Error('--days must be 1 to 60');
  if (!Number.isFinite(opts.start) || opts.start < 0 || opts.start > 23) throw new Error('--start must be an hour, 0 to 23');
  if (!Number.isFinite(opts.end) || opts.end < 1 || opts.end > 24) throw new Error('--end must be an hour, 1 to 24');
  if (opts.end <= opts.start) throw new Error('--end must be after --start');
  if (!Number.isFinite(opts.slot) || opts.slot < 5 || opts.slot > 120) throw new Error('--slot must be 5 to 120 minutes');
  if (opts.from && !/^\d{4}-\d{2}-\d{2}$/.test(opts.from)) throw new Error('--from must look like 2026-12-11');
  return zones;
}

function main(argv) {
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    console.error(`hourmatch: ${e.message}\n\n${usage()}`);
    return 2;
  }
  if (opts.version) {
    console.log(VERSION);
    return 0;
  }
  if (opts.help) {
    console.log(usage());
    return 0;
  }
  let zones;
  try {
    zones = validate(opts);
  } catch (e) {
    console.error(`hourmatch: ${e.message}`);
    return 2;
  }
  const windows = findWindows({ ...opts, zones });
  const report = toReport(windows, zones);
  if (opts.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    printReport(report, zones, opts);
  }
  return 0;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = { localParts, isValidZone, findWindows, toReport, hhmm, utcLabel, duration, parseArgs, validate, label };
