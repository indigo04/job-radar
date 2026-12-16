import { describe, expect, it } from 'vitest';

import { WorkFormat } from '../../enums/job.enums.js';

import { extractUkrainianWorkFormats } from './work-format-ukrainian.js';

describe('extractUkrainianWorkFormats', () => {
  describe('Remote work', () => {
    it.each([
      'Віддалено',
      'Дистанційно',
      'Тільки віддалено',
      'Лише віддалено',
      'Виключно віддалено',
      'Повністю віддалено',
      'Повністю дистанційно',
      'Віддалена робота',
      'Віддалену роботу',
      'Віддаленої роботи',
      'Віддаленою роботою',
      'Дистанційна робота',
      'Дистанційну роботу',
      'Дистанційної роботи',
      'Віддалений формат роботи',
      'Віддаленого формату роботи',
      'Віддаленому форматі',
      'Віддаленим форматом',
      'Дистанційний формат роботи',
      'Дистанційний режим роботи',
      'Віддалена зайнятість',
      'Дистанційна зайнятість',
      'Пропонуємо віддалену роботу',
      'Можливість віддаленої роботи',
      'Можливість працювати віддалено',
      'Працювати дистанційно',
      'Робота з дому',
      'Робота із дому',
      'Робота зі дому',
      'Працювати з дому',
      'Працюємо з дому',
      'Тільки з дому',
      'Повністю з дому',
      'З дому',
      'Формат роботи: віддалено',
      'Локація: дистанційно',
    ])('extracts REMOTE from "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([WorkFormat.REMOTE]);
    });
  });

  describe('Hybrid work', () => {
    it.each([
      'Гібрид',
      'Гібридно',
      'Гібридна робота',
      'Гібридну роботу',
      'Гібридної роботи',
      'Гібридною роботою',
      'Гібридний формат',
      'Гібридний формат роботи',
      'Гібридного формату роботи',
      'Гібридному форматі',
      'Гібридним форматом',
      'Гібридний режим роботи',
      'Гібридний графік',
      'Гібридна модель роботи',
      'Пропонуємо гібридну роботу',
      'Формат роботи: гібридно',
    ])('extracts HYBRID from "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([WorkFormat.HYBRID]);
    });
  });

  describe('Office work', () => {
    it.each([
      'Офіс',
      'В офісі',
      'У офісі',
      'Тільки офіс',
      'Тільки в офісі',
      'Тільки у офісі',
      'Лише в офісі',
      'Виключно в офісі',
      'Офісна робота',
      'Офісну роботу',
      'Офісної роботи',
      'Офісний формат',
      'Офісний формат роботи',
      'Офісному форматі',
      'Офісний режим роботи',
      'Робота в офісі',
      'Робота у офісі',
      'Працювати в офісі',
      'Працюємо в офісі',
      'Формат роботи: офіс',
      'Формат роботи: в офісі',
      'Режим роботи: офіс',
    ])('extracts OFFICE from "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([WorkFormat.OFFICE]);
    });
  });

  describe('Hybrid schedules', () => {
    it.each([
      '3 дні в офісі, 2 дні віддалено',
      '2 дні віддалено, 3 дні в офісі',
      '3 дні у офісі та 2 дні дистанційно',
      '2 дні дистанційно та 3 дні в офісі',
      '3 дні в офісі, 2 дні з дому',
      '2 дні з дому, 3 дні в офісі',
      '1 день в офісі, 4 дні віддалено',
      '4 дні віддалено, 1 день в офісі',
      'Частину часу в офісі, частину часу віддалено',
      'Частину часу дистанційно, частину часу в офісі',
    ])('extracts HYBRID from "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([WorkFormat.HYBRID]);
    });
  });

  describe('Alternative work formats', () => {
    it.each([
      ['Віддалено або в офісі', [WorkFormat.REMOTE, WorkFormat.OFFICE]],
      ['В офісі або віддалено', [WorkFormat.OFFICE, WorkFormat.REMOTE]],
      ['Віддалено чи офіс', [WorkFormat.REMOTE, WorkFormat.OFFICE]],
      ['Дистанційно або у офісі', [WorkFormat.REMOTE, WorkFormat.OFFICE]],
      ['Віддалено / офіс', [WorkFormat.REMOTE, WorkFormat.OFFICE]],
      ['Віддалено | офіс', [WorkFormat.REMOTE, WorkFormat.OFFICE]],
      ['Віддалено або гібридно', [WorkFormat.REMOTE, WorkFormat.HYBRID]],
      ['Гібридно або офіс', [WorkFormat.HYBRID, WorkFormat.OFFICE]],
      ['Офіс або з дому', [WorkFormat.OFFICE, WorkFormat.REMOTE]],
      [
        'Віддалено / гібридно / офіс',
        [WorkFormat.REMOTE, WorkFormat.HYBRID, WorkFormat.OFFICE],
      ],
      [
        'Офіс або гібрид або дистанційно',
        [WorkFormat.OFFICE, WorkFormat.HYBRID, WorkFormat.REMOTE],
      ],
      [
        'Формат роботи: віддалено або в офісі',
        [WorkFormat.REMOTE, WorkFormat.OFFICE],
      ],
    ])('extracts alternatives from "%s"', (text, expected) => {
      expect(new Set(extractUkrainianWorkFormats(text))).toEqual(
        new Set(expected),
      );
    });
  });

  describe('False positives', () => {
    it.each([
      '',
      '   ',
      'Frontend розробник',
      'Повна зайнятість',
      'Часткова зайнятість',
      'Гнучкий графік роботи',
      'Гнучкі робочі години',
      '40 годин на тиждень',
      'Міжнародна команда',
      'Розподілена команда',
      'Віддалена команда',
      'Віддалений сервер',
      'Віддалений доступ',
      'Віддалений робочий стіл',
      'Віддалене керування',
      'Віддалене підключення',
      'Віддалене адміністрування',
      'Гібридна архітектура',
      'Гібридна інфраструктура',
      'Гібридна хмара',
      'Гібридний застосунок',
      'Досвід віддаленої роботи',
      'Досвід дистанційної роботи',
      'Досвід роботи віддалено',
      'Досвід роботи дистанційно',
      'Досвід роботи в офісі',
      'Досвід роботи у віддаленій команді',
      'Досвід керування віддаленими командами',
      'Попередній досвід віддаленої роботи',
      'Без можливості віддаленої роботи',
      'Без можливості дистанційної роботи',
      'Віддалена робота не передбачена',
      'Дистанційна робота не доступна',
      'Гібридна робота не дозволена',
      'Не пропонуємо віддалену роботу',
      'Не можна працювати віддалено',
      'Не гібридний формат',
      'Віддалена робота після випробувального терміну',
      'Дистанційна робота доступна після навчання',
      'Можливість віддаленої роботи після стажування',
      'Можливість працювати віддалено після навчання',
      'Перехід на віддалену роботу',
      'Комфортний офіс',
      'Офіс компанії знаходиться у Києві',
      'Офісна техніка',
      'Офісні приміщення',
      'Київ',
      'Львів',
    ])('ignores "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([]);
    });
  });

  describe('Normalization and deduplication', () => {
    it.each([
      'ВІДДАЛЕНО',
      '  Віддалено  ',
      'Повністю   віддалено',
      'Віддалена   робота',
      'Формат роботи:   віддалено',
    ])('normalizes "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([WorkFormat.REMOTE]);
    });

    it('deduplicates repeated remote formats', () => {
      expect(
        extractUkrainianWorkFormats('Віддалена робота, працювати віддалено'),
      ).toEqual([WorkFormat.REMOTE]);
    });

    it('deduplicates repeated hybrid formats', () => {
      expect(
        extractUkrainianWorkFormats('Гібридний формат, гібридна робота'),
      ).toEqual([WorkFormat.HYBRID]);
    });

    it('deduplicates repeated office formats', () => {
      expect(
        extractUkrainianWorkFormats('Офісний формат, робота в офісі'),
      ).toEqual([WorkFormat.OFFICE]);
    });

    it('does not retain regex state between calls', () => {
      const text = 'Віддалено або в офісі';

      const expected = [WorkFormat.REMOTE, WorkFormat.OFFICE];

      expect(extractUkrainianWorkFormats(text)).toEqual(expected);
      expect(extractUkrainianWorkFormats(text)).toEqual(expected);
      expect(extractUkrainianWorkFormats(text)).toEqual(expected);
    });
  });

  describe('Working from the office', () => {
    it.each([
      'Робота з офісу',
      'Робота із офісу',
      'Робота зі офісу',
      'Робота з офісу в Києві',
      'Робота з офісу у Львові',
      'Працювати з офісу',
      'Працюємо з офісу',
      'Працюєте з офісу',
      'Працюєш з офісу',
      'Працюють з офісу',
      'Можна працювати з офісу',
      'Можливість працювати з офісу',
    ])('extracts OFFICE from "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([WorkFormat.OFFICE]);
    });

    it.each([
      'Комфортний офіс',
      'Сучасний офіс у Києві',
      'Доступ до офісу',
      'Обладнання з офісу',
      'Документи з офісу',
      'Працювати з офісною мережею',
    ])('does not infer OFFICE from "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([]);
    });
  });

  describe('Working from home', () => {
    it.each([
      'Робота вдома',
      'Робота удома',
      'Роботу вдома',
      'Роботи вдома',
      'Роботою вдома',
      'Працювати вдома',
      'Працювати удома',
      'Працюємо вдома',
      'Працюєте вдома',
      'Працюєш вдома',
      'Працюють вдома',
      'Працюю вдома',
      'Працює вдома',
      'Можеш працювати вдома',
      'Можна працювати вдома',
      'Можливість працювати вдома',
      'Повністю працювати вдома',
      'Тільки вдома',
      'Лише вдома',
      'Виключно вдома',
      'Повністю вдома',
      'Повністю удома',
    ])('extracts REMOTE from "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([WorkFormat.REMOTE]);
    });

    it.each([
      'Вдома',
      'Удома',
      'Обладнання вдома',
      'Компʼютер вдома',
      'Інтернет вдома',
      'Робоче місце вдома',
      'Робота з домашніми пристроями',
      'Домашня мережа',
      'Домашній сервер',
      'Залишатися вдома',
    ])('does not infer REMOTE from "%s"', (text) => {
      expect(extractUkrainianWorkFormats(text)).toEqual([]);
    });
  });
});
