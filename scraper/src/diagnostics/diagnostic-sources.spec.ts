import { describe, expect, it } from 'vitest';

import { selectDiagnosticSources } from './diagnostic-sources.js';

describe('selectDiagnosticSources', () => {
  it('preserves legacy default sources', () => {
    expect(selectDiagnosticSources([])).toEqual(['djinni', 'dou']);
  });

  it('selects a single explicit source', () => {
    expect(selectDiagnosticSources(['jobico'])).toEqual(['jobico']);
  });

  it('preserves explicitly requested source order', () => {
    expect(selectDiagnosticSources(['jobico', 'djinni', 'dou'])).toEqual([
      'jobico',
      'djinni',
      'dou',
    ]);
  });

  it('normalizes case and whitespace', () => {
    expect(selectDiagnosticSources([' JOBICO ', 'Djinni'])).toEqual([
      'jobico',
      'djinni',
    ]);
  });

  it('deduplicates selected sources', () => {
    expect(
      selectDiagnosticSources(['jobico', 'djinni', 'JOBICO', 'djinni']),
    ).toEqual(['jobico', 'djinni']);
  });

  it('rejects unimplemented sources', () => {
    expect(() => selectDiagnosticSources(['djinni', 'work_ua'])).toThrow(
      'Unsupported diagnostic source',
    );
  });

  it('rejects blank arguments', () => {
    expect(() => selectDiagnosticSources(['   '])).toThrow(
      'Unsupported diagnostic source',
    );
  });
});
