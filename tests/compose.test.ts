import assert from 'node:assert/strict';
import { test } from 'node:test';
import { composeYear } from '../scripts/pull/compose';
import { HolidayFile, HolidayRecord } from '../services/holidayFile';
import { Holiday, HolidayType, StateId } from '../types';

const fallback: Holiday[] = [
  { id: 'anzac', name: 'ANZAC Day', date: new Date(2027, 3, 25), type: HolidayType.Public, description: 'Remembrance.' },
  { id: 'esat', name: 'Easter Saturday', date: new Date(2027, 2, 27), type: HolidayType.Regional, stateIds: [StateId.NSW, StateId.VIC] },
  { id: 'bank', name: 'Bank Holiday', date: new Date(2027, 7, 2), type: HolidayType.Regional, stateIds: [StateId.NSW] },
  { id: 'picnic', name: 'Picnic Day', date: new Date(2027, 7, 2), type: HolidayType.Regional, stateIds: [StateId.NT] },
  { id: 't1', name: 'School Holidays — Term 1 Break', date: new Date(2027, 3, 3), rangeEnd: new Date(2027, 3, 18), type: HolidayType.School, stateIds: [StateId.NSW] },
];

const pulled: HolidayRecord[] = [
  { id: 'a', name: 'Anzac Day', date: '2027-04-25', type: 'public' },
  { id: 'b', name: 'Easter Saturday', date: '2027-03-27', type: 'public' },
  { id: 'c', name: 'Picnic Day', date: '2027-08-02', type: 'regional', stateIds: ['nt'] },
];

const source = 'https://www.australia.com/x.html';

test('composeYear aligns names to the formula and keeps formula descriptions', () => {
  const { holidays } = composeYear({ country: 'au', pulled, pulledSources: [source], fallback, existing: null });
  const anzac = holidays.find((h) => h.date === '2027-04-25');
  assert.equal(anzac?.name, 'ANZAC Day');
  assert.equal(anzac?.description, 'Remembrance.');
  assert.equal(anzac?.estimated, undefined);
});

test('composeYear scopes a "national" row to the formula states', () => {
  const { holidays } = composeYear({ country: 'au', pulled, pulledSources: [source], fallback, existing: null });
  const easterSat = holidays.find((h) => h.name === 'Easter Saturday');
  assert.equal(easterSat?.type, 'regional');
  assert.deepEqual(easterSat?.stateIds, ['nsw', 'vic']);
});

test('composeYear carries uncovered formula state holidays as estimated', () => {
  const { holidays } = composeYear({ country: 'au', pulled, pulledSources: [source], fallback, existing: null });
  const bank = holidays.find((h) => h.name === 'Bank Holiday');
  assert.equal(bank?.estimated, true);
  assert.equal(holidays.filter((h) => h.name === 'Picnic Day').length, 1);
});

test('composeYear takes school breaks from the formula, even when the file has older rows', () => {
  const first = composeYear({ country: 'au', pulled, pulledSources: [source], fallback, existing: null });
  const school = first.holidays.find((h) => h.type === 'school');
  assert.equal(school?.estimated, true);
  assert.equal(school?.rangeEnd, '2027-04-18');
  assert.equal(first.sections.school?.status, 'estimated');
  assert.equal(first.sections.public?.status, 'official');

  const existing: HolidayFile = {
    country: 'au', year: 2027, pulledAt: '', sources: [],
    holidays: [{ id: 's', name: 'School Holidays — Term 1 Break', date: '2027-04-10', rangeEnd: '2027-04-25', type: 'school', stateIds: ['nsw'], estimated: true }],
  };
  const second = composeYear({ country: 'au', pulled, pulledSources: [source], fallback, existing });
  assert.equal(second.holidays.find((h) => h.type === 'school')?.date, '2027-04-03');
});

test('composeYear treats verified formula school breaks as official', () => {
  const verified = fallback.map((h) => (h.type === HolidayType.School ? { ...h, verified: true } : h));
  const { holidays, sections } = composeYear({ country: 'au', pulled, pulledSources: [source], fallback: verified, existing: null });
  assert.equal(holidays.find((h) => h.type === 'school')?.estimated, undefined);
  assert.equal(sections.school?.status, 'official');
});

test('composeYear does not carry formula rows for NZ', () => {
  const { holidays } = composeYear({ country: 'nz', pulled: [], pulledSources: [source], fallback, existing: null });
  assert.equal(holidays.some((h) => h.name === 'Bank Holiday'), false);
});

test('composeYear uses pulled school rows as official', () => {
  const pulledSchool: HolidayRecord[] = [
    { id: 'p', name: 'School Holidays — Term 1 Break', date: '2027-04-10', rangeEnd: '2027-04-26', type: 'school', description: 'From MoE.' },
  ];
  const { holidays, sections } = composeYear({
    country: 'nz', pulled: [], pulledSources: [source], pulledSchool, schoolSources: ['https://edu.example'], fallback, existing: null,
  });
  const school = holidays.filter((h) => h.type === 'school');
  assert.equal(school.length, 1);
  assert.equal(school[0].date, '2027-04-10');
  assert.equal(school[0].estimated, undefined);
  assert.equal(school[0].description, 'From MoE.');
  assert.deepEqual(sections.school, { status: 'official', sources: ['https://edu.example'] });
});

test('composeYear keeps official school rows from the file when the page fails', () => {
  const existing: HolidayFile = {
    country: 'nz', year: 2027, pulledAt: '', sources: [],
    sections: { school: { status: 'official', sources: ['https://edu.example'] } },
    holidays: [{ id: 's', name: 'School Holidays — Term 1 Break', date: '2027-04-10', rangeEnd: '2027-04-26', type: 'school' }],
  };
  const { holidays, sections } = composeYear({ country: 'nz', pulled: [], pulledSources: [source], fallback, existing });
  assert.equal(holidays.find((h) => h.type === 'school')?.date, '2027-04-10');
  assert.equal(sections.school?.status, 'official');
});

test('composeYear flags a state list taken from the rules', () => {
  const { holidays } = composeYear({ country: 'au', pulled, pulledSources: [source], fallback, existing: null });
  assert.equal(holidays.find((h) => h.name === 'Easter Saturday')?.statesEstimated, true);
  assert.equal(holidays.find((h) => h.name === 'ANZAC Day')?.statesEstimated, undefined);
});

test('composeYear falls back per state: a failed state uses rules, others stay official', () => {
  const twoStates: Holiday[] = [
    ...fallback.filter((h) => h.type !== HolidayType.School),
    { id: 'n', name: 'School Holidays — Term 1 Break', date: new Date(2027, 3, 3), rangeEnd: new Date(2027, 3, 18), type: HolidayType.School, stateIds: [StateId.NSW] },
    { id: 'v', name: 'School Holidays — Term 1 Break', date: new Date(2027, 3, 3), rangeEnd: new Date(2027, 3, 18), type: HolidayType.School, stateIds: [StateId.VIC] },
  ];
  const pulledSchool: HolidayRecord[] = [
    { id: 'p', name: 'School Holidays — Term 1 Break', date: '2027-03-26', rangeEnd: '2027-04-11', type: 'school', stateIds: ['vic'] },
  ];
  const { holidays, sections } = composeYear({
    country: 'au', pulled, pulledSources: [source], pulledSchool, schoolSources: ['https://vic.example'], fallback: twoStates, existing: null,
  });
  const school = holidays.filter((h) => h.type === 'school');
  assert.equal(school.find((h) => h.stateIds?.[0] === 'vic')?.estimated, undefined);
  assert.equal(school.find((h) => h.stateIds?.[0] === 'nsw')?.estimated, true);
  assert.equal(sections.school?.status, 'partial');
});
