import { describe, expect, it } from 'vitest';

import {
  isTechnicalWorkFormatContext,
  isExperienceWorkFormatContext,
  isNegatedWorkFormatContext,
  isFutureWorkFormatContext,
  shouldIgnoreWorkFormatContext,
} from './work-format-context.js';

describe('isTechnicalWorkFormatContext', () => {
  it.each([
    'Remote Desktop Protocol',
    'Remote Procedure Calls',
    'Remote server',
    'Remote servers',
    'Remote repository',
    'Remote branches',
    'Remote access',
    'Remote debugging',
    'Remote monitoring',
    'Remote team management',
    'Microsoft Office',
    'MS Office',
    'Office 365',
    'Back-office development',
    'Front office systems',
    'Hybrid applications',
    'Hybrid architecture',
    'Hybrid cloud',
    'Hybrid infrastructure',
    'Віддалений сервер',
    'Віддалений доступ',
    'Віддалений робочий стіл',
    'Віддалене керування',
    'Віддалене підключення',
    'Гібридна архітектура',
    'Гібридний застосунок',
  ])('recognizes "%s"', (text) => {
    expect(isTechnicalWorkFormatContext(text)).toBe(true);
  });

  it.each([
    '',
    'Fully remote position',
    'Remote work',
    'Hybrid work',
    'Hybrid work format',
    'Office-based position',
    'Work from home',
    'Віддалена робота',
    'Гібридний формат роботи',
    'Робота в офісі',
  ])('ignores "%s"', (text) => {
    expect(isTechnicalWorkFormatContext(text)).toBe(false);
  });
});

describe('isExperienceWorkFormatContext', () => {
  it.each([
    'Experience working remotely',
    'Experience of working remotely',
    'Experience in remote work',
    'Experience with remote work',
    'Previous remote work',
    'Prior remote work',
    'Past remote work',
    'Remote work experience',
    'Experience working in a remote team',
    'Experience managing remote teams',
    'Experience working in an office',
    'Досвід віддаленої роботи',
    'Досвід дистанційної роботи',
    'Досвід роботи віддалено',
    'Досвід роботи дистанційно',
    'Досвід роботи в офісі',
    'Досвід роботи у віддаленій команді',
    'Досвід керування віддаленими командами',
    'Попередній досвід віддаленої роботи',
  ])('recognizes "%s"', (text) => {
    expect(isExperienceWorkFormatContext(text)).toBe(true);
  });

  it.each([
    '',
    'Remote position',
    'We offer remote work',
    'Fully remote work',
    'Hybrid work',
    'Experience with React',
    'Professional experience',
    'Пропонуємо віддалену роботу',
    'Робота в офісі',
    'Дистанційна робота',
  ])('ignores "%s"', (text) => {
    expect(isExperienceWorkFormatContext(text)).toBe(false);
  });
});

describe('isNegatedWorkFormatContext', () => {
  it.each([
    'This is not a remote position',
    'This is not a fully remote position',
    'This is not a hybrid position',
    'This is not an on-site position',
    'No remote work',
    'No remote positions',
    'No hybrid options',
    'Remote work is not available',
    'Remote work is not allowed',
    'Remote work is not possible',
    'Remote work is not supported',
    'Remote work is not offered',
    'Remote work unavailable',
    'Remote positions are not available',
    'You cannot work remotely',
    "You can't work remotely",
    'Без можливості віддаленої роботи',
    'Без можливості дистанційної роботи',
    'Віддалена робота не передбачена',
    'Дистанційна робота не доступна',
    'Гібридна робота не дозволена',
    'Не пропонуємо віддалену роботу',
    'Не можна працювати віддалено',
    'Не гібридний формат',
  ])('recognizes "%s"', (text) => {
    expect(isNegatedWorkFormatContext(text)).toBe(true);
  });

  it.each([
    '',
    'Remote work is available',
    'This is a remote position',
    'Hybrid work is possible',
    'Remote or office',
    'No previous experience required',
    'No micromanagement',
    'Віддалена робота доступна',
    'Пропонуємо дистанційну роботу',
    'Гібридний формат',
  ])('ignores "%s"', (text) => {
    expect(isNegatedWorkFormatContext(text)).toBe(false);
  });
});

describe('isFutureWorkFormatContext', () => {
  it.each([
    'Remote work after probation',
    'Remote work after the probation period',
    'Remote work is available after probation',
    'Remote work will be available after onboarding',
    'Remote work possible after training',
    'Remote work only after probation',
    'Hybrid work after probation',
    'Possibility of remote work after probation',
    'Opportunity to work remotely after onboarding',
    'Option of working remotely after training',
    'Transition to remote work',
    'Switch to hybrid work',
    'Move to remote work',
    'Remote work in the future',
    'Віддалена робота після випробувального терміну',
    'Віддалена робота можлива після стажування',
    'Дистанційна робота доступна після навчання',
    'Гібридна робота лише після адаптації',
    'Можливість віддаленої роботи після стажування',
    'Можливість працювати віддалено після навчання',
    'Перехід на віддалену роботу',
  ])('recognizes "%s"', (text) => {
    expect(isFutureWorkFormatContext(text)).toBe(true);
  });

  it.each([
    '',
    'Fully remote work',
    'Remote work from day one',
    'Remote work is available',
    'Opportunity to work remotely',
    'Hybrid work',
    'Віддалена робота з першого дня',
    'Можливість працювати віддалено',
    'Пропонуємо дистанційну роботу',
    'Робота в офісі',
  ])('ignores "%s"', (text) => {
    expect(isFutureWorkFormatContext(text)).toBe(false);
  });
});

describe('shouldIgnoreWorkFormatContext', () => {
  it.each([
    'Remote Desktop Protocol',
    'Microsoft Office',
    'Hybrid cloud',
    'Experience working remotely',
    'Remote work experience',
    'Remote work is not available',
    'Remote work after probation',
    'Досвід віддаленої роботи',
    'Віддалений сервер',
    'Віддалена робота не передбачена',
    'Можливість віддаленої роботи після стажування',
  ])('ignores "%s"', (text) => {
    expect(shouldIgnoreWorkFormatContext(text)).toBe(true);
  });

  it.each([
    '',
    'Fully remote',
    'Remote position',
    'Remote or office',
    'Hybrid work',
    'Office-based position',
    'Віддалена робота',
    'Дистанційна робота',
    'Гібридний формат',
    'Робота в офісі',
  ])('preserves "%s"', (text) => {
    expect(shouldIgnoreWorkFormatContext(text)).toBe(false);
  });
});

describe('Work format context normalization', () => {
  it.each([
    'REMOTE DESKTOP PROTOCOL',
    'Remote   Desktop   Protocol',
    'Back‑office development',
  ])('normalizes technical context "%s"', (text) => {
    expect(isTechnicalWorkFormatContext(text)).toBe(true);
  });

  it.each([
    'REMOTE WORK IS NOT AVAILABLE',
    'Remote   work   is   not   available',
    'You can’t work remotely',
  ])('normalizes negated context "%s"', (text) => {
    expect(isNegatedWorkFormatContext(text)).toBe(true);
  });

  it('does not retain regex state between calls', () => {
    const text = 'Remote Desktop Protocol';

    expect(isTechnicalWorkFormatContext(text)).toBe(true);
    expect(isTechnicalWorkFormatContext(text)).toBe(true);
    expect(isTechnicalWorkFormatContext(text)).toBe(true);
  });

  describe('Extended Ukrainian experience context', () => {
    it.each([
      'Досвід офісної роботи',
      'Досвід гібридної роботи',
      'Досвід віддаленої або офісної роботи',
      'Досвід офісної або віддаленої роботи',
      'Досвід дистанційної чи гібридної роботи',
      'Досвід віддаленої та офісної роботи',
      'Досвід віддаленої і гібридної роботи',
      'Досвід офісної й дистанційної роботи',
      'Досвід віддаленої / офісної роботи',
      'Досвід віддаленої, офісної або гібридної роботи',
      'Попередній досвід віддаленої або офісної роботи',
      'Бажаний досвід гібридної або дистанційної роботи',
    ])('detects experience context in "%s"', (text) => {
      expect(isExperienceWorkFormatContext(text)).toBe(true);
      expect(shouldIgnoreWorkFormatContext(text)).toBe(true);
    });

    it.each([
      'Віддалена або офісна робота',
      'Офісна або гібридна робота',
      'Дистанційна робота',
      'Пропонуємо гібридну роботу',
      'Формат роботи: віддалено',
      'Віддалено або в офісі',
    ])('preserves actual work format in "%s"', (text) => {
      expect(isExperienceWorkFormatContext(text)).toBe(false);
      expect(shouldIgnoreWorkFormatContext(text)).toBe(false);
    });
  });

  describe('Home work context protection', () => {
    describe('Experience context', () => {
      it.each([
        'Досвід роботи вдома',
        'Досвід роботи удома',
        'Досвід роботи з дому',
        'Досвід роботи із дому',
        'Досвід роботи зі дому',
        'Попередній досвід роботи вдома',
        'Досвід роботи вдома або в офісі',
        'Досвід роботи з офісу',
        'Попередній досвід роботи з офісу',
      ])('ignores experience context: "%s"', (text) => {
        expect(shouldIgnoreWorkFormatContext(text)).toBe(true);
      });
    });

    describe('Negated context', () => {
      it.each([
        'Не можна працювати вдома',
        'Не можна працювати удома',
        'Не можна працювати з дому',
        'Працювати вдома не дозволяється',
        'Працювати вдома не дозволено',
        'Працювати вдома не можна',
        'Працювати вдома заборонено',
        'Робота вдома не передбачена',
        'Робота вдома не дозволена',
        'Робота вдома не доступна',
        'Робота вдома не можлива',
        'Робота вдома заборонена',
      ])('ignores negated context: "%s"', (text) => {
        expect(shouldIgnoreWorkFormatContext(text)).toBe(true);
      });
    });

    describe('Future context', () => {
      it.each([
        'Можливість працювати вдома після стажування',
        'Можливість працювати удома після навчання',
        'Можливість працювати з дому після адаптації',
        'Працювати вдома після випробувального терміну',
        'Працювати вдома тільки після навчання',
        'Працювати вдома лише після стажування',
        'Робота вдома після навчання',
        'Робота вдома доступна після стажування',
        'Робота вдома буде доступна після адаптації',
        'Робота вдома можлива після навчання',
        'Робота вдома дозволена після стажування',
      ])('ignores future context: "%s"', (text) => {
        expect(shouldIgnoreWorkFormatContext(text)).toBe(true);
      });
    });

    describe('Actual work format protection', () => {
      it.each([
        'Робота вдома',
        'Робота удома',
        'Робота з дому',
        'Робота з офісу',
        'Можеш працювати вдома',
        'Можна працювати вдома',
        'Можливість працювати вдома',
        'Повністю працювати вдома',
        'Робота вдома або в офісі',
        'Можна працювати в офісі або вдома',
      ])('preserves actual work format: "%s"', (text) => {
        expect(shouldIgnoreWorkFormatContext(text)).toBe(false);
      });
    });
  });
});
