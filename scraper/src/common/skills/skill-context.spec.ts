import { describe, expect, it } from 'vitest';
import { isValidSkillContext } from './skill-context.js';

describe('isValidSkillContext', () => {
  describe('Unambiguous technologies', () => {
    it.each([
      'TypeScript',
      'JavaScript',
      'Node.js',
      'NestJS',
      'PostgreSQL',
      'Docker',
      'Prisma',
      'Solidity',
    ])('accepts unambiguous technology %s', (skill) => {
      const text = `Experience with ${skill}`;

      expect(isValidSkillContext(skill, skill, text.indexOf(skill), text)).toBe(
        true,
      );
    });
  });

  describe('Explicit aliases', () => {
    it.each([
      ['Go', 'Golang'],
      ['React', 'React.js'],
      ['React', 'ReactJS'],
      ['React', 'React JS'],
      ['Express', 'Express.js'],
      ['Express', 'ExpressJS'],
      ['Express', 'Express JS'],
      ['REST API', 'REST API'],
      ['REST API', 'REST APIs'],
      ['REST API', 'RESTful'],
      ['REST API', 'RESTful API'],
    ])('accepts explicit alias %s: %s', (skill, match) => {
      expect(isValidSkillContext(skill, match, 0, match)).toBe(true);
    });
  });

  describe('Invalid context after the match', () => {
    it.each([
      ['Go', 'Go', 'Go to the office'],
      ['React', 'React', 'React to feedback'],
      ['React', 'React', 'React very quickly to changes'],
      ['Express', 'Express', 'Express your opinion'],
      ['REST API', 'rest', 'rest of the team'],
      ['Swift', 'Swift', 'Swift response'],
      ['Cursor', 'Cursor', 'Cursor position'],
      ['The Graph', 'The graph', 'The graph shows results'],
      ['Rust', 'Rust', 'Rust and corrosion'],
    ])('rejects invalid context for %s in "%s" — %s', (skill, match, text) => {
      expect(isValidSkillContext(skill, match, 0, text)).toBe(false);
    });
  });

  describe('Invalid context before the match', () => {
    it.each([
      ['REST API', 'rest', 'Get some rest'],
      ['REST API', 'rest', 'Take a rest'],
      ['REST API', 'rest', 'A place to rest'],
      ['Cursor', 'Cursor', 'Move the Cursor'],
      ['Cursor', 'Cursor', 'Mouse Cursor'],
      ['The Graph', 'the graph', 'Look at the graph'],
      ['The Graph', 'the graph', 'Analyze the graph'],
      ['Rust', 'rust', 'Protection against rust'],
      ['Rust', 'rust', 'Resistance to rust'],
      ['Rust', 'rust', 'Remove rust'],
    ])('rejects invalid context for %s in "%s" — %s', (skill, match, text) => {
      expect(isValidSkillContext(skill, match, text.indexOf(match), text)).toBe(
        false,
      );
    });
  });

  describe('Valid technical context', () => {
    it.each([
      ['Go', 'Go', 'Experience with Go'],
      ['React', 'React', 'React developer'],
      ['Express', 'Express', 'Express framework'],
      ['REST API', 'REST', 'Knowledge of REST'],
      ['Swift', 'Swift', 'Swift programming'],
      ['Cursor', 'Cursor', 'Cursor AI'],
      ['The Graph', 'The Graph', 'The Graph protocol'],
      ['Rust', 'Rust', 'Rust developer'],
    ])(
      'accepts technical context for %s in "%s" — %s',
      (skill, match, text) => {
        expect(
          isValidSkillContext(skill, match, text.indexOf(match), text),
        ).toBe(true);
      },
    );
  });

  describe('Independent matches', () => {
    it.each([
      ['Go', 'Go', 'Go to the office. Experience with Go.'],
      ['React', 'React', 'React to feedback. Experience with React.'],
      ['Express', 'Express', 'Express your ideas. Experience with Express.'],
      ['REST API', 'REST', 'REST assured. Experience with REST.'],
      ['Swift', 'Swift', 'Swift response. Experience with Swift.'],
      ['Cursor', 'Cursor', 'Move the Cursor. Experience with Cursor.'],
      ['The Graph', 'The Graph', 'The Graph shows results. We use The Graph.'],
      ['Rust', 'Rust', 'Rust and corrosion. Experience with Rust.'],
    ])(
      'validates each occurrence of %s independently',
      (skill, match, text) => {
        const firstIndex = text.indexOf(match);
        const lastIndex = text.lastIndexOf(match);

        expect(isValidSkillContext(skill, match, firstIndex, text)).toBe(false);

        expect(isValidSkillContext(skill, match, lastIndex, text)).toBe(true);
      },
    );
  });

  describe('React adverb context', () => {
    it.each([
      'React very quickly to changes',
      'React quite effectively to feedback',
      'React rather slowly to requests',
      'React too slowly to problems',
      'React so quickly to changes',
      'React really effectively to criticism',
      'React very appropriately to feedback',
      'React quickly and effectively to changes',
    ])('rejects non-technical context in "%s"', (text) => {
      expect(isValidSkillContext('React', 'React', 0, text)).toBe(false);
    });

    it.each([
      'React components to render data',
      'React hooks to manage state',
      'React applications to solve business problems',
      'React libraries to build interfaces',
      'React framework',
      'React developer',
      'React and TypeScript',
      'React, Node.js, PostgreSQL',
    ])('preserves technical context in "%s"', (text) => {
      expect(isValidSkillContext('React', 'React', 0, text)).toBe(true);
    });
  });

  describe('Ambiguous technologies - Group 2', () => {
    describe('Invalid context', () => {
      it.each([
        ['Angular', 'Angular', 'Angular velocity'],
        ['Angular', 'Angular', 'Angular acceleration'],

        ['Foundry', 'foundry', 'Metal foundry'],
        ['Foundry', 'Foundry', 'Palantir Foundry'],

        ['Hardhat', 'hardhat', 'Wear a hardhat'],
        ['Hardhat', 'Hardhat', 'Hardhat safety equipment'],

        ['Drizzle', 'drizzle', 'Light drizzle'],
        ['Drizzle', 'Drizzle', 'Drizzle with olive oil'],

        ['Ethers.js', 'ethers', 'Chemical ethers'],
        ['Ethers.js', 'Ethers', 'Ethers as solvents'],

        ['Solidity', 'solidity', 'Structural solidity'],
        ['Solidity', 'Solidity', 'Solidity of the foundation'],

        ['Docker', 'docker', 'Experienced docker at the port'],
        ['Docker', 'Docker', 'Docker unloading cargo'],
      ])('rejects %s in "%s" — %s', (skill, match, text) => {
        expect(
          isValidSkillContext(skill, match, text.indexOf(match), text),
        ).toBe(false);
      });
    });

    describe('Valid technical context', () => {
      it.each([
        ['Angular', 'Angular', 'Angular developer'],
        ['Angular', 'Angular', 'Angular components'],

        ['Foundry', 'Foundry', 'Foundry test suite'],
        ['Foundry', 'Foundry', 'Foundry production deployment'],

        ['Hardhat', 'Hardhat', 'Hardhat configuration'],
        ['Hardhat', 'Hardhat', 'Hardhat network'],

        ['Drizzle', 'Drizzle ORM', 'Experience with Drizzle ORM'],
        ['Drizzle', 'Drizzle', 'Drizzle with PostgreSQL'],

        ['Ethers.js', 'Ethers.js', 'Ethers.js library'],
        ['Ethers.js', 'EthersJS', 'Experience with EthersJS'],

        ['Solidity', 'Solidity', 'Solidity compiler'],
        ['Solidity', 'Solidity', 'Solidity and Foundry'],

        ['Docker', 'Docker', 'Docker listening on port 3000'],
        ['Docker', 'Docker', 'Docker at port 8080'],
      ])('accepts %s in "%s" — %s', (skill, match, text) => {
        expect(
          isValidSkillContext(skill, match, text.indexOf(match), text),
        ).toBe(true);
      });
    });
  });
});
