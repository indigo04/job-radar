import { describe, expect, it, beforeEach } from 'vitest';

import { WorkFormat } from '../../enums/job.enums.js';

import { WorkFormatExtractor } from './work-format-extractor.service.js';

describe('WorkFormatExtractor', () => {
  let extractor: WorkFormatExtractor;

  beforeEach(() => {
    extractor = new WorkFormatExtractor();
  });

  describe('Remote work', () => {
    it.each([
      'Fully remote position',
      'Remote work',
      'Working remotely',
      'Work from home',
      'Remote opportunity',
      '100% remote',
      'Remote-first',
      'Віддалена робота',
      'Тільки віддалено',
      'Повністю дистанційно',
      'Дистанційний формат роботи',
      'Робота з дому',
      'Київ, віддалено',
      'Формат роботи: віддалено',
    ])('extracts REMOTE from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });
  });

  describe('Hybrid work', () => {
    it.each([
      'Hybrid work',
      'Hybrid model',
      'Hybrid working model',
      'Hybrid schedule',
      '3 days in office, 2 days remote',
      '2 remote days and 3 office days',
      'Гібридна робота',
      'Гібридний формат роботи',
      'Гібридний графік',
      '3 дні в офісі, 2 дні віддалено',
      'Частину часу в офісі, частину часу віддалено',
    ])('extracts HYBRID from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.HYBRID,
      );
    });
  });

  describe('Office work', () => {
    it.each([
      'Office-based position',
      'On-site work',
      'Work in the office',
      'Office only',
      'Fully on-site',
      'Тільки в офісі',
      'Офісна робота',
      'Офісний формат роботи',
      'Робота в офісі',
      'Формат роботи: офіс',
    ])('extracts OFFICE from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.OFFICE,
      );
    });
  });

  describe('Alternative formats', () => {
    it.each([
      'Remote or office',
      'Office or remote',
      'Remote or hybrid',
      'Remote / hybrid / office',
      'Office | hybrid | remote',
      'Remote or on-site',
      'Віддалено або в офісі',
      'В офісі або віддалено',
      'Віддалено або гібридно',
      'Віддалено / гібридно / офіс',
    ])('prefers REMOTE from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it.each([
      'Hybrid or office',
      'Office or hybrid',
      'Hybrid / on-site',
      'Гібридно або офіс',
      'Офіс або гібридно',
    ])('prefers HYBRID from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.HYBRID,
      );
    });
  });

  describe('Mandatory office visits', () => {
    it.each([
      'Fully remote with mandatory weekly office visits',
      'Remote work with mandatory office visits',
      'Remote work with required monthly office visits',
      'Remote work, office attendance is required',
      'Remote work, but you must visit the office',
      "Віддалена робота з обов'язковим відвідуванням офісу",
      'Віддалено, але потрібно відвідувати офіс',
      'Дистанційно, але необхідно відвідувати офіс',
    ])('extracts HYBRID from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.HYBRID,
      );
    });
  });

  describe('Optional office visits', () => {
    it.each([
      'Fully remote with optional office visits',
      'Remote work. Office attendance is optional.',
      'Remote work. Work in the office if desired.',
      'Віддалена робота. Відвідування офісу за бажанням.',
      "Дистанційна робота. Необов'язкове відвідування офісу.",
      'Віддалено. Робота в офісі за бажанням.',
    ])('preserves REMOTE from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });
  });

  describe('Mixed context', () => {
    it.each([
      ['Not remote, but hybrid', WorkFormat.HYBRID],
      [
        'Office-based position with a possibility of remote work after probation',
        WorkFormat.OFFICE,
      ],
      [
        'Office-based position. Remote work after probation.',
        WorkFormat.OFFICE,
      ],
      [
        'Fully remote, experience with Remote Desktop required',
        WorkFormat.REMOTE,
      ],
      [
        'Fully remote work. Microsoft Office knowledge is required.',
        WorkFormat.REMOTE,
      ],
      ['Віддалена робота, знання Microsoft Office', WorkFormat.REMOTE],
      ['Робота в офісі. Віддалена робота після стажування.', WorkFormat.OFFICE],
    ])('extracts format from "%s"', (description, expected) => {
      expect(extractor.extract('Developer', description)).toBe(expected);
    });
  });

  describe('Description sections', () => {
    it.each([
      ['Requirements:\nExperience working remotely', WorkFormat.UNKNOWN],
      ['Requirements:\nRemote Desktop Protocol', WorkFormat.UNKNOWN],
      ['Requirements:\nWork format: Remote', WorkFormat.REMOTE],
      [
        'Requirements:\nReact and TypeScript\nWhat we offer:\nFully remote',
        WorkFormat.REMOTE,
      ],
      [
        'About us:\nRemote work\nWhat we offer:\nOffice-based position',
        WorkFormat.OFFICE,
      ],
      ['Nice to have:\nRemote work experience', WorkFormat.UNKNOWN],
      ['Responsibilities:\nRemote team management', WorkFormat.UNKNOWN],
      [
        'Вимоги:\nДосвід віддаленої роботи\nМи пропонуємо:\nГібридна робота',
        WorkFormat.HYBRID,
      ],
      [
        'Про компанію:\nРобота в офісі\nУмови роботи:\nВіддалено',
        WorkFormat.REMOTE,
      ],
      ['Вимоги:\nФормат роботи: віддалено', WorkFormat.REMOTE],
    ])('handles section context "%s"', (description, expected) => {
      expect(extractor.extract('Developer', description)).toBe(expected);
    });
  });

  describe('Title and description', () => {
    it.each([
      ['Developer - Fully remote', '', WorkFormat.REMOTE],
      ['Developer - Hybrid position', '', WorkFormat.HYBRID],
      ['Developer - Office-based', '', WorkFormat.OFFICE],
      ['Frontend Developer', 'Fully remote', WorkFormat.REMOTE],
      ['Developer - Fully remote', 'Remote work', WorkFormat.REMOTE],
      ['Developer - Fully remote', 'Office-based position', WorkFormat.UNKNOWN],
    ])(
      'resolves title "%s" and description "%s"',
      (title, description, expected) => {
        expect(extractor.extract(title, description)).toBe(expected);
      },
    );
  });

  describe('False positives and conflicts', () => {
    it.each([
      '',
      'React Developer',
      'Flexible working hours',
      'Full-time position',
      'Remote Desktop Protocol',
      'Remote server administration',
      'Microsoft Office',
      'Hybrid cloud',
      'Experience working remotely',
      'Remote work is not available',
      'Remote work after probation',
      'Remote work. Office-based position.',
      'Remote work. Hybrid work.',
      'Віддалений сервер',
      'Досвід віддаленої роботи',
      'Віддалена робота не передбачена',
      'Гнучкий графік',
      'Комфортний офіс',
      'Київ',
      'Львів',
    ])('returns UNKNOWN for "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.UNKNOWN,
      );
    });
  });

  describe('Mixed-language alternatives', () => {
    it.each([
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
    ])('prefers REMOTE from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it.each([
      'Hybrid або офіс',
      'Гібридно or office',
      'Office / гібридно',
      'Гібридно або on-site',
    ])('prefers HYBRID from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.HYBRID,
      );
    });
  });

  describe('Extended alternative formats', () => {
    it.each([
      'Remote work format | Office-based work',
      'Remote work or office-based work',
      'Remote position or on-site position',
      'Fully remote or hybrid work',
      'Office-based work or remote work',
      'Віддалена або офісна робота',
      'Офісна або віддалена робота',
      'Віддалена або гібридна робота',
      'Дистанційна або офісна робота',
      'Віддалений або офісний формат роботи',
      'Віддалена робота або робота в офісі',
      'Робота в офісі або віддалена робота',
    ])('prefers REMOTE from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it.each([
      'Hybrid work or office-based work',
      'Hybrid position or on-site position',
      'Гібридна або офісна робота',
      'Офісна або гібридна робота',
      'Гібридний або офісний формат роботи',
    ])('prefers HYBRID from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.HYBRID,
      );
    });
  });

  describe('Extended mandatory office attendance', () => {
    it.each([
      'Remote work. Weekly office attendance is required.',
      'Fully remote. Monthly office attendance is required.',
      'Remote work. You must visit the office once a week.',
      'Remote work.\nMandatory weekly office visits.',
      'Fully remote, but you must be in the office once a week.',
      'Віддалено, але раз на тиждень потрібно бути в офісі',
      'Віддалена робота. Потрібно відвідувати офіс.',
      "Віддалена робота.\nОбов'язкове відвідування офісу.",
      'Дистанційно. Необхідно відвідувати офіс.',
      "Віддалено, але обов'язково бути в офісі раз на тиждень",
    ])('extracts HYBRID from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.HYBRID,
      );
    });

    it('combines title and mandatory attendance', () => {
      expect(
        extractor.extract(
          'Developer - Fully remote',
          'Weekly office attendance is required.',
        ),
      ).toBe(WorkFormat.HYBRID);
    });
  });

  describe('Extended optional office attendance', () => {
    it.each([
      'Fully remote. Office visits are not required.',
      'Remote work. Office attendance is not required.',
      'Fully remote with optional office attendance',
      'Remote work, office visits are optional',
      'Remote work. You can visit the office if desired.',
      'Віддалено, офіс за бажанням',
      'Віддалена робота з необов’язковим відвідуванням офісу',
      "Віддалена робота. Відвідування офісу не обов'язкове.",
      "Віддалено. Не потрібно обов'язково відвідувати офіс.",
      'Дистанційно. Можна відвідувати офіс за бажанням.',
    ])('preserves REMOTE from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });
  });

  describe('Extended false positives', () => {
    it.each([
      'Remote Desktop or Microsoft Office',
      'Remote access or office network',
      'Hybrid cloud or remote server',
      'Experience working remotely or in an office',
      'Віддалений сервер або офісна мережа',
      'Гібридна архітектура або віддалений доступ',
      'Досвід віддаленої або офісної роботи',
      'Mandatory office visits',
      'Optional office attendance',
      "Обов'язкове відвідування офісу",
      'Відвідування офісу за бажанням',
      'Remote work is not available. Office location: Kyiv.',
    ])('returns UNKNOWN for "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.UNKNOWN,
      );
    });
  });

  describe('Extended experience context protection', () => {
    it.each([
      'Досвід офісної роботи',
      'Досвід гібридної роботи',
      'Досвід офісної або віддаленої роботи',
      'Досвід дистанційної чи гібридної роботи',
      'Досвід віддаленої та офісної роботи',
      'Досвід віддаленої / офісної роботи',
      'Досвід віддаленої, офісної або гібридної роботи',
      'Попередній досвід віддаленої або офісної роботи',
    ])('returns UNKNOWN for "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.UNKNOWN,
      );
    });

    it.each([
      [
        'Досвід віддаленої або офісної роботи.\nГібридна робота.',
        WorkFormat.HYBRID,
      ],
      ['Досвід гібридної роботи.\nПовністю віддалено.', WorkFormat.REMOTE],
      ['Досвід віддаленої роботи.\nРобота в офісі.', WorkFormat.OFFICE],
      [
        'Вимоги:\nДосвід віддаленої або офісної роботи\nМи пропонуємо:\nВіддалено',
        WorkFormat.REMOTE,
      ],
    ])('preserves actual work format in "%s"', (description, expected) => {
      expect(extractor.extract('Developer', description)).toBe(expected);
    });
  });

  describe('Real vacancy regression cases', () => {
    describe('Extended mixed-language alternatives', () => {
      it.each([
        'remote або робота з офісу в Києві',
        'Remote або робота з офісу',
        'Remote або працювати в офісі',
        'Remote work або робота з офісу',
        'Робота з офісу або remote',
        'Робота в офісі або remote work',
        'Hybrid або робота з офісу',
      ])('recognizes alternative formats: "%s"', (description) => {
        const expected = description.startsWith('Hybrid')
          ? WorkFormat.HYBRID
          : WorkFormat.REMOTE;

        expect(extractor.extract('Developer', description)).toBe(expected);
      });
    });

    describe('Working from home', () => {
      it.each([
        'Можеш працювати вдома',
        'Можна працювати вдома',
        'Можливість працювати вдома',
        'Працювати вдома',
        'Працюємо вдома',
        'Робота вдома',
        'Повністю працювати вдома',
        'Можеш працювати вдома або в офісі',
        'Можна працювати в офісі або вдома',
        'Робота вдома або в офісі',
        'Можеш працювати вдома, в офісі на Подолі чи у Львові',
        'Формат роботи на твій вибір. Можеш працювати вдома, в офісі на київському Подолі чи у Львові.',
      ])('recognizes remote work: "%s"', (description) => {
        expect(extractor.extract('Developer', description)).toBe(
          WorkFormat.REMOTE,
        );
      });
    });

    describe('False positive protection', () => {
      it.each([
        'Сучасний комфортний офіс',
        'Комфортний офіс у Києві',
        'Наш офіс знаходиться у Львові',
        'Досвід роботи вдома',
        'Досвід роботи вдома або в офісі',
        'Робота з домашніми пристроями',
        'Можливість працювати вдома після стажування',
        'Працювати вдома не дозволяється',
        'Remote Desktop або офісна мережа',
        'Remote access або робота з офісною мережею',
      ])('does not infer work format from "%s"', (description) => {
        expect(extractor.extract('Developer', description)).toBe(
          WorkFormat.UNKNOWN,
        );
      });
    });
  });

  describe('Home work context regression', () => {
    it.each([
      ['Досвід роботи вдома.\nГібридна робота.', WorkFormat.HYBRID],
      ['Досвід роботи з офісу.\nПовністю віддалено.', WorkFormat.REMOTE],
      ['Досвід роботи вдома або в офісі.\nРобота в офісі.', WorkFormat.OFFICE],
      [
        'Робота в офісі.\nМожливість працювати вдома після стажування.',
        WorkFormat.OFFICE,
      ],
      ['Працювати вдома не дозволяється.\nГібридна робота.', WorkFormat.HYBRID],
      [
        'Вимоги:\nДосвід роботи вдома\nМи пропонуємо:\nРобота з офісу',
        WorkFormat.OFFICE,
      ],
    ])('preserves actual format in "%s"', (description, expected) => {
      expect(extractor.extract('Developer', description)).toBe(expected);
    });
  });

  describe('Extended home location alternatives', () => {
    it.each([
      'Можна працювати в офісі або удома',
      'Робота в офісі або вдома',
      'Робота з офісу або вдома',
      'Працювати з офісу або удома',
      'В офісі або вдома',
      'Вдома або в офісі',
      'Офіс чи вдома',
      'Вдома / офіс',
      'Офіс | удома',
      'Гібридно або вдома',
      'Офіс / гібридно / вдома',
      'Office або вдома',
    ])('recognizes REMOTE from "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it.each([
      'Вдома',
      'Удома',
      'Вдома або удома',
      'Компʼютер вдома',
      'Обладнання вдома або в офісі',
      'Інтернет вдома або в офісі',
      'Досвід роботи вдома або в офісі',
      'Досвід роботи в офісі або вдома',
      'Remote Desktop або вдома',
      'Microsoft Office або вдома',
      'Гібридна архітектура або вдома',
    ])('preserves UNKNOWN for "%s"', (description) => {
      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.UNKNOWN,
      );
    });
  });

  describe('Real vacancy section detection regression', () => {
    const workFormatText =
      'Формат роботи на твій вибір. ' +
      'Можеш працювати вдома, в офісі на київському Подолі ' +
      'чи у Львові (генератори, укриття, обіди, снеки — ' +
      'all inclusive), або ж за кордоном — маємо кілька ' +
      'офісів і там.';

    it('recognizes the original work format paragraph', () => {
      expect(extractor.extract('Developer', workFormatText)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it('recognizes work format after a known offer heading', () => {
      const description = [
        'Буде плюсом:',
        'Досвід роботи з React Native.',
        'Ми пропонуємо:',
        workFormatText,
      ].join('\n');

      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it('recognizes work format after an extended offer heading', () => {
      const description = [
        'Буде плюсом:',
        'Досвід роботи з React Native.',
        'Що отримаєш від нас:',
        workFormatText,
      ].join('\n');

      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it('recognizes a simple remote format after an extended offer heading', () => {
      const description = [
        'Буде плюсом:',
        'Досвід роботи з React Native.',
        'Що отримаєш від нас:',
        'Повністю віддалено.',
      ].join('\n');

      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it('does not extract work format from optional requirements', () => {
      const description = [
        'Буде плюсом:',
        'Досвід роботи з React Native.',
        'Повністю віддалено.',
      ].join('\n');

      expect(extractor.extract('Developer', description)).toBe(
        WorkFormat.UNKNOWN,
      );
    });
  });

  describe('Explicit office and remote alternatives', () => {
    const extractor = new WorkFormatExtractor();

    it.each([
      'Гібридний формат роботи (ремоут або офіс);',
      'Гібридний формат роботи (офіс або ремоут)',
      'Hybrid work format (remote or office)',
      'Working from office or remotely;',
      'Working from the office or remotely',
      'Working remotely or from the office',
      'Modern comfortable office or remote work',
    ])('extracts REMOTE from "%s"', (description) => {
      expect(extractor.extract('', description)).toBe(WorkFormat.REMOTE);
    });

    it('extracts REMOTE from Brainstack-like offer', () => {
      const description = [
        'Щоб працювати комфортно:',
        'Гібридний формат роботи (ремоут або офіс);',
        'Pet-friendly офіс у центрі Києва;',
        'Сніданки та перекуси в офісі;',
        'Сучасна техніка;',
      ].join('\n');

      expect(extractor.extract('Full Stack Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it('extracts REMOTE from TerraForce-like offer', () => {
      const description = [
        'Responsibilities:',
        'Develop new features;',
        'Maintain existing functionality;',
        'What we offer:',
        'Competitive salary;',
        'Modern technologies stack on our projects;',
        'Working from office or remotely;',
        'Corporate events and parties;',
      ].join('\n');

      expect(extractor.extract('Full-Stack Developer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it('preserves mandatory office attendance', () => {
      const description = [
        'What we offer:',
        'Working from office or remotely;',
        'Weekly office attendance is required.',
      ].join('\n');

      expect(extractor.extract('', description)).toBe(WorkFormat.HYBRID);
    });

    it('preserves hybrid without explicit alternatives', () => {
      expect(extractor.extract('', 'Hybrid work')).toBe(WorkFormat.HYBRID);
    });
  });

  describe('Explicit remote statement regression', () => {
    const extractor = new WorkFormatExtractor();

    it.each([
      'Work 100% remotely',

      'Flexibility: work 100% remotely with flexible hours that support focus, autonomy, and a healthy work rhythm',

      'Working 100 % remotely with flexible hours',

      'Remote, full-time',

      'Remote, part-time',

      'Remote, with working hours overlapping Ukraine',

      'Remote з гнучким початком робочого дня;',
    ])('extracts REMOTE from "%s"', (description) => {
      expect(extractor.extract('', description)).toBe(WorkFormat.REMOTE);
    });
  });

  describe('Explicit remote statement context protection', () => {
    const extractor = new WorkFormatExtractor();

    it.each([
      'Work 100% remotely after probation',

      'Remote, full-time after probation',

      'Remote, with working hours overlapping Ukraine after probation',

      'Remote з гнучким початком робочого дня після стажування',

      'Experience working remotely',

      'Remote Desktop Protocol',

      'Competitive compensation, remote flexibility, and room to grow into a lead role as the team scales',
    ])('preserves UNKNOWN for "%s"', (description) => {
      expect(extractor.extract('', description)).toBe(WorkFormat.UNKNOWN);
    });
  });

  describe('Real vacancy remote section regressions', () => {
    const extractor = new WorkFormatExtractor();

    it('extracts REMOTE from Space Profit Team-like offer', () => {
      const description = [
        'Вимоги:',
        'Досвід роботи з API',
        'Буде плюсом:',
        'Знання додаткових технологій',
        'Що ми пропонуємо 💚',
        'Remote з гнучким початком робочого дня;',
        "Конкурентну оплату з прив'язкою до $;",
      ].join('\n');

      expect(extractor.extract('Technical Integrator', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it('extracts REMOTE from Mindly-like offer', () => {
      const description = [
        'Your responsibilities:',
        'Develop and maintain software products',
        'Your skills:',
        'Experience working remotely',
        'How we get things done?',
        'We are remote-first, and you can work from anywhere (CET or EET time zone)',
        'How do we unwind?',
        'We offer our team 20 days of paid vacation',
        'What do we offer?',
        'Competitive salary',
      ].join('\n');

      expect(extractor.extract('Middle Software Engineer', description)).toBe(
        WorkFormat.REMOTE,
      );
    });

    it('recognizes Your skills as a requirements section', () => {
      const description = ['Your skills:', 'Remote work'].join('\n');

      expect(extractor.extract('', description)).toBe(WorkFormat.UNKNOWN);
    });

    it('does not extract remote statements from optional requirements', () => {
      const description = ['Nice to have:', 'Remote, full-time'].join('\n');

      expect(extractor.extract('', description)).toBe(WorkFormat.UNKNOWN);
    });

    it('preserves mandatory office attendance with new remote patterns', () => {
      const description = [
        'What we offer:',
        'Work 100% remotely',
        'Weekly office attendance is required.',
      ].join('\n');

      expect(extractor.extract('', description)).toBe(WorkFormat.HYBRID);
    });

    it('preserves conservative extraction for Lumitech-like requirements', () => {
      const description = [
        'Requirements:',
        'Upper-Intermediate English',
        'Ability to work independently and collaboratively in a remote setup',
        'Excellent problem-solving skills',
      ].join('\n');

      expect(
        extractor.extract('Strong Junior Full-Stack JS Developer', description),
      ).toBe(WorkFormat.UNKNOWN);
    });
  });
});
