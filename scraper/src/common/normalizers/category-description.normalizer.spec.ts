import { describe, expect, it } from 'vitest';

import { JobCategory } from '../enums/job.enums.js';

import { normalizeCategoryFromDescription } from './category-description.normalizer.js';

describe('normalizeCategoryFromDescription', () => {
  describe('Explicit fullstack scope', () => {
    it.each([
      'In this role, you will work across both frontend and backend.',

      'In this role, you will build enterprise applications, contributing across both frontend and backend.',

      [
        'What you will do',
        'Work across backend, frontend, databases, and API integrations according to product priorities.',
      ].join('\n'),

      [
        'Responsibilities:',
        'Develop and maintain enterprise applications, delivering functionality across both frontend and backend.',
      ].join('\n'),

      [
        'Responsibilities',
        'Develop backend services and cloud-based applications',
        'Work with frontend technologies such as JavaScript, React and Angular',
      ].join('\n'),

      [
        'Your responsibilities:',
        'Build backend services',
        'Build frontend interfaces',
      ].join('\n'),

      [
        "What you'll do:",
        '- Develop back-end services',
        '- Implement front-end components',
      ].join('\n'),
    ])('recognizes fullstack scope in "%s"', (description) => {
      expect(normalizeCategoryFromDescription(description)).toBe(
        JobCategory.FULLSTACK,
      );
    });
  });

  describe('False positive protection', () => {
    it.each([
      '',

      'React, Node.js, TypeScript, PostgreSQL',

      ['Tech stack:', 'Frontend: React', 'Backend: Node.js'].join('\n'),

      [
        'Requirements:',
        'Experience working across both frontend and backend.',
      ].join('\n'),

      ['About us:', 'We work across both frontend and backend.'].join('\n'),

      ['Nice to have:', 'Previous experience as a Fullstack Developer.'].join(
        '\n',
      ),

      [
        'Responsibilities:',
        'Develop backend services',
        'Requirements:',
        'Experience with frontend technologies',
      ].join('\n'),

      ['Responsibilities:', 'Develop backend services'].join('\n'),

      ['Responsibilities:', 'Build frontend components'].join('\n'),

      [
        'Responsibilities:',
        'Collaborate with frontend and backend developers',
      ].join('\n'),
    ])('does not infer category from "%s"', (description) => {
      expect(normalizeCategoryFromDescription(description)).toBeUndefined();
    });
  });

  describe('Jobico category audit regressions', () => {
    describe('Explicit backend roles', () => {
      it.each([
        'We are looking for a Senior Backend Software Engineer to help build and scale a modern cloud-native SaaS platform.',

        [
          'About Softlab360',
          'We build production-grade platforms.',
          'Role',
          'We are looking for a Senior Java Developer. As a Senior Backend Developer, you will design scalable systems.',
        ].join('\n'),

        [
          'About us',
          'We develop SaaS platforms.',
          'Job Summary',
          'As a Ruby on Rails Developer, you’ll focus on backend development and build AI-powered features.',
        ].join('\n'),

        [
          'Key Responsibilities:',
          'Build features in an AI-first workflow.',
          'Design and evolve backend services and the overall platform architecture.',
          'Requirements:',
          '4+ years of commercial backend development experience',
        ].join('\n'),
      ])('recognizes BACKEND in "%s"', (description) => {
        expect(normalizeCategoryFromDescription(description)).toBe(
          JobCategory.BACKEND,
        );
      });
    });

    describe('Explicit Ukrainian fullstack scope', () => {
      it.each([
        [
          'Твій вплив ми бачимо у:',
          'Розробці та підтримці фічей end-to-end (frontend + backend) з фокусом на user impact',
        ].join('\n'),

        [
          'Responsibilities:',
          'Реалізація функціоналу end-to-end (backend + frontend)',
        ].join('\n'),
      ])('recognizes FULLSTACK in "%s"', (description) => {
        expect(normalizeCategoryFromDescription(description)).toBe(
          JobCategory.FULLSTACK,
        );
      });
    });

    describe('False positive protection', () => {
      it.each([
        [
          'Requirements:',
          '3-6 years of commercial experience developing Python backend',
          'Strong experience with Django.',
          'Good understanding of REST API and backend architecture.',
        ].join('\n'),

        ['About us:', 'We are looking for a Senior Backend Developer'].join(
          '\n',
        ),

        [
          'Nice to have:',
          'As a Backend Developer, you will work with APIs.',
        ].join('\n'),

        [
          'Responsibilities:',
          'Evaluate AI-generated code.',
          'Identify bugs and architectural issues.',
          'Requirements:',
          'Experience with backend development.',
        ].join('\n'),

        [
          'Requirements:',
          'Розробка фічей end-to-end (frontend + backend)',
        ].join('\n'),

        'Our platform includes backend services and frontend applications.',
      ])('does not infer category from "%s"', (description) => {
        expect(normalizeCategoryFromDescription(description)).toBeUndefined();
      });
    });
  });
});
