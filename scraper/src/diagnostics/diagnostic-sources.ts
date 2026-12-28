/** Providers with a supported diagnostic adapter. */
export const DIAGNOSTIC_SOURCES = [
  'djinni',
  'dou',
  'jobico',
  'robota_ua',
  'ashby_web3',
  'lever_web3',
  'careers',
  'web3_career',
  'find_web3',
] as const;

/** Lowercase provider identifier accepted by the diagnostics CLI. */
export type DiagnosticSource = (typeof DIAGNOSTIC_SOURCES)[number];

const DEFAULT_SOURCES: readonly DiagnosticSource[] = ['djinni', 'dou'];

/**
 * Default to Djinni and DOU, reject unsupported names and preserve first occurrence
 * order.
 */
export function selectDiagnosticSources(
  args: readonly string[],
): DiagnosticSource[] {
  if (args.length === 0) {
    return [...DEFAULT_SOURCES];
  }

  const selected = new Set<DiagnosticSource>();

  for (const arg of args) {
    const value = arg.trim().toLowerCase();

    const source = DIAGNOSTIC_SOURCES.find((item) => item === value);

    if (source === undefined) {
      throw new Error(
        `Unsupported diagnostic source: "${arg}". ` +
          `Supported sources: ${DIAGNOSTIC_SOURCES.join(', ')}`,
      );
    }

    selected.add(source);
  }

  return [...selected];
}
