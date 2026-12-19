import { JobSource } from '../common/enums/job.enums.js';

/** Parsed CLI mode with optional source overrides for one-shot execution. */
export type ScraperCommand =
  | {
      readonly mode: 'PLAN' | 'WATCH' | 'FALLBACK';
    }
  | {
      readonly mode: 'ONCE';
      readonly sources: readonly JobSource[];
    }
  | {
      readonly mode: 'SCHEDULE';
    };

/**
 * Default to a network-free plan and reject unsupported commands, sources and extra
 * arguments.
 */
export function parseScraperCommand(args: readonly string[]): ScraperCommand {
  const [command = 'plan', ...rest] = args;

  switch (command) {
    case 'plan': {
      if (rest.length > 0) {
        throw new Error('The plan command does not accept arguments');
      }

      return {
        mode: 'PLAN',
      };
    }

    case 'watch':
    case 'fallback': {
      if (rest.length)
        throw new Error('Scheduled ticks do not accept arguments');
      return { mode: command === 'watch' ? 'WATCH' : 'FALLBACK' };
    }

    case 'schedule': {
      if (rest.length > 0) {
        throw new Error('The schedule command does not accept arguments');
      }

      return {
        mode: 'SCHEDULE',
      };
    }

    case 'once': {
      const sources = new Set<JobSource>();

      for (const token of rest) {
        const normalized = token.trim().toUpperCase();

        const source = Object.values(JobSource).find(
          (value) => value === normalized,
        );

        if (source === undefined) {
          throw new Error(`Unknown job source: "${token}"`);
        }

        sources.add(source);
      }

      return {
        mode: 'ONCE',
        sources: [...sources],
      };
    }

    default:
      throw new Error(
        `Unknown scraper command: "${command}". ` +
          'Expected plan, once, watch, fallback or schedule.',
      );
  }
}
