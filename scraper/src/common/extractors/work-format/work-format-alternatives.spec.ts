import { describe, expect, it } from 'vitest';

import { WorkFormat } from '../../enums/job.enums.js';

import {
  extractAlternativeWorkFormats,
  resolveAlternativeWorkFormat,
} from './work-format-alternatives.js';

describe('Work format alternatives', () => {
  describe('Remote alternatives', () => {
    it.each([
      'Remote or office',
      'Remote / office',
      'Remote | office',
      'Office or remote',
      'Remote or hybrid',
      'Hybrid or remote',
      'Remote / hybrid / office',
      'Office | hybrid | remote',
      'Remote or on-site',
      'Remote work format | Office-based work',
      'Remote work or office-based work',
      'Remote position or on-site position',
      'Fully remote or hybrid work',
      'Office-based work or remote work',
      'Remote або робота в офісі',
      'Remote або офіс',
      'Remote / офіс',
      'Remote | офіс',
      'Віддалено or office',
      'Віддалено / office',
      'Віддалено або hybrid',
      'Hybrid або віддалено',
      'Office або дистанційно',
      'Робота в офісі або remote',
      'Віддалена або офісна робота',
      'Офісна або віддалена робота',
      'Віддалена або гібридна робота',
      'Дистанційна або офісна робота',
      'Віддалений або офісний формат роботи',
      'Віддалена робота або робота в офісі',
      'Робота в офісі або віддалена робота',
    ])('resolves REMOTE from "%s"', (text) => {
      expect(resolveAlternativeWorkFormat(text)).toBe(WorkFormat.REMOTE);
    });
  });

  describe('Hybrid alternatives', () => {
    it.each([
      'Hybrid or office',
      'Office or hybrid',
      'Hybrid / on-site',
      'Hybrid або офіс',
      'Гібридно or office',
      'Office / гібридно',
      'Гібридно або on-site',
      'Hybrid work or office-based work',
      'Hybrid position or on-site position',
      'Гібридна або офісна робота',
      'Офісна або гібридна робота',
      'Гібридний або офісний формат роботи',
    ])('resolves HYBRID from "%s"', (text) => {
      expect(resolveAlternativeWorkFormat(text)).toBe(WorkFormat.HYBRID);
    });
  });

  describe('Invalid alternatives', () => {
    it.each([
      '',
      'Remote',
      'Office',
      'Hybrid',
      'Fully remote',
      'Remote or remote',
      'Remote or remote work',
      'Remote work. Office-based position.',
      'Remote work. Hybrid work.',
      'React or Angular',
      'React / TypeScript',
      'Remote Desktop or Microsoft Office',
      'Remote access or office network',
      'Hybrid cloud or remote server',
      'Experience working remotely or in an office',
      'Віддалений сервер або офісна мережа',
      'Гібридна архітектура або віддалений доступ',
      'Досвід віддаленої або офісної роботи',
      'Remote work or React',
      'Office or TypeScript',
      'Hybrid or flexible working hours',
      'Remote or',
      '/ Remote',
      'Remote /',
      'Remote // office',
      'Remote work is not available or office',
    ])('rejects "%s"', (text) => {
      expect(resolveAlternativeWorkFormat(text)).toBe(undefined);
    });
  });

  describe('Candidate extraction', () => {
    it('extracts remote and office', () => {
      expect(extractAlternativeWorkFormats('Remote or office')).toEqual([
        WorkFormat.REMOTE,
        WorkFormat.OFFICE,
      ]);
    });

    it('extracts all three formats', () => {
      expect(extractAlternativeWorkFormats('Remote / hybrid / office')).toEqual(
        [WorkFormat.REMOTE, WorkFormat.HYBRID, WorkFormat.OFFICE],
      );
    });

    it('deduplicates repeated formats', () => {
      expect(extractAlternativeWorkFormats('Remote / office / remote')).toEqual(
        [WorkFormat.REMOTE, WorkFormat.OFFICE],
      );
    });

    it('rejects a single unique format', () => {
      expect(extractAlternativeWorkFormats('Remote / remote')).toEqual([]);
    });
  });

  describe('Normalization', () => {
    it.each([
      'REMOTE OR OFFICE',
      '  Remote or office  ',
      'Remote   or   office',
      'Remote/office',
      'Remote|office',
      'Remote or office.',
      '• Remote or office',
      'Remote or office;',
    ])('normalizes "%s"', (text) => {
      expect(resolveAlternativeWorkFormat(text)).toBe(WorkFormat.REMOTE);
    });
  });

  describe('Extended home location alternatives', () => {
    describe('Valid alternatives', () => {
      it.each([
        'Можна працювати в офісі або вдома',
        'Можна працювати в офісі або удома',
        'Можеш працювати вдома або в офісі',
        'Робота вдома або в офісі',
        'Робота в офісі або вдома',
        'Робота з офісу або вдома',
        'Працювати з офісу або удома',
        'В офісі або вдома',
        'Вдома або в офісі',
        'Офіс чи вдома',
        'Вдома / офіс',
        'Офіс | удома',
        'Гібридно або вдома',
        'Вдома або гібридно',
        'Офіс / гібридно / вдома',
        'Office або вдома',
        'Hybrid або удома',
      ])('prefers REMOTE from "%s"', (text) => {
        expect(resolveAlternativeWorkFormat(text)).toBe(WorkFormat.REMOTE);
      });
    });

    describe('Invalid alternatives', () => {
      it.each([
        'Вдома',
        'Удома',
        'Вдома або удома',
        'Компʼютер вдома',
        'Обладнання вдома або в офісі',
        'Інтернет вдома або в офісі',
        'Домашня мережа або офісна мережа',
        'Досвід роботи вдома або в офісі',
        'Досвід роботи в офісі або вдома',
        'Remote Desktop або вдома',
        'Microsoft Office або вдома',
        'Гібридна архітектура або вдома',
      ])('ignores invalid alternatives "%s"', (text) => {
        expect(resolveAlternativeWorkFormat(text)).toBeUndefined();
      });
    });
  });
});
