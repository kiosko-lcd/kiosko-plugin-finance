import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultExchanges, easter, euroHolidays, exchangeById, exchangeOf, lseEarly, lseHolidays, marketState, nyseEarly, nyseHolidays, xetraHolidays } from './exchanges.ts';

const sorted = (s: Set<string>) => [...s].sort();
const iso = (t: number | undefined) => (t === undefined ? undefined : new Date(t).toISOString().slice(0, 16));
const at = (id: string, when: string) => marketState(exchangeById(id)!, Date.parse(when));

test('Easter, by the algorithm', () => {
  assert.deepEqual([2024, 2025, 2026, 2027, 2028].map(easter), [[3, 31], [4, 20], [4, 5], [3, 28], [4, 16]]);
});

test('NYSE: its ten holidays, a weekend one moved, and New Year’s Day on a Saturday not made up for', () => {
  assert.deepEqual(sorted(nyseHolidays(2026)), ['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25']);
  // Juneteenth and Christmas on a Saturday: the Friday before; Independence Day on a Sunday: the Monday after.
  assert.deepEqual(sorted(nyseHolidays(2027)), ['2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24']);
  assert.ok(!nyseHolidays(2028).has('2027-12-31') && !nyseHolidays(2027).has('2027-12-31'), '1 January 2028 is a Saturday: no holiday on the Friday');
});

test('NYSE: closes at 13:00 the day after Thanksgiving, and on 3 July and 24 December from Monday to Thursday', () => {
  assert.deepEqual([...nyseEarly(2026).keys()].sort(), ['2026-11-27', '2026-12-24']);
  assert.deepEqual([...nyseEarly(2028).keys()].sort(), ['2028-07-03', '2028-11-24']);
});

test('LSE: England’s bank holidays, with the substitute days', () => {
  assert.deepEqual(sorted(lseHolidays(2026)), ['2026-01-01', '2026-04-03', '2026-04-06', '2026-05-04', '2026-05-25', '2026-08-31', '2026-12-25', '2026-12-28']);
  // Christmas on a Saturday and Boxing Day on a Sunday: Monday and Tuesday.
  assert.deepEqual(sorted(lseHolidays(2027)).slice(-2), ['2027-12-27', '2027-12-28']);
  assert.deepEqual([...lseEarly(2026).keys()], ['2026-12-24', '2026-12-31']);
});

test('Xetra, Euronext and BME close on their fixed days and around Easter', () => {
  assert.deepEqual(sorted(xetraHolidays(2026)), ['2026-01-01', '2026-04-03', '2026-04-06', '2026-05-01', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-31']);
  assert.deepEqual(sorted(euroHolidays(2026)), ['2026-01-01', '2026-04-03', '2026-04-06', '2026-05-01', '2026-12-25', '2026-12-26']);
  assert.equal(exchangeById('bme')!.earlyClose!(2026).get('2026-12-24'), 14 * 60);
});

test('market state in New York through a day, after the change to summer time', () => {
  // 9 March 2026: the first Monday on daylight time (UTC−4).
  assert.deepEqual([at('nyse', '2026-03-09T07:30Z').phase, iso(at('nyse', '2026-03-09T07:30Z').until)], ['closed', '2026-03-09T08:00']);
  assert.deepEqual([at('nyse', '2026-03-09T12:00Z').phase, iso(at('nyse', '2026-03-09T12:00Z').until)], ['pre', '2026-03-09T13:30']);
  assert.deepEqual([at('nyse', '2026-03-09T13:35Z').phase, iso(at('nyse', '2026-03-09T13:35Z').until)], ['open', '2026-03-09T20:00']);
  assert.deepEqual([at('nyse', '2026-03-09T20:30Z').phase, iso(at('nyse', '2026-03-09T20:30Z').until)], ['post', '2026-03-10T00:00']);
  // An early close: the evening session starts then.
  assert.equal(at('nyse', '2026-11-27T18:30Z').phase, 'post');
});

test('closed: on a holiday, at the weekend, and when it opens next (the bell, not the pre-market)', () => {
  const holiday = at('nyse', '2026-07-03T15:00Z');
  assert.deepEqual([holiday.phase, holiday.holiday, iso(holiday.opens), iso(holiday.until)], ['closed', true, '2026-07-06T13:30', '2026-07-06T08:00']);
  const saturday = at('bme', '2026-12-05T10:00Z');
  assert.deepEqual([saturday.phase, saturday.holiday, iso(saturday.opens)], ['closed', undefined, '2026-12-07T08:00']);
  assert.equal(at('bme', '2026-04-03T10:00Z').holiday, true, 'Good Friday');
});

test('Tokyo’s lunch break, and London’s early close on Christmas Eve', () => {
  assert.deepEqual([at('tse', '2026-12-02T02:45Z').phase, iso(at('tse', '2026-12-02T02:45Z').until)], ['break', '2026-12-02T03:30']);
  assert.equal(at('tse', '2026-12-02T06:00Z').phase, 'open');
  assert.deepEqual([at('lse', '2026-12-24T12:00Z').phase, iso(at('lse', '2026-12-24T12:00Z').until)], ['open', '2026-12-24T12:30']);
  assert.equal(at('lse', '2026-12-24T13:00Z').phase, 'closed');
});

test('the exchange of a symbol, from its suffix, its index or the code the provider reports', () => {
  assert.deepEqual(['SAN.MC', '^GSPC', 'AAPL', '7203.T', '0700.HK', 'VOD.L', 'SAP.DE', 'AIR.PA', '2330.TW', '600519.SS', '^IBEX', 'XYZ.ZZ'].map((s) => exchangeOf(s)), ['bme', 'nyse', 'nyse', 'tse', 'hkex', 'lse', 'xetra', 'euronext', 'twse', 'sse', 'bme', undefined]);
  assert.equal(exchangeOf('SOMETHING', 'NMS'), 'nyse');
  assert.equal(exchangeOf('X', 'MCE'), 'bme');
});

test('the exchanges shown when none was chosen follow the language', () => {
  assert.deepEqual(defaultExchanges('es'), ['bme', 'xetra', 'nyse']);
  assert.deepEqual(defaultExchanges('zh-Hans'), ['sse', 'hkex', 'nyse']);
  assert.deepEqual(defaultExchanges('zh-Hant'), ['twse', 'hkex', 'nyse']);
  assert.deepEqual(defaultExchanges('en'), ['nyse', 'lse', 'xetra']);
  // Every exchange's state can be worked out, holidays known or not.
  for (const id of ['nyse', 'lse', 'xetra', 'euronext', 'bme', 'tse', 'hkex', 'sse', 'twse']) assert.ok(at(id, '2026-12-02T10:00Z').phase);
});
