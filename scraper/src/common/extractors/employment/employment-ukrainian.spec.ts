import { describe, expect, it } from 'vitest';

import { EmploymentType } from '../../enums/job.enums.js';

import { extractUkrainianEmploymentCandidates } from './employment-ukrainian.js';

describe('extractUkrainianEmploymentCandidates', () => {
  describe('Full-time employment', () => {
    it.each([
      'Повна зайнятість',
      'Пропонуємо повну зайнятість',
      'На умовах повної зайнятості',
      'Робота з повною зайнятістю',
      'ПОВНА ЗАЙНЯТІСТЬ',
      'Повний робочий день',
      'Пропонуємо повний робочий день',
      'Умови повного робочого дня',
      'Працевлаштування на повний робочий день',
      'Frontend Developer — повна зайнятість',
    ])('recognizes "%s"', (text) => {
      expect(extractUkrainianEmploymentCandidates(text)).toEqual([
        EmploymentType.FULL_TIME,
      ]);
    });
  });

  describe('Part-time employment', () => {
    it.each([
      'Неповна зайнятість',
      'Часткова зайнятість',
      'Пропонуємо неповну зайнятість',
      'Пропонуємо часткову зайнятість',
      'На умовах неповної зайнятості',
      'На умовах часткової зайнятості',
      'Робота з неповною зайнятістю',
      'Робота з частковою зайнятістю',
      'Неповний робочий день',
      'Умови неповного робочого дня',
      'Графік роботи: неповний робочий день',
      'React Developer — часткова зайнятість',
    ])('recognizes "%s"', (text) => {
      expect(extractUkrainianEmploymentCandidates(text)).toEqual([
        EmploymentType.PART_TIME,
      ]);
    });
  });

  describe('Contract employment', () => {
    it.each([
      'Контрактна робота',
      'Контрактна зайнятість',
      'Пропонуємо контрактну роботу',
      'Пропонуємо контрактну зайнятість',
      'На умовах контрактної роботи',
      'На умовах контрактної зайнятості',
      'Строковий трудовий договір',
      'На умовах строкового трудового договору',
    ])('recognizes "%s"', (text) => {
      expect(extractUkrainianEmploymentCandidates(text)).toEqual([
        EmploymentType.CONTRACT,
      ]);
    });
  });

  describe('Internship', () => {
    it.each([
      'Стажування',
      'Оплачуване стажування',
      'Неоплачуване стажування',
      'Пропонуємо стажування',
      'Програма стажування',
      'Запрошуємо на стажування',
      'Участь у стажуванні',
      'Програма стажувань',
    ])('recognizes "%s"', (text) => {
      expect(extractUkrainianEmploymentCandidates(text)).toEqual([
        EmploymentType.INTERNSHIP,
      ]);
    });
  });

  describe('Shared employment alternatives', () => {
    it.each([
      'Повна або неповна зайнятість',
      'Неповна або повна зайнятість',
      'Повна або часткова зайнятість',
      'Часткова або повна зайнятість',
      'Повна чи неповна зайнятість',
      'Повна/неповна зайнятість',
      'Повна / часткова зайнятість',
      'Пропонуємо повну або неповну зайнятість',
      'На умовах повної або часткової зайнятості',
      'Повний або неповний робочий день',
      'Неповний або повний робочий день',
      'Повний/неповний робочий день',
      'Повний чи неповний робочий день',
    ])('recognizes both types in "%s"', (text) => {
      expect(extractUkrainianEmploymentCandidates(text)).toEqual([
        EmploymentType.FULL_TIME,
        EmploymentType.PART_TIME,
      ]);
    });
  });

  describe('Multiple candidates', () => {
    it.each([
      [
        'Повна зайнятість або неповна зайнятість',
        [EmploymentType.FULL_TIME, EmploymentType.PART_TIME],
      ],
      [
        'Повний робочий день або неповний робочий день',
        [EmploymentType.FULL_TIME, EmploymentType.PART_TIME],
      ],
      [
        'Контрактна робота з повною зайнятістю',
        [EmploymentType.FULL_TIME, EmploymentType.CONTRACT],
      ],
      [
        'Стажування з повною зайнятістю',
        [EmploymentType.FULL_TIME, EmploymentType.INTERNSHIP],
      ],
      [
        'Стажування з частковою зайнятістю',
        [EmploymentType.PART_TIME, EmploymentType.INTERNSHIP],
      ],
    ])('recognizes multiple types in "%s"', (text, expected) => {
      expect(extractUkrainianEmploymentCandidates(text)).toEqual(expected);
    });
  });

  describe('Deduplication', () => {
    it.each([
      ['Повна зайнятість. Повний робочий день.', EmploymentType.FULL_TIME],
      ['Часткова зайнятість. Неповний робочий день.', EmploymentType.PART_TIME],
      ['Контрактна робота. Контрактна зайнятість.', EmploymentType.CONTRACT],
      ['Стажування. Оплачуване стажування.', EmploymentType.INTERNSHIP],
    ])('deduplicates "%s"', (text, expected) => {
      expect(extractUkrainianEmploymentCandidates(text)).toEqual([expected]);
    });
  });

  describe('Unrecognized employment types', () => {
    it.each([
      '',
      'Віддалена робота',
      'Дистанційна робота',
      'Гібридний формат роботи',
      'Робота в офісі',
      'Гнучкий графік роботи',
      '20 годин на тиждень',
      '40 годин на тиждень',
      'Співпраця через ФОП',
      'Офіційне працевлаштування',
      'Постійна робота',
      'Тимчасова робота',
      'Досвід роботи зі смартконтрактами',
      'Розробка смарт-контрактів',
      'Повна відповідальність за результат',
      'Часткова компенсація витрат',
      'Молодший розробник',
      'Стажер',
      'Full-time position',
      'Part-time role',
      'Paid internship',
    ])('ignores "%s"', (text) => {
      expect(extractUkrainianEmploymentCandidates(text)).toEqual([]);
    });
  });

  describe('Context-independent extraction', () => {
    it.each([
      ['Досвід проходження стажування', EmploymentType.INTERNSHIP],
      ['Попереднє стажування', EmploymentType.INTERNSHIP],
      ['Релевантне стажування', EmploymentType.INTERNSHIP],
      ['Це не стажування', EmploymentType.INTERNSHIP],
      ['Можливість переходу на повну зайнятість', EmploymentType.FULL_TIME],
      ['Досвід роботи на повну зайнятість', EmploymentType.FULL_TIME],
    ])('extracts a candidate from "%s"', (text, expected) => {
      expect(extractUkrainianEmploymentCandidates(text)).toEqual([expected]);
    });
  });
});
