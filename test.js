// hourmatch tests - run with: node --test
// GPL-3.0-or-later, see COPYING. Copyright (C) 2026 Shamil Habeeb Nelli.

'use strict';

const test = require('node:test');
const assert = require('node:assert');

const hm = require('./index.js');

test('localParts reads a zone correctly', () => {
  // 2026-12-11T12:00:00Z is 17:30 in Kolkata and 12:00 in London
  const instant = new Date('2026-12-11T12:00:00Z');
  const kolkata = hm.localParts('Asia/Kolkata', instant);
  assert.strictEqual(kolkata.hour, 17);
  assert.strictEqual(kolkata.minute, 30);
  const london = hm.localParts('Europe/London', instant);
  assert.strictEqual(london.hour, 12);
  assert.strictEqual(london.weekday, 'Fri');
});

test('localParts follows daylight saving', () => {
  const winter = hm.localParts('Europe/London', new Date('2026-12-11T12:00:00Z'));
  const summer = hm.localParts('Europe/London', new Date('2026-07-11T12:00:00Z'));
  assert.strictEqual(winter.hour, 12);
  assert.strictEqual(summer.hour, 13); // BST is UTC+1
});

test('isValidZone', () => {
  assert.strictEqual(hm.isValidZone('Asia/Kolkata'), true);
  assert.strictEqual(hm.isValidZone('Mars/Olympus_Mons'), false);
});

test('label strips the region', () => {
  assert.strictEqual(hm.label('America/New_York'), 'New York');
  assert.strictEqual(hm.label('UTC'), 'UTC');
});

test('findWindows finds the shared hour for two zones', () => {
  // London 09-18 and Kolkata 09-18 share 13:30-18:00 London time in winter
  const windows = hm.findWindows({
    zones: ['Europe/London', 'Asia/Kolkata'],
    from: '2026-12-11', days: 1, start: 9, end: 18, slot: 30, weekend: false,
  });
  assert.strictEqual(windows.length, 1);
  const minutes = (windows[0].to - windows[0].from) / 60000;
  assert.strictEqual(minutes, 210); // 09:00 to 12:30 UTC
  assert.strictEqual(new Date(windows[0].from).toISOString(), '2026-12-11T09:00:00.000Z');
});

test('findWindows reports nothing when the zones are too far apart', () => {
  // Auckland (UTC+13 in December) and London never share 09:00-17:00
  const windows = hm.findWindows({
    zones: ['Pacific/Auckland', 'Europe/London'],
    from: '2026-12-14', days: 3, start: 9, end: 17, slot: 30, weekend: false,
  });
  assert.deepStrictEqual(windows, []);
});

test('findWindows skips weekends unless asked', () => {
  const weekday = hm.findWindows({
    zones: ['Europe/London'], from: '2026-12-12', days: 2, start: 9, end: 18, slot: 60, weekend: false,
  });
  assert.deepStrictEqual(weekday, []); // 12 and 13 Dec 2026 are Sat and Sun
  const withWeekend = hm.findWindows({
    zones: ['Europe/London'], from: '2026-12-12', days: 2, start: 9, end: 18, slot: 60, weekend: true,
  });
  assert.strictEqual(withWeekend.length, 2);
});

test('a single zone gets its whole working day', () => {
  const windows = hm.findWindows({
    zones: ['Asia/Kolkata'], from: '2026-12-11', days: 1, start: 9, end: 18, slot: 60, weekend: false,
  });
  assert.strictEqual(windows.length, 1);
  assert.strictEqual((windows[0].to - windows[0].from) / 60000, 540);
});

test('toReport renders local times per zone', () => {
  const report = hm.toReport(
    [{ day: 0, from: Date.parse('2026-12-11T13:30:00Z'), to: Date.parse('2026-12-11T18:00:00Z') }],
    ['Europe/London', 'Asia/Kolkata'],
  );
  assert.strictEqual(report[0].date, '2026-12-11');
  assert.strictEqual(report[0].minutes, 270);
  assert.deepStrictEqual(report[0].local[0], { zone: 'Europe/London', from: '13:30', to: '18:00' });
  assert.deepStrictEqual(report[0].local[1], { zone: 'Asia/Kolkata', from: '19:00', to: '23:30' });
  // 13:30 UTC is 13:30 in London and 19:00 in Kolkata, so this window is only
  // reachable with wider working hours; the numbers are what toReport reports.
});

test('duration', () => {
  assert.strictEqual(hm.duration(90 * 60000), '1h 30m');
  assert.strictEqual(hm.duration(45 * 60000), '45m');
});

test('parseArgs and validate reject bad input', () => {
  assert.throws(() => hm.parseArgs(['--days']));
  assert.throws(() => hm.parseArgs(['--nope']));
  assert.throws(() => hm.validate(hm.parseArgs([])));
  assert.throws(() => hm.validate(hm.parseArgs(['--people', 'Asia/Kolkata', '--days', '0'])));
  assert.throws(() => hm.validate(hm.parseArgs(['--people', 'Asia/Kolkata', '--start', '18', '--end', '9'])));
  assert.throws(() => hm.validate(hm.parseArgs(['--people', 'Nowhere/Land'])));
  const good = hm.validate(hm.parseArgs(['--people', 'Asia/Kolkata,Europe/London']));
  assert.deepStrictEqual(good, ['Asia/Kolkata', 'Europe/London']);
});
