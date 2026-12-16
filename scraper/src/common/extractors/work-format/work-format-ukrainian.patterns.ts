import { WorkFormat } from '../../enums/job.enums.js';

/** Group workplace expressions by their canonical arrangement. */
interface WorkFormatPattern {
  type: WorkFormat;
  patterns: RegExp[];
}

const LEFT_BOUNDARY = String.raw`(?<![\p{L}\p{N}_])`;
const RIGHT_BOUNDARY = String.raw`(?![\p{L}\p{N}_])`;

const REMOTE_ADJECTIVE = String.raw`(?:віддален|дистанційн)`;

const HYBRID_ADJECTIVE = String.raw`гібридн`;

const OFFICE_ADJECTIVE = String.raw`офісн`;

const FEMININE_ENDING = String.raw`(?:а|у|ої|ою|ій)`;

const MASCULINE_ENDING = String.raw`(?:ий|ого|ому|им)`;

const WORK = String.raw`робот(?:а|у|и|ою|і)`;

const EMPLOYMENT = String.raw`зайнят(?:ість|ості|істю)`;

const FORMAT = String.raw`формат(?:у|ом|і)?`;

const MODE = String.raw`режим(?:у|ом|і)?`;

const REMOTE_ADVERB = String.raw`(?:віддалено|дистанційно)`;

const OFFICE_LOCATION = String.raw`(?:в|у)\s+офісі`;

const FROM_HOME = String.raw`(?:з|із|зі)\s+дому`;

/** Constrain a Ukrainian phrase to complete Unicode words. */
function bounded(pattern: string): RegExp {
  return new RegExp(`${LEFT_BOUNDARY}(?:${pattern})${RIGHT_BOUNDARY}`, 'iu');
}

/** Ukrainian workplace labels and descriptions of work arrangements. */
export const UKRAINIAN_WORK_FORMAT_PATTERNS: WorkFormatPattern[] = [
  {
    type: WorkFormat.REMOTE,
    patterns: [
      bounded(REMOTE_ADVERB),

      bounded(
        `${REMOTE_ADJECTIVE}${FEMININE_ENDING}\\s+(?:${WORK}|${EMPLOYMENT})`,
      ),

      bounded(
        `${REMOTE_ADJECTIVE}${MASCULINE_ENDING}\\s+(?:${FORMAT}|${MODE})`,
      ),

      bounded(`(?:${WORK}|працювати|працюємо|працюєте)\\s+${FROM_HOME}`),

      bounded(`(?:повністю|тільки|лише|виключно)\\s+${FROM_HOME}`),

      new RegExp(`^${FROM_HOME}$`, 'iu'),

      /(?<!\p{L})робот(?:а|у|и|ою|і)\s+(?:вдома|удома)(?!\p{L})/iu,

      /(?<!\p{L})працю(?:вати|ємо|єте|єш|ють|ю|є)\s+(?:вдома|удома)(?!\p{L})/iu,

      /(?<!\p{L})(?:тільки|лише|виключно|повністю)\s+(?:вдома|удома)(?!\p{L})/iu,

      /(?<!\p{L})(?:формат|режим)\s+роботи\s*[:-]\s*(?:віддалений|дистанційний)(?!\p{L})$/iu,
    ],
  },
  {
    type: WorkFormat.HYBRID,
    patterns: [
      bounded('гібридно'),

      bounded(`${HYBRID_ADJECTIVE}${FEMININE_ENDING}\\s+${WORK}`),

      bounded(
        `${HYBRID_ADJECTIVE}${MASCULINE_ENDING}\\s+(?:${FORMAT}|${MODE}|графік(?:а|у|ом)?)`,
      ),

      bounded(`${HYBRID_ADJECTIVE}${FEMININE_ENDING}\\s+модел(?:ь|і|лю|люю)`),

      /^гібрид$/iu,
    ],
  },
  {
    type: WorkFormat.OFFICE,
    patterns: [
      bounded(`${OFFICE_ADJECTIVE}${FEMININE_ENDING}\\s+${WORK}`),

      bounded(
        `${OFFICE_ADJECTIVE}${MASCULINE_ENDING}\\s+(?:${FORMAT}|${MODE})`,
      ),

      bounded(`(?:${WORK}|працювати|працюємо|працюєте)\\s+${OFFICE_LOCATION}`),

      bounded(`(?:тільки|лише|виключно)\\s+(?:(?:в|у)\\s+)?офіс(?:і)?`),

      new RegExp(`^(?:офіс|${OFFICE_LOCATION})$`, 'iu'),

      bounded(
        `(?:формат|режим)\\s+(?:роботи\\s*)?:\\s*(?:офіс|${OFFICE_LOCATION})`,
      ),

      /(?<!\p{L})робот(?:а|у|и|ою|і)\s+(?:з|із|зі)\s+офісу(?!\p{L})/iu,

      /(?<!\p{L})працю(?:вати|ємо|єте|єш|ють)\s+(?:з|із|зі)\s+офісу(?!\p{L})/iu,
    ],
  },
];

const DAYS = String.raw`[1-9]\d*\s+д(?:ень|ні|нів)`;

const OFFICE_DAYS = `${DAYS}\\s+${OFFICE_LOCATION}`;

const REMOTE_DAYS = `${DAYS}\\s+(?:${REMOTE_ADVERB}|${FROM_HOME})`;

/** Ukrainian schedules combining office and remote work. */
export const UKRAINIAN_HYBRID_SCHEDULE_PATTERNS: RegExp[] = [
  bounded(`${OFFICE_DAYS}[^.!?;\\n]{0,80}${REMOTE_DAYS}`),

  bounded(`${REMOTE_DAYS}[^.!?;\\n]{0,80}${OFFICE_DAYS}`),

  bounded(
    `частин(?:а|у)\\s+(?:робочого\\s+)?часу\\s+${OFFICE_LOCATION}[^.!?;\\n]{0,80}частин(?:а|у)\\s+(?:робочого\\s+)?часу\\s+(?:${REMOTE_ADVERB}|${FROM_HOME})`,
  ),

  bounded(
    `частин(?:а|у)\\s+(?:робочого\\s+)?часу\\s+(?:${REMOTE_ADVERB}|${FROM_HOME})[^.!?;\\n]{0,80}частин(?:а|у)\\s+(?:робочого\\s+)?часу\\s+${OFFICE_LOCATION}`,
  ),
];

const FORMAT_TOKEN = String.raw`(?:віддалено|дистанційно|гібридно|гібрид|офіс|(?:в|у)\s+офісі|(?:з|із|зі)\s+дому)`;

const ALTERNATIVE_SEPARATOR = String.raw`\s*(?:або|чи|\/|\|)\s*`;

/** Match coordinated Ukrainian workplace options. */
export const UKRAINIAN_WORK_FORMAT_ALTERNATIVE_PATTERN = new RegExp(
  `${LEFT_BOUNDARY}${FORMAT_TOKEN}(?:${ALTERNATIVE_SEPARATOR}${FORMAT_TOKEN})+${RIGHT_BOUNDARY}`,
  'giu',
);

/** Separate alternatives while preserving multiword labels. */
export const UKRAINIAN_WORK_FORMAT_ALTERNATIVE_SEPARATOR =
  /\s*(?:або|чи|\/|\|)\s*/iu;
