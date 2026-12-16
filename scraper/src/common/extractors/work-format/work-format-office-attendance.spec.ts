import { describe, expect, it } from 'vitest';

import {
  OfficeAttendance,
  extractOfficeAttendance,
  removeOptionalOfficeAttendance,
} from './work-format-office-attendance.js';

describe('Office attendance', () => {
  describe('Mandatory attendance', () => {
    it.each([
      'Mandatory office visits',
      'Mandatory weekly office visits',
      'Required monthly office visits',
      'Mandatory office attendance',
      'Office attendance is required',
      'Weekly office attendance is required',
      'Monthly office attendance is required',
      'Office visits are mandatory',
      'You must visit the office once a week',
      'You must be in the office once a week',
      'You must come to the office',
      'You must attend the office',
      'You are required to visit the office',
      'Remote work with mandatory office visits',
      'Fully remote, but you must be in the office once a week',
      "Обов'язкове відвідування офісу",
      "Обов'язкові відвідування офісу",
      "Віддалена робота з обов'язковим відвідуванням офісу",
      'Потрібно відвідувати офіс',
      'Необхідно відвідувати офіс',
      'Потрібно бути в офісі',
      'Необхідно бути у офісі',
      'Раз на тиждень потрібно бути в офісі',
      "Обов'язково бути в офісі",
      "Обов'язково відвідувати офіс",
      'Віддалено, але потрібно відвідувати офіс',
    ])('extracts MANDATORY from "%s"', (text) => {
      expect(extractOfficeAttendance(text)).toBe(OfficeAttendance.MANDATORY);
    });
  });

  describe('Optional attendance', () => {
    it.each([
      'Optional office visits',
      'Optional office attendance',
      'Office attendance is optional',
      'Office visits are optional',
      'Office visits are not required',
      'Office attendance is not required',
      'Office attendance is not mandatory',
      'Office access if desired',
      'Office access on request',
      'Work in the office if desired',
      'Work from the office if you prefer',
      'You can visit the office if desired',
      'Fully remote with optional office visits',
      'Remote work, office visits are optional',
      "Необов'язкове відвідування офісу",
      "Віддалена робота з необов'язковим відвідуванням офісу",
      'Віддалена робота з необов’язковим відвідуванням офісу',
      'Відвідування офісу за бажанням',
      "Відвідування офісу не обов'язкове",
      'Робота в офісі за бажанням',
      'Офіс за бажанням',
      'Не потрібно відвідувати офіс',
      "Не потрібно обов'язково відвідувати офіс",
      'Можна відвідувати офіс за бажанням',
    ])('extracts OPTIONAL from "%s"', (text) => {
      expect(extractOfficeAttendance(text)).toBe(OfficeAttendance.OPTIONAL);
    });
  });

  describe('Unknown attendance', () => {
    it.each([
      '',
      'Remote',
      'Fully remote',
      'Office-based position',
      'Hybrid work',
      'Office location: Kyiv',
      'Comfortable office',
      'Office in the city center',
      'Microsoft Office',
      'Remote Desktop Protocol',
      'Experience working in an office',
      'Experience working remotely',
      'Flexible working hours',
      'Full-time position',
      'Віддалено',
      'Робота в офісі',
      'Гібридна робота',
      'Комфортний офіс',
      'Офіс у центрі міста',
      'Досвід роботи в офісі',
    ])('returns UNKNOWN for "%s"', (text) => {
      expect(extractOfficeAttendance(text)).toBe(OfficeAttendance.UNKNOWN);
    });
  });

  describe('Optional attendance removal', () => {
    it.each([
      ['Fully remote with optional office visits', 'Fully remote'],
      ['Remote work, office visits are optional', 'Remote work'],
      ['Fully remote with optional office attendance', 'Fully remote'],
      [
        'Віддалена робота з необов’язковим відвідуванням офісу',
        'Віддалена робота',
      ],
      ['Віддалено, офіс за бажанням', 'Віддалено'],
      ['Дистанційно, можна відвідувати офіс за бажанням', 'Дистанційно'],
      ['Office attendance is optional', ''],
      ["Необов'язкове відвідування офісу", ''],
      ['Remote work', 'Remote work'],
      ['Hybrid work', 'Hybrid work'],
    ])('cleans "%s"', (input, expected) => {
      expect(removeOptionalOfficeAttendance(input)).toBe(expected);
    });
  });
});
