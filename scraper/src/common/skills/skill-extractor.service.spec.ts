import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { SkillExtractor } from './skill-extractor.service.js';

describe('SkillExtractor', () => {
  let extractor: SkillExtractor;

  beforeEach(() => {
    extractor = new SkillExtractor();
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should extract JavaScript without Java', () => {
    expect(extractor.extract('JavaScript')).toEqual(['JavaScript']);
  });

  it('should distinguish React Native from React', () => {
    expect(extractor.extract('React Native')).toEqual(['React Native']);
  });

  it('should extract React when mentioned separately', () => {
    expect(extractor.extract('React Native and React')).toEqual([
      'React',
      'React Native',
    ]);
  });

  it('should normalize technology aliases', () => {
    expect(extractor.extract('Nest.js, NestJS, nestjs')).toEqual(['NestJS']);
  });

  it('should not extract JavaScript from Next.js', () => {
    expect(extractor.extract('Next.js')).toEqual(['Next.js']);
  });

  it('should not extract SQL from PostgreSQL', () => {
    expect(extractor.extract('PostgreSQL')).toEqual(['PostgreSQL']);
  });

  it('should distinguish C# and C++', () => {
    expect(extractor.extract('C# and C++')).toEqual(['C#', 'C++']);
  });

  it('should remove duplicate skills', () => {
    expect(extractor.extract('React React REACT')).toEqual(['React']);
  });

  it('should extract skills from multiple texts', () => {
    expect(
      extractor.extract(
        'Fullstack React Developer',
        'Experience with Node.js and PostgreSQL',
      ),
    ).toEqual(['Node.js', 'PostgreSQL', 'React']);
  });

  it('should return an empty array for unrelated text', () => {
    expect(extractor.extract('Sales Manager')).toEqual([]);
  });

  it('should extract frameworks without false JavaScript matches', () => {
    expect(
      extractor.extract('Node.js, Next.js, Nest.js, Vue.js, React.js'),
    ).toEqual(['NestJS', 'Next.js', 'Node.js', 'React', 'Vue.js']);
  });

  it('extracts game development technologies', () => {
    expect(
      extractor.extract('TypeScript, Pixi.js, GSAP, Phaser, Three.js'),
    ).toEqual(['GSAP', 'Phaser', 'Pixi.js', 'Three.js', 'TypeScript']);
  });

  it('does not extract CSS from Tailwind CSS alone', () => {
    expect(extractor.extract('Tailwind CSS')).toEqual(['Tailwind CSS']);
  });

  it('recognizes React Testing Library separately', () => {
    expect(extractor.extract('React Testing Library')).toEqual([
      'React Testing Library',
    ]);
  });

  it('extracts React and React Testing Library separately', () => {
    expect(
      extractor.extract('Experience with React and React Testing Library'),
    ).toEqual(['React', 'React Testing Library']);
  });

  it('extracts skills containing Unicode hyphens', () => {
    expect(
      extractor.extract('ERC\u201120, React\u2011Native, Node\u2011js'),
    ).toEqual(['ERC-20', 'Node.js', 'React Native']);
  });

  describe('Extended skill aliases', () => {
    it.each([
      ['NodeJS', 'Node.js'],
      ['Node JS', 'Node.js'],
      ['Node-JS', 'Node.js'],

      ['NestJS', 'NestJS'],
      ['Nest JS', 'NestJS'],
      ['Nest-JS', 'NestJS'],

      ['NextJS', 'Next.js'],
      ['Next JS', 'Next.js'],
      ['Next-JS', 'Next.js'],

      ['ReactJS', 'React'],
      ['React JS', 'React'],
      ['React-JS', 'React'],

      ['VueJS', 'Vue.js'],
      ['Vue JS', 'Vue.js'],
      ['Vue-JS', 'Vue.js'],

      ['ExpressJS', 'Express'],
      ['Express JS', 'Express'],
      ['Express-JS', 'Express'],

      ['TailwindCSS', 'Tailwind CSS'],
      ['Tailwind CSS', 'Tailwind CSS'],
      ['Tailwind-CSS', 'Tailwind CSS'],

      ['ASP.NET', 'ASP.NET'],
      ['ASP NET', 'ASP.NET'],
      ['ASP-NET', 'ASP.NET'],

      ['Java Script', 'JavaScript'],
      ['Type Script', 'TypeScript'],

      ['RHF', 'React Hook Form'],
      ['PSQL', 'PostgreSQL'],
    ])('normalizes "%s" to "%s"', (text, expected) => {
      expect(extractor.extract(text)).toEqual([expected]);
    });
  });

  describe('Alias deduplication', () => {
    it.each([
      ['Node.js, NodeJS, Node JS, Node-JS', 'Node.js'],
      ['Nest.js, NestJS, Nest JS, Nest-JS', 'NestJS'],
      ['Next.js, NextJS, Next JS, Next-JS', 'Next.js'],
      ['React, React.js, ReactJS, React JS', 'React'],
      ['Vue, Vue.js, VueJS, Vue JS', 'Vue.js'],
      ['Express, Express.js, ExpressJS, Express JS', 'Express'],
      ['Tailwind, Tailwind CSS, TailwindCSS', 'Tailwind CSS'],
      ['React Hook Form, RHF', 'React Hook Form'],
      ['PostgreSQL, Postgres, PSQL', 'PostgreSQL'],
    ])('deduplicates aliases in "%s"', (text, expected) => {
      expect(extractor.extract(text)).toEqual([expected]);
    });
  });

  describe('Alias overlap regression', () => {
    it.each([
      ['Java Script', ['JavaScript']],
      ['Java-Script', ['JavaScript']],
      ['Java and Java Script', ['Java', 'JavaScript']],
      ['Java Script and Java', ['Java', 'JavaScript']],
      ['JavaScript, JS, ECMAScript, ES6', ['JavaScript']],

      ['Type-Script', ['TypeScript']],
      ['TypeScript and TS', ['TypeScript']],

      ['React JS and JS', ['JavaScript', 'React']],
      ['Vue JS and JavaScript', ['JavaScript', 'Vue.js']],
      ['Express JS and JS', ['Express', 'JavaScript']],

      ['React JS and React Native', ['React', 'React Native']],
      ['RHF and React', ['React', 'React Hook Form']],

      ['Tailwind-CSS and CSS', ['CSS', 'Tailwind CSS']],
      ['ASP NET and .NET', ['.NET', 'ASP.NET']],
      ['PSQL and SQL', ['PostgreSQL', 'SQL']],

      [
        'Java Script, React JS, Node JS, Nest JS, Type Script',
        ['JavaScript', 'NestJS', 'Node.js', 'React', 'TypeScript'],
      ],
    ])('preserves independent skills in "%s"', (text, expected) => {
      expect(extractor.extract(text)).toEqual(expected);
    });
  });

  describe('Skill text normalization integration', () => {
    it.each([
      ['Re\u0430ct', ['React']],
      ['N\u043Ede.js', ['Node.js']],
      ['\u0421laude Code', ['Claude Code']],
      ['TypeS\u0441ript', ['TypeScript']],
      ['J\u0430vaScript', ['JavaScript']],
      ['\u0420ython', ['Python']],
      ['\u0410ngular', ['Angular']],
      ['\u0415xpress', ['Express']],
      ['D\u043Ecker', ['Docker']],
      ['P\u043EstgreSQL', ['PostgreSQL']],
      ['\u0420HP', ['PHP']],
      ['\u0421SS', ['CSS']],
      ['V\u0456te', ['Vite']],
      ['\u041Dardhat', ['Hardhat']],
      ['\u041Aubernetes', ['Kubernetes']],
      ['\u041CongoDB', ['MongoDB']],
    ])('extracts skills from mixed token "%s"', (input, expected) => {
      expect(extractor.extract(input)).toEqual(expected);
    });

    it.each([
      ['Досвід роботи з Re\u0430ct та N\u043Ede.js', ['Node.js', 'React']],
      [
        'Знання TypeS\u0441ript та J\u0430vaScript',
        ['JavaScript', 'TypeScript'],
      ],
      [
        'Використовуємо \u0421laude Code та ChatGPT',
        ['ChatGPT', 'Claude Code'],
      ],
      ['Досвід роботи з P\u043EstgreSQL та Prisma', ['PostgreSQL', 'Prisma']],
      [
        'Стек: Re\u0430ct, N\u043Ede.js, TypeScript, Docker',
        ['Docker', 'Node.js', 'React', 'TypeScript'],
      ],
      ['Вимоги:\nRe\u0430ct\nN\u043Ede.js', ['Node.js', 'React']],
    ])('extracts skills from mixed description "%s"', (input, expected) => {
      expect(extractor.extract(input)).toEqual(expected);
    });

    it.each([
      ['React, Re\u0430ct, ReactJS', ['React']],
      ['Node.js, N\u043Ede.js, Node JS', ['Node.js']],
      ['Claude Code, \u0421laude Code', ['Claude Code']],
      ['JavaScript, J\u0430vaScript, JS', ['JavaScript']],
      ['TypeScript, TypeS\u0441ript, TS', ['TypeScript']],
    ])('deduplicates normalized skills in "%s"', (input, expected) => {
      expect(extractor.extract(input)).toEqual(expected);
    });

    it.each([
      ['Re\u0430ct Native', ['React Native']],
      ['Re\u0430ct Hook Form', ['React Hook Form']],
      ['Re\u0430ct Testing Library', ['React Testing Library']],
      ['Re\u0430ct JS', ['React']],
      ['N\u043Ede JS', ['Node.js']],
      ['Tailwind \u0421SS', ['Tailwind CSS']],
    ])('preserves overlap protection in "%s"', (input, expected) => {
      expect(extractor.extract(input)).toEqual(expected);
    });

    it('normalizes title and description together', () => {
      expect(
        extractor.extract(
          'Junior Re\u0430ct Developer',
          'Досвід роботи з N\u043Ede.js та TypeScript',
        ),
      ).toEqual(['Node.js', 'React', 'TypeScript']);
    });

    it('preserves unrelated Ukrainian text', () => {
      expect(
        extractor.extract(
          'Шукаємо розробника в команду. Пропонуємо цікаві завдання.',
        ),
      ).toEqual([]);
    });

    it('does not extract fully Cyrillic technology names', () => {
      expect(extractor.extract('РНР, ССС, НТМЛ')).toEqual([]);
    });
  });

  describe('Unicode skill boundaries', () => {
    describe('Cyrillic boundaries', () => {
      it.each([
        'ReactЖ',
        'ЖReact',
        'ЖReactЖ',

        'JavaScriptЖ',
        'ЖJavaScript',

        'TypeScriptЖ',
        'ЖTypeScript',

        'PythonЖ',
        'ЖPython',

        'DockerЖ',
        'ЖDocker',

        'PostgreSQLЖ',
        'ЖPostgreSQL',

        'Node.jsЖ',
        'ЖNode.js',

        'NestJSЖ',
        'ЖNestJS',

        'SolidityЖ',
        'ЖSolidity',

        'HardhatЖ',
        'ЖHardhat',

        'FoundryЖ',
        'ЖFoundry',
      ])('does not extract partial skills from "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Other Unicode alphabets', () => {
      it.each([
        'ReactΩ',
        'ΩReact',

        'Pythonλ',
        'λPython',

        'React漢',
        '漢React',

        'Docker日',
        '日Docker',

        'ReactЖΩ',
        'ΩReactЖ',
      ])('does not extract partial skills from "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('ASCII boundaries', () => {
      it.each([
        'myReact',
        'ReactComponent',
        'React123',
        '123React',
        'React_component',
        'my_React',

        'PythonDeveloper',
        'myPython',

        'DockerImage',
        'myDocker',

        'JavaScriptEngine',
        'myJavaScript',
      ])('does not extract embedded skills from "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode numeric boundaries', () => {
      it.each([
        'React\u0661',
        '\u0661React',

        'Python\u0662',
        '\u0662Python',

        'Docker\u0967',
        '\u0967Docker',
      ])(
        'does not extract skills adjacent to Unicode numbers "%s"',
        (input) => {
          expect(extractor.extract(input)).toEqual([]);
        },
      );
    });

    describe('Combining mark boundaries', () => {
      it.each(['React\u0338', '\u0338React', 'Python\u0338', '\u0338Python'])(
        'does not extract skills adjacent to combining marks "%s"',
        (input) => {
          expect(extractor.extract(input)).toEqual([]);
        },
      );
    });

    describe('Valid punctuation boundaries', () => {
      it.each([
        ['(React)', ['React']],
        ['[React]', ['React']],
        ['{React}', ['React']],
        ['"React"', ['React']],
        ["'React'", ['React']],
        ['«React»', ['React']],

        ['React,', ['React']],
        ['React.', ['React']],
        ['React:', ['React']],
        ['React;', ['React']],
        ['React!', ['React']],
        ['React?', ['React']],

        ['React/Node.js', ['Node.js', 'React']],
        ['React + TypeScript', ['React', 'TypeScript']],
        ['React | Node.js', ['Node.js', 'React']],
        ['React\nNode.js', ['Node.js', 'React']],

        ['React—Node.js', ['Node.js', 'React']],
        ['React–Node.js', ['Node.js', 'React']],

        ['• React', ['React']],
        ['✓ React', ['React']],
      ])('preserves valid skill boundaries in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Ukrainian descriptions', () => {
      it.each([
        ['Досвід роботи з React', ['React']],
        ['Знання TypeScript та JavaScript', ['JavaScript', 'TypeScript']],
        ['Розробка на Node.js та NestJS', ['NestJS', 'Node.js']],
        [
          'Технології: React, PostgreSQL, Docker',
          ['Docker', 'PostgreSQL', 'React'],
        ],
        ['Досвід роботи з React (від 1 року)', ['React']],
        ['Працюємо з Solidity та Foundry', ['Foundry', 'Solidity']],
      ])('extracts valid skills from "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dotted alias boundaries', () => {
    describe('Invalid compound technology names', () => {
      it.each([
        'ЖNode.js',
        'ЖNext.js',
        'ЖNest.js',
        'ЖPixi.js',
        'ЖThree.js',
        'ΩNode.js',
        '漢Node.js',
        'myNode.js',
        'myNext.js',
        'unknown.js',
        'unknown.ts',
      ])('does not extract partial aliases from "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('File extensions', () => {
      it.each([
        'index.js',
        'main.js',
        'app.js',
        'config.js',
        'index.ts',
        'main.ts',
        'app.ts',
        'config.ts',
        '.js',
        '.ts',
      ])('does not interpret file extension "%s" as a skill', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Valid standalone aliases', () => {
      it.each([
        ['JS', ['JavaScript']],
        ['TS', ['TypeScript']],
        ['JS.', ['JavaScript']],
        ['TS.', ['TypeScript']],
        ['(JS)', ['JavaScript']],
        ['(TS)', ['TypeScript']],
        ['JS/TS', ['JavaScript', 'TypeScript']],
        ['JS, TS', ['JavaScript', 'TypeScript']],
        ['Досвід роботи з JS', ['JavaScript']],
        ['Досвід роботи з TS', ['TypeScript']],
        ['JavaScript and JS', ['JavaScript']],
        ['TypeScript and TS', ['TypeScript']],
      ])('preserves valid alias "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Valid compound technology names', () => {
      it.each([
        ['Node.js', ['Node.js']],
        ['Next.js', ['Next.js']],
        ['Nest.js', ['NestJS']],
        ['Pixi.js', ['Pixi.js']],
        ['Three.js', ['Three.js']],
        ['React.js', ['React']],
        ['Vue.js', ['Vue.js']],
        ['Express.js', ['Express']],
        ['Ethers.js', ['Ethers.js']],
        ['Node.js and JS', ['JavaScript', 'Node.js']],
        ['Next.js and TS', ['Next.js', 'TypeScript']],
        [
          'Node.js, JavaScript, TypeScript',
          ['JavaScript', 'Node.js', 'TypeScript'],
        ],
      ])('preserves compound skill "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Independent skill mentions', () => {
      it.each([
        ['index.js and JavaScript', ['JavaScript']],
        ['index.ts and TypeScript', ['TypeScript']],
        ['ЖNode.js and React', ['React']],
        ['ЖNode.js and JS', ['JavaScript']],
        ['main.ts and TS', ['TypeScript']],
        ['index.js, app.ts, Docker', ['Docker']],
      ])('preserves independent skills in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Whitespace skill boundaries', () => {
    describe('Horizontal whitespace', () => {
      it.each([
        ['React Native', ['React Native']],
        ['React   Native', ['React Native']],
        ['React\tNative', ['React Native']],
        ['React\u00A0Native', ['React Native']],
        ['React\u202FNative', ['React Native']],

        ['React Hook Form', ['React Hook Form']],
        ['React\tHook\tForm', ['React Hook Form']],

        ['Redux Toolkit', ['Redux Toolkit']],
        ['Redux\tToolkit', ['Redux Toolkit']],

        ['Node JS', ['Node.js']],
        ['Node\tJS', ['Node.js']],

        ['Nest JS', ['NestJS']],
        ['Next JS', ['Next.js']],

        ['Java Script', ['JavaScript']],
        ['Type Script', ['TypeScript']],

        ['Tailwind CSS', ['Tailwind CSS']],
        ['Tailwind\tCSS', ['Tailwind CSS']],

        ['REST API', ['REST API']],
        ['Google Cloud', ['Google Cloud']],
        ['GitHub Actions', ['GitHub Actions']],
        ['Claude Code', ['Claude Code']],

        ['CI / CD', ['CI/CD']],
        ['CI\t/\tCD', ['CI/CD']],
      ])('preserves horizontal whitespace in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Vertical whitespace', () => {
      it.each([
        ['React\nNative', ['React']],
        ['React\rNative', ['React']],
        ['React\r\nNative', ['React']],
        ['React\n\nNative', ['React']],
        ['React \n Native', ['React']],
        ['React\t\n\tNative', ['React']],
        ['React\u2028Native', ['React']],
        ['React\u2029Native', ['React']],

        ['React\nRouter', ['React']],
        ['React\nQuery', ['React']],
        ['React\nHook Form', ['React']],
        ['React Hook\nForm', ['React']],

        ['Redux\nToolkit', ['Redux']],
        ['Redux\nSaga', ['Redux']],

        ['Java\nScript', ['Java']],
        ['Type\nScript', []],

        ['React\nJS', ['JavaScript', 'React']],
        ['Vue\nJS', ['JavaScript', 'Vue.js']],
        ['Express\nJS', ['Express', 'JavaScript']],

        ['Node\nJS', ['JavaScript']],
        ['Nest\nJS', ['JavaScript']],
        ['Next\nJS', ['JavaScript']],
        ['Pixi\nJS', ['JavaScript']],
        ['Three\nJS', ['JavaScript']],

        ['Tailwind\nCSS', ['CSS', 'Tailwind CSS']],

        ['ASP\nNET', []],
        ['Django\nREST Framework', ['Django', 'REST API']],

        ['Google\nCloud', []],
        ['GitHub\nActions', ['GitHub']],
        ['Claude\nCode', []],

        ['The\nGraph', []],
        ['Web\nSockets', []],
        ['Socket\nIO', []],

        ['ERC\n20', []],
        ['ERC\n721', []],
        ['ERC\n1155', []],

        ['CI\n/CD', []],
        ['CI/\nCD', []],
        ['CI\n/\nCD', []],

        ['RTK\nQuery', []],
      ])('does not combine independent lines in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Independent input texts', () => {
      it.each([
        [['React', 'Native'], ['React']],
        [['React', 'Router'], ['React']],
        [['React Hook', 'Form'], ['React']],
        [['Redux', 'Toolkit'], ['Redux']],
        [['Java', 'Script'], ['Java']],
        [['Node', 'JS'], ['JavaScript']],
        [
          ['Tailwind', 'CSS'],
          ['CSS', 'Tailwind CSS'],
        ],
        [['Google', 'Cloud'], []],
        [['Claude', 'Code'], []],
        [['CI', '/', 'CD'], []],
        [
          ['React', 'Node.js', 'TypeScript'],
          ['Node.js', 'React', 'TypeScript'],
        ],
        [
          ['React Native', 'React'],
          ['React', 'React Native'],
        ],
        [['GitHub', 'Actions'], ['GitHub']],
      ])('does not combine separate inputs %j', (inputs, expected) => {
        expect(extractor.extract(...inputs)).toEqual(expected);
      });
    });

    describe('Multiline vacancy descriptions', () => {
      it.each([
        [
          'Required skills:\nReact\nNative mobile development experience',
          ['React'],
        ],
        ['Requirements:\nJava\nScript development experience', ['Java']],
        [
          'Стек технологій:\nReact\nJS\nTypeScript\nDocker',
          ['Docker', 'JavaScript', 'React', 'TypeScript'],
        ],
        ['Вимоги:\nTailwind\nCSS\nHTML', ['CSS', 'HTML', 'Tailwind CSS']],
        [
          'Requirements:\nReact Native\nNode.js\nPostgreSQL',
          ['Node.js', 'PostgreSQL', 'React Native'],
        ],
        [
          'Technology stack:\nReact Hook Form\nReact\nZod',
          ['React', 'React Hook Form', 'Zod'],
        ],
        [
          'Frontend:\nReact\nBackend:\nNestJS\nDatabase:\nPostgreSQL',
          ['NestJS', 'PostgreSQL', 'React'],
        ],
        [
          'Tools:\nClaude Code\nGitHub Actions\nDocker',
          ['Claude Code', 'Docker', 'GitHub Actions'],
        ],
      ])('extracts independent skills from "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Additional vertical whitespace boundaries', () => {
    it.each([
      ['React\vNative', ['React']],
      ['React\fNative', ['React']],
      ['React\u0085Native', ['React']],

      ['Node\vJS', ['JavaScript']],
      ['Node\fJS', ['JavaScript']],
      ['Node\u0085JS', ['JavaScript']],

      ['Java\vScript', ['Java']],
      ['Java\fScript', ['Java']],
      ['Java\u0085Script', ['Java']],

      ['Tailwind\vCSS', ['CSS', 'Tailwind CSS']],
      ['Tailwind\fCSS', ['CSS', 'Tailwind CSS']],
      ['Tailwind\u0085CSS', ['CSS', 'Tailwind CSS']],
    ])('preserves vertical boundaries in "%s"', (input, expected) => {
      expect(extractor.extract(input)).toEqual(expected);
    });

    describe('Empty inputs and lines', () => {
      it('handles no input arguments', () => {
        expect(extractor.extract()).toEqual([]);
      });

      it('handles an empty string', () => {
        expect(extractor.extract('')).toEqual([]);
      });

      it('handles whitespace-only inputs', () => {
        expect(extractor.extract(' ', '\t', '\n', '\r\n')).toEqual([]);
      });

      it('ignores empty lines between skills', () => {
        expect(extractor.extract('\nReact\n\nNode.js\n')).toEqual([
          'Node.js',
          'React',
        ]);
      });

      it('ignores empty arguments between skills', () => {
        expect(extractor.extract('React', '', 'Node.js')).toEqual([
          'Node.js',
          'React',
        ]);
      });

      it('deduplicates skills across multiple lines', () => {
        expect(extractor.extract('React\nReact\nReact')).toEqual(['React']);
      });

      it('deduplicates skills across independent inputs', () => {
        expect(extractor.extract('React', 'React', 'React')).toEqual(['React']);
      });

      it('deduplicates aliases across lines and inputs', () => {
        expect(
          extractor.extract('React.js\nReact JS', 'ReactJS', 'React'),
        ).toEqual(['React']);
      });
    });
  });

  describe('Ambiguous skill context', () => {
    describe('Go', () => {
      it.each([
        'Go to the office',
        'Go ahead and apply',
        'Go through the documentation',
        'Go back to the previous page',
        'Go beyond expectations',
        'Go on a business trip',
        'Go home after work',
        'Go live with the product',
      ])('rejects non-technical Go in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Go',
        'Golang',
        'Go developer',
        'Go programming language',
        'Experience with Go',
        'Backend development using Go',
        'Strong knowledge of Go',
        'Досвід розробки на Go',
      ])('preserves technical Go in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Go']);
      });
    });

    describe('React', () => {
      it.each([
        'React to feedback',
        'React quickly to changes',
        'React appropriately to customer requests',
        'Ability to react to problems',
        'React positively to criticism',
        'React effectively to unexpected situations',
        'How you react to challenges',
        'React accordingly',
      ])('rejects non-technical React in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'React',
        'React.js',
        'ReactJS',
        'React developer',
        'Experience with React',
        'Strong knowledge of React',
        'Build applications using React',
        'Досвід роботи з React',
      ])('preserves technical React in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['React']);
      });
    });

    describe('Express', () => {
      it.each([
        'Express your ideas',
        'Express your opinion',
        'Express yourself clearly',
        'Express interest in the position',
        'Express our gratitude',
        'Express delivery',
        'Express shipping',
        'Express your concerns',
      ])('rejects non-technical Express in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Express',
        'Express.js',
        'ExpressJS',
        'Express framework',
        'Experience with Express',
        'Backend development using Express',
        'Strong knowledge of Express',
        'Досвід роботи з Express',
      ])('preserves technical Express in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Express']);
      });
    });

    describe('REST API', () => {
      it.each([
        'The rest of the team',
        'The rest of the day',
        'The rest is up to you',
        'Get some rest',
        'Take a rest',
        'Rest assured',
        'A place to rest',
        'Rest and relaxation',
      ])('rejects non-technical REST in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'REST',
        'REST API',
        'REST APIs',
        'RESTful API',
        'RESTful services',
        'Experience with REST',
        'Knowledge of REST architecture',
        'Досвід роботи з REST API',
      ])('preserves technical REST in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['REST API']);
      });
    });

    describe('Swift', () => {
      it.each([
        'Swift response',
        'Swift decision',
        'Swift action',
        'Swift delivery',
        'Swift communication',
        'Swift resolution of issues',
        'Swift movement',
        'Swift progress',
      ])('rejects non-technical Swift in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Swift',
        'Swift developer',
        'Swift programming',
        'Experience with Swift',
        'Strong knowledge of Swift',
        'Mobile development using Swift',
        'Applications written in Swift',
        'Досвід розробки на Swift',
      ])('preserves technical Swift in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Swift']);
      });
    });

    describe('Cursor', () => {
      it.each([
        'Move the Cursor',
        'Cursor position',
        'Cursor movement',
        'Cursor coordinates',
        'Cursor visibility',
        'Cursor location',
        'Cursor on the screen',
        'Cursor blinking',
      ])('rejects non-technical Cursor in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Cursor',
        'Cursor AI',
        'Cursor IDE',
        'Cursor editor',
        'Experience with Cursor',
        'AI coding tools such as Cursor',
        'Development using Cursor',
        'Досвід роботи з Cursor',
      ])('preserves technical Cursor in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Cursor']);
      });
    });

    describe('The Graph', () => {
      it.each([
        'Look at the graph',
        'The graph shows the results',
        'The graph represents the data',
        'Analyze the graph',
        'Draw the graph',
        'The graph below',
        'The graph above',
        'The graph illustrates the trend',
      ])('rejects non-technical The Graph in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'The Graph',
        'The Graph protocol',
        'The Graph indexer',
        'Experience with The Graph',
        'Subgraphs using The Graph',
        'Data indexing with The Graph',
        'Knowledge of The Graph',
        'Досвід роботи з The Graph',
      ])('preserves technical The Graph in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['The Graph']);
      });
    });

    describe('Rust', () => {
      it.each([
        'Protection against rust',
        'Remove rust from metal',
        'Prevent rust formation',
        'Rust on the surface',
        'Rust and corrosion',
        'Rust removal',
        'Rust prevention',
        'Resistance to rust',
      ])('rejects non-technical Rust in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Rust',
        'Rust developer',
        'Rust programming language',
        'Experience with Rust',
        'Strong knowledge of Rust',
        'Backend development using Rust',
        'Applications written in Rust',
        'Досвід розробки на Rust',
      ])('preserves technical Rust in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Rust']);
      });
    });

    describe('Technology lists', () => {
      it.each([
        ['React, Express, Node.js', ['Express', 'Node.js', 'React']],
        ['Go, Rust, Python', ['Go', 'Python', 'Rust']],
        ['Swift, Kotlin', ['Kotlin', 'Swift']],
        ['REST, GraphQL', ['GraphQL', 'REST API']],
        ['Cursor, ChatGPT, Claude Code', ['ChatGPT', 'Claude Code', 'Cursor']],
        [
          'The Graph, Subsquid, Solidity',
          ['Solidity', 'Subsquid', 'The Graph'],
        ],
        [
          'Stack: React / Express / PostgreSQL',
          ['Express', 'PostgreSQL', 'React'],
        ],
        ['Technologies: Go, Rust, Docker', ['Docker', 'Go', 'Rust']],
      ])('preserves technology list "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Independent positive and negative mentions', () => {
      it.each([
        ['React to feedback. Experience with React.', ['React']],
        ['Express your ideas. We use Express.js.', ['Express']],
        ['Go to the office. Experience with Go.', ['Go']],
        ['The rest of the team works with REST API.', ['REST API']],
        ['Swift response. Experience with Swift.', ['Swift']],
        ['Move the Cursor. We use Cursor AI.', ['Cursor']],
        ['Look at the graph. Experience with The Graph.', ['The Graph']],
        ['Protection against rust. Experience with Rust.', ['Rust']],
      ])('preserves valid mentions in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Unrelated valid technologies', () => {
      it.each([
        ['React to feedback. Experience with TypeScript.', ['TypeScript']],
        ['Express your ideas while working with Node.js.', ['Node.js']],
        ['Go to the office and work with PostgreSQL.', ['PostgreSQL']],
        ['The rest of the team uses Docker.', ['Docker']],
        ['Swift response to issues in Python.', ['Python']],
        ['Move the Cursor in the React application.', ['React']],
        ['Look at the graph generated using Python.', ['Python']],
        ['Protection against rust. Knowledge of SQL.', ['SQL']],
      ])('rejects only the invalid match in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Ambiguous skill context - Group 2', () => {
    describe('Angular', () => {
      it.each([
        'Angular velocity',
        'Angular acceleration',
        'Angular momentum',
        'Angular displacement',
        'Angular frequency',
        'Angular position',
        'Angular measurement',
        'Angular resolution',
      ])('rejects non-technical Angular in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Angular',
        'Angular developer',
        'Angular framework',
        'Angular components',
        'Angular applications',
        'Experience with Angular',
        'Frontend development using Angular',
        'Досвід роботи з Angular',
      ])('preserves technical Angular in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Angular']);
      });
    });

    describe('Foundry', () => {
      it.each([
        'Metal foundry',
        'Iron foundry',
        'Steel foundry',
        'Industrial foundry',
        'Aluminum foundry',
        'Foundry worker',
        'Foundry equipment',
        'Foundry production facility',
      ])('rejects non-technical Foundry in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Foundry',
        'Foundry framework',
        'Foundry testing tools',
        'Foundry test suite',
        'Experience with Foundry',
        'Smart contract testing using Foundry',
        'Deploy smart contracts with Foundry',
        'Тестування смартконтрактів через Foundry',
      ])('preserves technical Foundry in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Foundry']);
      });
    });

    describe('Hardhat', () => {
      it.each([
        'Wear a hardhat',
        'Wearing a hardhat',
        'Put on a hardhat',
        'Protective hardhat',
        'Safety hardhat',
        'Construction hardhat',
        'Hardhat required on site',
        'Hardhat safety equipment',
      ])('rejects non-technical Hardhat in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Hardhat',
        'Hardhat framework',
        'Hardhat configuration',
        'Hardhat plugins',
        'Hardhat network',
        'Experience with Hardhat',
        'Smart contract deployment using Hardhat',
        'Досвід роботи з Hardhat',
      ])('preserves technical Hardhat in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Hardhat']);
      });
    });

    describe('Drizzle', () => {
      it.each([
        'Light drizzle',
        'Heavy drizzle',
        'Persistent drizzle',
        'Occasional drizzle',
        'Freezing drizzle',
        'Drizzle and rain',
        'Drizzle throughout the day',
        'Drizzle with olive oil',
      ])('rejects non-technical Drizzle in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Drizzle',
        'Drizzle ORM',
        'Drizzle schema',
        'Drizzle migrations',
        'Drizzle queries',
        'Experience with Drizzle',
        'Database integration using Drizzle',
        'Досвід роботи з Drizzle ORM',
      ])('preserves technical Drizzle in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Drizzle']);
      });
    });

    describe('Ethers.js', () => {
      it.each([
        'Chemical ethers',
        'Organic ethers',
        'Aromatic ethers',
        'Cyclic ethers',
        'Glycol ethers',
        'Ethers and alcohols',
        'Ethers as solvents',
        'Ethers in organic chemistry',
      ])('rejects non-technical Ethers in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Ethers',
        'Ethers.js',
        'EthersJS',
        'Ethers library',
        'Ethers.js library',
        'Experience with Ethers',
        'Wallet integration using Ethers.js',
        'Досвід роботи з Ethers.js',
      ])('preserves technical Ethers in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Ethers.js']);
      });
    });

    describe('Solidity', () => {
      it.each([
        'Structural solidity',
        'Physical solidity',
        'Financial solidity',
        'Mechanical solidity',
        'Solidity of the structure',
        'Solidity of the material',
        'Solidity of the foundation',
        'Solidity and stability',
      ])('rejects non-technical Solidity in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it.each([
        'Solidity',
        'Solidity developer',
        'Solidity programming language',
        'Solidity smart contracts',
        'Solidity compiler',
        'Experience with Solidity',
        'Smart contracts written in Solidity',
        'Досвід розробки на Solidity',
      ])('preserves technical Solidity in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Solidity']);
      });
    });

    describe('Docker', () => {
      it.each([
        'Experienced docker at the port',
        'Docker working at the docks',
        'Docker unloading cargo',
        'Docker loading ships',
        'Docker at the harbor',
        'Docker at the harbour',
        'Docker handling freight',
        'Docker employed at the port',
      ])('rejects non-technical Docker in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });

      it('recognizes Docker Compose as a separate technology', () => {
        expect(extractor.extract('Docker Compose')).toEqual(['Docker Compose']);
      });

      it.each([
        'Docker',
        'Docker containers',
        'Docker images',
        'Docker configuration',
        'Experience with Docker',
        'Deploy applications using Docker',
        'Досвід роботи з Docker',
      ])('preserves technical Docker in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Docker']);
      });
    });

    describe('Technology lists', () => {
      it.each([
        ['Angular, TypeScript, RxJS', ['Angular', 'RxJS', 'TypeScript']],
        ['Solidity, Foundry, Hardhat', ['Foundry', 'Hardhat', 'Solidity']],
        ['Ethers.js, Wagmi, Viem', ['Ethers.js', 'Viem', 'Wagmi']],
        [
          'Drizzle, PostgreSQL, TypeScript',
          ['Drizzle', 'PostgreSQL', 'TypeScript'],
        ],
        ['Docker, Kubernetes, AWS', ['AWS', 'Docker', 'Kubernetes']],
        ['Stack: Angular / Docker / Node.js', ['Angular', 'Docker', 'Node.js']],
        [
          'Foundry, Hardhat, OpenZeppelin',
          ['Foundry', 'Hardhat', 'OpenZeppelin'],
        ],
      ])('preserves technology list "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Independent positive and negative mentions', () => {
      it.each([
        ['Angular velocity. Experience with Angular.', ['Angular']],
        ['Metal foundry. Smart contract testing with Foundry.', ['Foundry']],
        ['Wear a hardhat. Experience with Hardhat.', ['Hardhat']],
        ['Light drizzle. Database integration using Drizzle ORM.', ['Drizzle']],
        ['Chemical ethers. Experience with Ethers.js.', ['Ethers.js']],
        ['Structural solidity. Experience with Solidity.', ['Solidity']],
        ['Docker unloading cargo. Experience with Docker.', ['Docker']],
      ])('preserves valid mentions in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Unrelated valid technologies', () => {
      it.each([
        ['Angular velocity calculated using Python.', ['Python']],
        ['Metal foundry management system built with React.', ['React']],
        ['Wear a hardhat. Our application uses TypeScript.', ['TypeScript']],
        ['Light drizzle. Weather application built with Node.js.', ['Node.js']],
        ['Chemical ethers stored in a PostgreSQL database.', ['PostgreSQL']],
        ['Structural solidity calculated using Python.', ['Python']],
        [
          'Docker unloading cargo. Logistics application uses React.',
          ['React'],
        ],
      ])('rejects only invalid matches in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Ambiguous context - Group 2 edge cases', () => {
    it.each([
      ['Palantir Foundry', []],
      ['Azure AI Foundry', ['Azure']],
      ['Microsoft Foundry', []],
      ['Palantir Foundry and Solidity', ['Solidity']],
      [
        'Azure AI Foundry. Smart contract testing with Foundry.',
        ['Azure', 'Foundry'],
      ],
      ['Foundry production deployment', ['Foundry']],
      ['Docker listening on port 3000', ['Docker']],
      ['Drizzle with PostgreSQL', ['Drizzle', 'PostgreSQL']],
    ])('correctly handles context in "%s"', (input, expected) => {
      expect(extractor.extract(input)).toEqual(expected);
    });
  });

  describe('Contextual skill aliases', () => {
    describe('NestJS contextual aliases', () => {
      it.each([
        ['Nest framework', ['NestJS']],
        ['Nest developer', ['NestJS']],
        ['Nest backend framework', ['NestJS']],
        ['Nest modules', ['NestJS']],
        ['Nest controllers', ['NestJS']],
        ['Nest dependency injection', ['NestJS']],

        ['Node.js (Nest)', ['NestJS', 'Node.js']],
        ['NodeJS (Nest)', ['NestJS', 'Node.js']],
        ['Node.js with Nest', ['NestJS', 'Node.js']],
        ['Node.js and Nest', ['NestJS', 'Node.js']],
        ['Node.js / Nest', ['NestJS', 'Node.js']],
        ['Nest + Node.js', ['NestJS', 'Node.js']],
        ['Nest, Node.js', ['NestJS', 'Node.js']],

        ['Backend: Nest, PostgreSQL', ['NestJS', 'PostgreSQL']],
        [
          'Nest, TypeScript, PostgreSQL',
          ['NestJS', 'PostgreSQL', 'TypeScript'],
        ],

        ['Досвід роботи з Nest та Node.js', ['NestJS', 'Node.js']],
        ['Backend на Node.js (Nest)', ['NestJS', 'Node.js']],
        ['Розробка на Nest та Node.js', ['NestJS', 'Node.js']],
      ])('extracts contextual Nest alias in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Nest',
        'Bird nest',
        'Build a nest',
        'Nest of birds',
        'Nest in a tree',
        'Empty nest',
        'Google Nest',
        'Google Nest devices',
        'Nest thermostat',
        'Nest camera',
        'Nest smart home devices',
        'Nest products',
      ])('rejects ambiguous Nest in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Node.js contextual aliases', () => {
      it.each([
        ['Node runtime', ['Node.js']],
        ['Node runtime environment', ['Node.js']],
        ['Node developer', ['Node.js']],
        ['Node backend developer', ['Node.js']],
        ['Node development environment', ['Node.js']],

        ['Node and Express', ['Express', 'Node.js']],
        ['Node with Express', ['Express', 'Node.js']],
        ['Express / Node', ['Express', 'Node.js']],

        ['Node, NestJS', ['NestJS', 'Node.js']],
        ['Node (NestJS)', ['NestJS', 'Node.js']],

        [
          'Node, TypeScript, PostgreSQL',
          ['Node.js', 'PostgreSQL', 'TypeScript'],
        ],

        [
          'Backend: Node, Express, PostgreSQL',
          ['Express', 'Node.js', 'PostgreSQL'],
        ],

        ['Досвід роботи з Node та Express', ['Express', 'Node.js']],
        ['Розробка на Node та NestJS', ['NestJS', 'Node.js']],
      ])('extracts contextual Node alias in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Node',
        'Network node',
        'Blockchain node',
        'Ethereum node',
        'DOM node',
        'Tree node',
        'Graph node',
        'Root node',
        'Leaf node',
        'Cluster node',
        'Node in a linked list',
        'Node in a distributed network',
      ])('rejects ambiguous Node in "%s"', (input) => {
        const skills = extractor.extract(input);

        expect(skills).not.toContain('Node.js');
      });
    });

    describe('Next.js contextual aliases', () => {
      it.each([
        ['Next framework', ['Next.js']],
        ['Next developer', ['Next.js']],
        ['Next frontend framework', ['Next.js']],

        ['React (Next)', ['Next.js', 'React']],
        ['React with Next', ['Next.js', 'React']],
        ['React and Next', ['Next.js', 'React']],
        ['React / Next', ['Next.js', 'React']],
        ['Next + React', ['Next.js', 'React']],
        ['Next, React', ['Next.js', 'React']],

        ['React, Next, TypeScript', ['Next.js', 'React', 'TypeScript']],

        [
          'Frontend: React, Next, Tailwind CSS',
          ['Next.js', 'React', 'Tailwind CSS'],
        ],

        ['Досвід роботи з React та Next', ['Next.js', 'React']],
        ['Розробка на React (Next)', ['Next.js', 'React']],
      ])('extracts contextual Next alias in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Next',
        'Next steps',
        'Next week',
        'Next month',
        'Next year',
        'Next level',
        'Next generation',
        'Next position',
        'Next candidate',
        'Next interview',
        'Next project',
        'Next page',
      ])('rejects ambiguous Next in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Conflicting contextual evidence', () => {
      it.each([
        ['React developer. Next steps in the interview process.', ['React']],

        ['Node.js developer working with blockchain nodes.', ['Node.js']],

        [
          'Ethereum node management using TypeScript.',
          ['Ethereum', 'TypeScript'],
        ],

        ['React application for Google Nest devices.', ['React']],

        ['Node.js application controlling a Nest thermostat.', ['Node.js']],

        [
          'Node.js experience required. Bird nest monitoring system.',
          ['Node.js'],
        ],

        ['React application with a next page button.', ['React']],

        ['Node.js and Nest. Google Nest devices.', ['NestJS', 'Node.js']],

        ['Next steps. Experience with React (Next).', ['Next.js', 'React']],

        [
          'Ethereum node. Backend development with Node and Express.',
          ['Ethereum', 'Express', 'Node.js'],
        ],
      ])('handles conflicting evidence in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Standard alias regression', () => {
      it.each([
        ['NestJS', ['NestJS']],
        ['Nest.js', ['NestJS']],
        ['Nest JS', ['NestJS']],
        ['Nest-JS', ['NestJS']],

        ['Node.js', ['Node.js']],
        ['NodeJS', ['Node.js']],
        ['Node JS', ['Node.js']],
        ['Node-JS', ['Node.js']],

        ['Next.js', ['Next.js']],
        ['NextJS', ['Next.js']],
        ['Next JS', ['Next.js']],
        ['Next-JS', ['Next.js']],
      ])('preserves standard alias "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Independent line and input boundaries', () => {
      it.each([
        ['Node.js\nNest', ['Node.js']],
        ['React\nNext', ['React']],
        ['Express\nNode', ['Express']],
        ['Nest\nframework', []],
        ['Next\nframework', []],
        ['Node\nruntime', []],
      ])('does not borrow context across lines in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        [['Node.js', 'Nest'], ['Node.js']],
        [['React', 'Next'], ['React']],
        [['Express', 'Node'], ['Express']],
        [['Nest', 'framework'], []],
        [['Next', 'framework'], []],
        [['Node', 'runtime'], []],
      ])('does not borrow context across inputs %j', (inputs, expected) => {
        expect(extractor.extract(...inputs)).toEqual(expected);
      });
    });
  });

  describe('Contextual alias edge cases', () => {
    it.each([
      ['Google Nest, PostgreSQL', ['PostgreSQL']],
      ['Blockchain node, TypeScript', ['TypeScript']],
      ['Network node and Express', ['Express']],
      ['React and Next steps', ['React']],
      ['Node.js and Nest thermostat', ['Node.js']],
      ['Node and Express delivery', []],
      ['Next, React to feedback', []],
      [
        'Node.js (Nest), React (Next)',
        ['NestJS', 'Next.js', 'Node.js', 'React'],
      ],
    ])('handles contextual alias edge case "%s"', (input, expected) => {
      expect(extractor.extract(input)).toEqual(expected);
    });
  });

  describe('Overlapping skills', () => {
    describe('Specific technology priority', () => {
      it.each([
        ['Redux Saga', ['Redux Saga']],
        ['Redux-Saga', ['Redux Saga']],
        ['Redux   Saga', ['Redux Saga']],

        ['Redux Saga and Redux', ['Redux', 'Redux Saga']],
        ['Redux Toolkit and Redux Saga', ['Redux Saga', 'Redux Toolkit']],
        ['Redux Saga and RTK Query', ['RTK Query', 'Redux Saga']],
        ['React and Redux Saga', ['React', 'Redux Saga']],
        [
          'Redux, Redux Toolkit, Redux Saga',
          ['Redux', 'Redux Saga', 'Redux Toolkit'],
        ],
      ])('prioritizes specific technology in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Artificial matches caused by masking', () => {
      it.each([
        ['React JavaScript Native', ['JavaScript', 'React']],
        ['React JavaScript Router', ['JavaScript', 'React']],
        ['React JavaScript Query', ['JavaScript', 'React']],
        ['React JavaScript Hook Form', ['JavaScript', 'React']],
        ['Redux JavaScript Toolkit', ['JavaScript', 'Redux']],
        [
          'Django JavaScript REST Framework',
          ['Django', 'JavaScript', 'REST API'],
        ],
        ['Google JavaScript Cloud', ['JavaScript']],
        ['GitHub JavaScript Actions', ['GitHub', 'JavaScript']],
        ['The JavaScript Graph', ['JavaScript']],
        ['CI JavaScript / CD', ['JavaScript']],
      ])('does not create artificial matches in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Valid overlapping aliases', () => {
      it.each([
        [
          'React Native, React Hook Form, React',
          ['React', 'React Hook Form', 'React Native'],
        ],
        [
          'React Testing Library, React Router',
          ['React Router', 'React Testing Library'],
        ],
        ['React Query and React', ['React', 'TanStack Query']],
        [
          'Django REST Framework and Django',
          ['Django', 'Django REST Framework'],
        ],
        [
          'Django REST Framework and REST API',
          ['Django REST Framework', 'REST API'],
        ],
        ['ASP.NET and .NET', ['.NET', 'ASP.NET']],
        ['Tailwind CSS and CSS', ['CSS', 'Tailwind CSS']],
        ['JavaScript, Java Script, Java', ['Java', 'JavaScript']],
        ['PostgreSQL, PSQL, SQL', ['PostgreSQL', 'SQL']],
        [
          'Node.js (Nest), React (Next)',
          ['NestJS', 'Next.js', 'Node.js', 'React'],
        ],
      ])('preserves valid independent skills in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Deduplication with overlapping skills', () => {
      it.each([
        ['Redux Saga, Redux Saga, Redux-Saga', ['Redux Saga']],
        ['React Native, React Native, React', ['React', 'React Native']],
        ['React Query, TanStack Query, React', ['React', 'TanStack Query']],
        ['Redux Toolkit, Redux Toolkit, Redux', ['Redux', 'Redux Toolkit']],
        ['Node.js, NodeJS, Node JS, NestJS', ['NestJS', 'Node.js']],
      ])('deduplicates overlapping aliases in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Compound alias boundary protection', () => {
    describe('Invalid compound suffixes', () => {
      it.each([
        'React.jsЖ',
        'React.jsΩ',
        'React.js2',
        'React.js_',
        'React-JSЖ',

        'Vue.jsЖ',
        'Vue.jsΩ',
        'Vue-JSЖ',

        'Express.jsЖ',
        'Express-JSЖ',

        'Ethers.jsЖ',
        'Ethers.js2',

        'Phaser.jsЖ',
        'Phaser.js_',

        'Tailwind-CSSЖ',
      ])('rejects partial compound match in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Invalid compound prefixes', () => {
      it.each([
        'ЖNode-JS',
        'ЖNest-JS',
        'ЖNext-JS',
        'ЖPixi-JS',
        'ЖThree-JS',

        'ЖReact-JS',
        'ЖVue-JS',
        'ЖExpress-JS',

        'ΩNode-JS',
        'myNode-JS',

        'ЖTailwind-CSS',
        'myTailwind-CSS',
      ])('rejects orphaned compound suffix in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Valid compound and punctuation boundaries', () => {
      it.each([
        ['React.js', ['React']],
        ['React-JS', ['React']],
        ['Vue-JS', ['Vue.js']],
        ['Express-JS', ['Express']],
        ['Tailwind-CSS', ['Tailwind CSS']],

        ['JS-based', ['JavaScript']],
        ['CSS-based', ['CSS']],

        ['React-Node.js', ['Node.js', 'React']],
        ['React.js/Node.js', ['Node.js', 'React']],

        ['React JSX', ['React']],
        ['React JSON', ['React']],

        ['JS/TS', ['JavaScript', 'TypeScript']],
      ])('preserves valid compound boundaries in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Independent valid skill mentions', () => {
      it.each([
        ['React.jsЖ and React', ['React']],
        ['React.jsЖ and TypeScript', ['TypeScript']],
        ['ЖNode-JS and JS', ['JavaScript']],
        ['ЖNode-JS and Docker', ['Docker']],
        ['Express-JSЖ and Node.js', ['Node.js']],
        ['Vue.jsЖ and Vue.js', ['Vue.js']],
        ['ЖTailwind-CSS and CSS', ['CSS']],
        ['Tailwind-CSSЖ and PostgreSQL', ['PostgreSQL']],
      ])('rejects only malformed compound in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Programming languages', () => {
    describe('Standard language names', () => {
      it.each([
        ['Scala', ['Scala']],
        ['Elixir', ['Elixir']],
        ['Dart', ['Dart']],
        ['PowerShell', ['PowerShell']],

        ['SCALA', ['Scala']],
        ['ELIXIR', ['Elixir']],
        ['DART', ['Dart']],
        ['powershell', ['PowerShell']],
      ])('extracts language alias "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Additional aliases', () => {
      it.each([
        ['Power Shell', ['PowerShell']],
        ['Power-Shell', ['PowerShell']],
        ['PowerShell scripting', ['PowerShell']],
        ['Scala developer', ['Scala']],
        ['Elixir programming language', ['Elixir']],
        ['Dart programming language', ['Dart']],
      ])('normalizes language alias "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myScala',
        'ScalaTest',
        'ScalaЖ',
        'ЖScala',

        'myElixir',
        'ElixirЖ',
        'ЖElixir',

        'Dartboard',
        'myDart',
        'DartЖ',
        'ЖDart',

        'PowerShellScript',
        'myPowerShell',
        'PowerShellЖ',
        'ЖPowerShell',
      ])('rejects partial language match "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Technology combinations', () => {
      it.each([
        ['Scala, Java, PostgreSQL', ['Java', 'PostgreSQL', 'Scala']],
        ['Elixir, PostgreSQL, Docker', ['Docker', 'Elixir', 'PostgreSQL']],
        ['Dart and Kotlin', ['Dart', 'Kotlin']],
        ['PowerShell, Linux, Docker', ['Docker', 'Linux', 'PowerShell']],
        [
          'TypeScript, JavaScript, Scala',
          ['JavaScript', 'Scala', 'TypeScript'],
        ],
        ['Scala, SCALA, Scala', ['Scala']],
        ['Досвід розробки на Elixir', ['Elixir']],
        ['Досвід автоматизації через PowerShell', ['PowerShell']],
      ])('extracts independent languages in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Remaining languages and runtimes', () => {
    describe('Ruby', () => {
      it.each([
        'Ruby',
        'RUBY',
        'Ruby developer',
        'Experience with Ruby',
        'Ruby programming language',
        'Досвід розробки на Ruby',
      ])('extracts Ruby in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Ruby']);
      });

      it.each([
        'Ruby gemstone',
        'Ruby necklace',
        'Ruby red',
        'Natural ruby',
        'Synthetic ruby',
        'myRuby',
      ])('rejects invalid Ruby in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Bash', () => {
      it.each([
        'Bash',
        'BASH',
        'Bash scripting',
        'Bash scripts',
        'Experience with Bash',
        'Досвід написання Bash scripts',
      ])('extracts Bash in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Bash']);
      });

      it.each([
        'Birthday bash',
        'Christmas bash',
        'Bash your opponent',
        'Bash the door',
        'Bash someone',
        'Bash into the wall',
      ])('rejects invalid Bash in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Elixir negative context', () => {
      it.each([
        'Elixir of life',
        'Elixir of youth',
        'Elixir of immortality',
        'Magic elixir',
        'Healing elixir',
        'Herbal elixir',
      ])('rejects invalid Elixir in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Dart negative context', () => {
      it.each([
        'Throw a dart',
        'Throwing the dart',
        'Poison dart',
        'Dart board',
        'Dart tournament',
        'Dart across the room',
      ])('rejects invalid Dart in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Deno', () => {
      it.each([
        'Deno',
        'DENO',
        'Deno runtime',
        'Experience with Deno',
        'Backend development using Deno',
        'Досвід роботи з Deno',
      ])('extracts Deno in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual(['Deno']);
      });

      it.each(['myDeno', 'DenoЖ', 'ЖDeno', 'Deno2'])(
        'rejects partial Deno in "%s"',
        (input) => {
          expect(extractor.extract(input)).toEqual([]);
        },
      );
    });

    describe('Bun positive context', () => {
      it.each([
        ['Bun runtime', ['Bun']],
        ['Bun package manager', ['Bun']],
        ['Bun bundler', ['Bun']],
        ['Bun test runner', ['Bun']],
        ['Bun.sh', ['Bun']],
        ['JavaScript runtime Bun', ['Bun', 'JavaScript']],
        ['Node.js / Bun', ['Bun', 'Node.js']],
        ['Bun and Deno', ['Bun', 'Deno']],
        ['Bun, TypeScript', ['Bun', 'TypeScript']],
        ['Node.js та Bun', ['Bun', 'Node.js']],
      ])('extracts contextual Bun in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Bun',
        'Hot bun',
        'Sweet bun',
        'Steamed bun',
        'Cinnamon bun',
        'Bun recipe',
        'Bun hairstyle',
        'Burger bun',
      ])('rejects ambiguous Bun in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('C positive context', () => {
      it.each([
        ['C programming', ['C']],
        ['C programming language', ['C']],
        ['C language', ['C']],
        ['C developer', ['C']],
        ['C compiler', ['C']],
        ['Embedded C', ['C']],
        ['Written in C', ['C']],
        ['Experience with C', ['C']],
        ['C/C++', ['C', 'C++']],
        ['C++/C', ['C', 'C++']],
        ['C and Rust', ['C', 'Rust']],
        ['C, C#', ['C', 'C#']],
      ])('extracts contextual C in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'C',
        'c programming',
        'Vitamin C',
        'Grade C',
        'Class C',
        'Category C',
        'Hepatitis C',
        'Option C',
        'Plan C',
        'C-level executive',
        'C-suite leadership',
        'Section C',
      ])('rejects ambiguous C in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Existing language compatibility', () => {
      it.each([
        ['C++', ['C++']],
        ['C#', ['C#']],
        ['C# and C++', ['C#', 'C++']],
        ['C programming, C++, C#', ['C', 'C#', 'C++']],
        ['Ruby, Elixir, Dart, Scala', ['Dart', 'Elixir', 'Ruby', 'Scala']],
        ['Bash, PowerShell, Linux', ['Bash', 'Linux', 'PowerShell']],
        ['Node.js, Bun runtime, Deno', ['Bun', 'Deno', 'Node.js']],
        ['Vitamin C and TypeScript', ['TypeScript']],
        ['Ruby gemstone. Experience with Ruby.', ['Ruby']],
        ['Birthday bash. Experience with Bash.', ['Bash']],
        ['Hot bun. Experience with Bun runtime.', ['Bun']],
        ['Grade C. Experience with C programming.', ['C']],
      ])('preserves language compatibility in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Frontend frameworks and state management', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Nuxt.js', ['Nuxt', 'NuxtJS', 'Nuxt.js']],
        ['Svelte', ['Svelte', 'SVELTE', 'svelte']],
        ['SvelteKit', ['SvelteKit', 'Svelte Kit', 'Svelte-Kit']],
        ['SolidJS', ['SolidJS', 'Solid.js', 'Solid-JS']],
        ['jQuery', ['jQuery', 'JQUERY', 'jquery']],
        ['Alpine.js', ['Alpine.js', 'AlpineJS', 'Alpine-JS']],
        ['RxJS', ['RxJS', 'Rx.js', 'Rx JS']],
        ['Zustand', ['Zustand', 'ZUSTAND', 'zustand']],
        ['MobX', ['MobX', 'MOBX', 'mobx']],
        ['Pinia', ['Pinia', 'PINIA', 'pinia']],
        ['Vuex', ['Vuex', 'VUEX', 'vuex']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myNuxt',
        'NuxtJSЖ',

        'mySvelte',
        'SvelteKit2',
        'ЖSvelteKit',

        'SolidJS_',
        'mySolidJS',

        'myjQuery',
        'jQueryЖ',

        'Alpine',

        'myRxJS',
        'RxJSЖ',

        'ZustandStore',
        'MobXState',

        'PiniaЖ',
        'Vuex2',
      ])('rejects invalid frontend skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'Nuxt.jsЖ',
        'ЖNuxt-JS',
        'ЖAlpine-JS',
        'ЖSolid-JS',
        'ЖRx-JS',

        'Svelte-KitЖ',
        'Nuxt-JS2',
        'myAlpine.js',
        'ЖSolid.js',
        'Rx.js_',
      ])('rejects malformed compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Frontend technology combinations', () => {
      it.each([
        ['Angular, TypeScript, RxJS', ['Angular', 'RxJS', 'TypeScript']],
        [
          'Vue.js, Nuxt.js, Pinia, Vuex',
          ['Nuxt.js', 'Pinia', 'Vue.js', 'Vuex'],
        ],
        ['SvelteKit and Svelte', ['Svelte', 'SvelteKit']],
        ['React, Zustand, MobX', ['MobX', 'React', 'Zustand']],
        ['SolidJS and JS', ['JavaScript', 'SolidJS']],
        ['Alpine.js and jQuery', ['Alpine.js', 'jQuery']],
        ['Nuxt.jsЖ and Nuxt', ['Nuxt.js']],
        ['ЖRx-JS and JS', ['JavaScript']],
      ])('extracts frontend stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - UI and component libraries', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Material UI', ['Material UI', 'Material-UI', 'MUI']],
        ['Ant Design', ['Ant Design', 'Ant-Design', 'antd']],
        ['Chakra UI', ['Chakra UI', 'Chakra-UI', 'ChakraUI']],
        ['shadcn/ui', ['shadcn/ui', 'shadcn', 'shadcn-ui']],
        ['Radix UI', ['Radix UI', 'Radix-UI', 'RadixUI']],
        ['Bootstrap', ['Bootstrap', 'BOOTSTRAP', 'bootstrap']],
        ['Storybook', ['Storybook', 'STORYBOOK', 'storybook']],
        ['Framer Motion', ['Framer Motion', 'framer-motion', 'FRAMER MOTION']],
        [
          'Styled Components',
          ['Styled Components', 'styled-components', 'STYLED COMPONENTS'],
        ],
        ['React Select', ['React Select', 'react-select', 'REACT SELECT']],
        ['Recharts', ['Recharts', 'RECHARTS', 'recharts']],
        ['D3.js', ['D3', 'D3.js', 'D3JS']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myMUI',
        'MUIЖ',
        'myAntd',
        'AntdЖ',

        'Chakra',
        'Radix',
        'Framer',
        'Motion',

        'myBootstrap',
        'BootstrapЖ',

        'myStorybook',
        'Storybook2',

        'myRecharts',
        'RechartsЖ',

        'myD3',
        'D3JS2',
      ])('rejects invalid UI skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'D3.jsЖ',
        'D3-JS2',
        'ЖD3-JS',
        'myD3.js',

        'React-SelectЖ',
        'shadcn/uiЖ',
        'shadcn-ui2',
        'Жshadcn/ui',
      ])('rejects malformed UI compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Negative context validation', () => {
      it.each([
        'Bootstrap the application',
        'Bootstrap a project',
        'Bootstrap your business',
        'Statistical bootstrap',
        'Bootstrap sampling',

        "Children's storybook",
        'Illustrated storybook',
        'Bedtime storybook',
        'Storybook for children',
        'Storybook characters',

        'Vitamin D3',
        'D3 supplements',
        'D3 deficiency',
        'D3 capsules',
      ])('rejects non-technical context "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Valid technical context', () => {
      it.each([
        ['Bootstrap 5', ['Bootstrap']],
        ['Bootstrap CSS framework', ['Bootstrap', 'CSS']],
        ['Experience with Bootstrap', ['Bootstrap']],

        ['Storybook components', ['Storybook']],
        ['Storybook documentation', ['Storybook']],
        ['Experience with Storybook', ['Storybook']],

        ['D3 data visualization', ['D3.js']],
        ['D3.js charts', ['D3.js']],
        ['D3 JS', ['D3.js']],
        ['D3-JS', ['D3.js']],
      ])('preserves technical context "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('UI technology combinations', () => {
      it.each([
        [
          'React, Material UI, TypeScript',
          ['Material UI', 'React', 'TypeScript'],
        ],
        ['React and React Select', ['React', 'React Select']],
        ['React Select', ['React Select']],
        [
          'React, shadcn/ui, Radix UI, Tailwind CSS',
          ['Radix UI', 'React', 'Tailwind CSS', 'shadcn/ui'],
        ],
        [
          'Next.js, Framer Motion, Recharts',
          ['Framer Motion', 'Next.js', 'Recharts'],
        ],
        [
          'React, Styled Components, Storybook',
          ['React', 'Storybook', 'Styled Components'],
        ],
        ['Material UI, MUI, Material-UI', ['Material UI']],
        ['Ant Design, antd, Ant-Design', ['Ant Design']],
        ['D3.js and Recharts', ['D3.js', 'Recharts']],
        ['Bootstrap the application using React', ['React']],
        ['Vitamin D3. Experience with D3.js.', ['D3.js']],
        ['React-SelectЖ and React', ['React']],
      ])('extracts UI technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Additional frontend technologies', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Axios', ['Axios', 'AXIOS', 'axios']],
        ['SWR', ['SWR', 'swr', 'useSWR', 'UseSWR']],
        ['Formik', ['Formik', 'FORMIK', 'formik']],
        ['Astro', ['Astro', 'Astro.js', 'AstroJS', 'Astro JS', 'Astro-JS']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Yup positive context', () => {
      it.each([
        ['Yup schema', ['Yup']],
        ['Yup validation', ['Yup']],
        ['Yup resolver', ['Yup']],
        ['Validation with Yup', ['Yup']],
        ['Formik and Yup', ['Formik', 'Yup']],
        ['Yup / Zod', ['Yup', 'Zod']],
        ['React Hook Form + Yup', ['React Hook Form', 'Yup']],
        ['Yup and Formik', ['Formik', 'Yup']],
      ])('extracts contextual Yup in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Yup',
        'yup',
        'Yup, that works',
        'Yup, we can do it',
        'Yup, sure',
        'Yup, of course',
      ])('rejects ambiguous Yup in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and compound boundaries', () => {
      it.each([
        'myAxios',
        'AxiosЖ',

        'mySWR',
        'SWR2',
        'useSWR2',

        'myFormik',
        'FormikЖ',

        'myAstro',
        'AstroJS2',
        'Astro.jsЖ',
        'ЖAstro-JS',

        'myYup',
        'Yup2',
      ])('rejects invalid frontend skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Negative context validation', () => {
      it.each([
        'Astro Bot',
        'Astro photography',
        'Astro telescope',

        'SWR meter',
        'Radio SWR',
        'SWR readings',
      ])('rejects non-technical context "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Frontend technology combinations', () => {
      it.each([
        ['React, Axios, SWR', ['Axios', 'React', 'SWR']],
        ['React, Formik and Yup', ['Formik', 'React', 'Yup']],
        ['Astro, React, TypeScript', ['Astro', 'React', 'TypeScript']],
        ['React Hook Form, Yup, Zod', ['React Hook Form', 'Yup', 'Zod']],
        ['Yup, we can do it. Formik and Yup', ['Formik', 'Yup']],
        ['Astro.jsЖ and Astro', ['Astro']],
        ['SWR meter. React and SWR', ['React', 'SWR']],
      ])('extracts frontend stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Node.js and .NET ecosystem', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Fastify', ['Fastify', 'FASTIFY', 'fastify']],
        ['Koa', ['Koa', 'Koa.js', 'KoaJS', 'Koa JS', 'Koa-JS']],
        ['Hono', ['Hono', 'Hono.js', 'HonoJS', 'Hono JS', 'Hono-JS']],
        ['tRPC', ['tRPC', 'TRPC', 'trpc']],
        ['BullMQ', ['BullMQ', 'Bull MQ', 'Bull-MQ']],
        [
          'ASP.NET Core',
          ['ASP.NET Core', 'ASPNET Core', 'ASP NET Core', 'ASP.NET-Core'],
        ],
        [
          'Entity Framework',
          ['Entity Framework', 'ENTITY FRAMEWORK', 'Entity-Framework'],
        ],
        [
          'Entity Framework Core',
          [
            'Entity Framework Core',
            'Entity-Framework-Core',
            'EF Core',
            'EF-Core',
          ],
        ],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myFastify',
        'FastifyЖ',

        'myKoa',
        'KoaJS2',

        'myHono',
        'HonoJSЖ',

        'myTRPC',
        'tRPC2',

        'BullMQWorker',
        'BullMQЖ',

        'myEntity Framework',
        'Entity FrameworkЖ',

        'EF',
        'myEF Core',
        'EF Core2',
      ])('rejects invalid backend skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'Koa.jsЖ',
        'ЖKoa-JS',
        'Koa-JS2',

        'Hono.jsЖ',
        'ЖHono-JS',
        'Hono-JS_',

        'ASP.NET-CoreЖ',
        'Entity-Framework-CoreЖ',
      ])('rejects malformed backend compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Negative context validation', () => {
      it.each([
        'Koa wood',
        'Koa tree',
        'Koa furniture',
        'Koa guitar',
        'Hawaiian koa',
        'Acacia koa',
      ])('rejects non-technical context "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Valid technical context', () => {
      it.each([
        ['Fastify framework', ['Fastify']],
        ['Koa framework', ['Koa']],
        ['Koa middleware', ['Koa']],
        ['Hono framework', ['Hono']],
        ['tRPC endpoints', ['tRPC']],
        ['BullMQ queues', ['BullMQ']],
        ['EF Core migrations', ['Entity Framework Core']],
        ['ASP.NET Core developer', ['ASP.NET Core']],
      ])('preserves technical context "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Overlapping backend technologies', () => {
      it.each([
        ['ASP.NET Core and ASP.NET', ['ASP.NET', 'ASP.NET Core']],
        ['ASP.NET Core and .NET', ['.NET', 'ASP.NET Core']],
        ['ASP.NET Core, ASP.NET, .NET', ['.NET', 'ASP.NET', 'ASP.NET Core']],
        ['Entity Framework Core', ['Entity Framework Core']],
        [
          'Entity Framework and EF Core',
          ['Entity Framework', 'Entity Framework Core'],
        ],
        [
          'Entity Framework Core and Entity Framework',
          ['Entity Framework', 'Entity Framework Core'],
        ],
        ['Entity Framework Core, EF Core, EF-Core', ['Entity Framework Core']],
        ['Koa JS and JS', ['JavaScript', 'Koa']],
        ['Hono-JS and JS', ['Hono', 'JavaScript']],
      ])('resolves backend overlaps in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Backend technology combinations', () => {
      it.each([
        ['Node.js, Fastify, TypeScript', ['Fastify', 'Node.js', 'TypeScript']],
        ['Node.js, Koa, PostgreSQL', ['Koa', 'Node.js', 'PostgreSQL']],
        ['NestJS, BullMQ, Redis', ['BullMQ', 'NestJS', 'Redis']],
        ['Next.js, tRPC, Prisma', ['Next.js', 'Prisma', 'tRPC']],
        ['Hono, Bun runtime, TypeScript', ['Bun', 'Hono', 'TypeScript']],
        [
          'C#, ASP.NET Core, EF Core',
          ['ASP.NET Core', 'C#', 'Entity Framework Core'],
        ],
        [
          'ASP.NET Core, PostgreSQL, Docker',
          ['ASP.NET Core', 'Docker', 'PostgreSQL'],
        ],
        ['Fastify, Express, NestJS', ['Express', 'Fastify', 'NestJS']],
        ['Koa wood. Experience with Koa.js.', ['Koa']],
        ['ЖHono-JS and JS', ['JavaScript']],
        ['ASP.NET-CoreЖ and ASP.NET', ['ASP.NET']],
        [
          'Досвід роботи з ASP.NET Core та EF Core',
          ['ASP.NET Core', 'Entity Framework Core'],
        ],
      ])('extracts backend technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Java, Python and Ruby ecosystem', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Spring Boot', ['Spring Boot', 'Spring-Boot', 'SpringBoot']],
        ['Flask', ['Flask', 'FLASK', 'flask']],
        ['Celery', ['Celery', 'CELERY', 'celery']],
        ['Ruby on Rails', ['Ruby on Rails', 'Ruby-on-Rails', 'RUBY ON RAILS']],
        ['Sidekiq', ['Sidekiq', 'SIDEKIQ', 'sidekiq']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Spring positive context', () => {
      it.each([
        ['Spring Framework', ['Spring']],
        ['Spring developer', ['Spring']],
        ['Spring MVC', ['Spring']],
        ['Spring Security', ['Spring']],
        ['Spring Data', ['Spring']],
        ['Spring Cloud', ['Spring']],
        ['Spring WebFlux', ['Spring']],
        ['Experience with Spring', ['Spring']],
        ['Java and Spring', ['Java', 'Spring']],
        ['Spring, Java', ['Java', 'Spring']],
        ['Kotlin / Spring', ['Kotlin', 'Spring']],
        ['Spring Boot and Spring', ['Spring', 'Spring Boot']],
      ])('extracts contextual Spring in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Spring',
        'spring',
        'Next spring',
        'Last spring',
        'Early spring',
        'Spring season',
        'Spring semester',
        'Spring break',
        'Spring water',
        'Spring flowers',
      ])('rejects ambiguous Spring in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('RoR positive context', () => {
      it.each([
        ['RoR developer', ['Ruby on Rails']],
        ['RoR framework', ['Ruby on Rails']],
        ['Experience with RoR', ['Ruby on Rails']],
        ['Ruby and RoR', ['Ruby', 'Ruby on Rails']],
        ['RoR, Sidekiq', ['Ruby on Rails', 'Sidekiq']],
      ])('extracts contextual RoR in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each(['RoR', 'ROR', 'Annual ROR', 'Financial ROR', 'Expected ROR'])(
        'rejects ambiguous RoR in "%s"',
        (input) => {
          expect(extractor.extract(input)).toEqual([]);
        },
      );
    });

    describe('Flask negative context', () => {
      it.each([
        'Laboratory flask',
        'Glass flask',
        'Vacuum flask',
        'Hip flask',
        'Flask of water',
        'Flask of coffee',
        'Flask filled with liquid',
      ])('rejects non-technical Flask in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Celery negative context', () => {
      it.each([
        'Fresh celery',
        'Chopped celery',
        'Organic celery',
        'Celery sticks',
        'Celery juice',
        'Celery soup',
        'Celery seeds',
      ])('rejects non-technical Celery in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Valid technical context', () => {
      it.each([
        ['Flask framework', ['Flask']],
        ['Flask applications', ['Flask']],
        ['Experience with Flask', ['Flask']],
        ['Celery tasks', ['Celery']],
        ['Celery workers', ['Celery']],
        ['Celery task queue', ['Celery']],
        ['Sidekiq workers', ['Sidekiq']],
        ['Ruby on Rails developer', ['Ruby on Rails']],
      ])('preserves technical context "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'mySpring',
        'SpringBoot2',
        'SpringBootЖ',

        'myFlask',
        'FlaskЖ',

        'myCelery',
        'Celery2',

        'mySidekiq',
        'SidekiqWorker',
        'SidekiqЖ',

        'myRuby on Rails',
        'myRoR',
      ])('rejects partial backend skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'Spring-BootЖ',
        'ЖSpring-Boot',
        'Spring-Boot2',

        'Ruby-on-RailsЖ',
        'Ruby-on-Rails2',
        'ЖRuby-on-Rails',
      ])('rejects malformed backend compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Overlapping backend technologies', () => {
      it.each([
        ['Java, Spring Boot', ['Java', 'Spring Boot']],
        ['Spring Framework and Spring Boot', ['Spring', 'Spring Boot']],
        ['Spring Boot, SpringBoot, Spring-Boot', ['Spring Boot']],
        ['Ruby on Rails', ['Ruby on Rails']],
        ['Ruby on Rails and Ruby', ['Ruby', 'Ruby on Rails']],
        ['Ruby and Ruby-on-Rails', ['Ruby', 'Ruby on Rails']],
        ['Ruby on Rails, Ruby-on-Rails', ['Ruby on Rails']],
      ])('resolves backend overlaps in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Backend technology combinations', () => {
      it.each([
        [
          'Java, Spring Boot, PostgreSQL',
          ['Java', 'PostgreSQL', 'Spring Boot'],
        ],
        [
          'Python, Flask, Celery, Redis',
          ['Celery', 'Flask', 'Python', 'Redis'],
        ],
        ['Python, Django, Celery', ['Celery', 'Django', 'Python']],
        [
          'Ruby on Rails, Sidekiq, PostgreSQL',
          ['PostgreSQL', 'Ruby on Rails', 'Sidekiq'],
        ],
        [
          'Ruby, RoR, Sidekiq, Redis',
          ['Redis', 'Ruby', 'Ruby on Rails', 'Sidekiq'],
        ],
        ['Kotlin, Spring Boot, Docker', ['Docker', 'Kotlin', 'Spring Boot']],
        ['Next spring. Experience with Spring Framework.', ['Spring']],
        ['Laboratory flask. Python and Flask.', ['Flask', 'Python']],
        ['Fresh celery. Django and Celery.', ['Celery', 'Django']],
        ['Ruby-on-RailsЖ and Ruby', ['Ruby']],
        ['Spring-BootЖ and Java', ['Java']],
        ['Досвід роботи з Java та Spring Boot', ['Java', 'Spring Boot']],
      ])('extracts backend technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Go and Elixir ecosystem', () => {
    describe('Gin positive context', () => {
      it.each([
        ['Gin framework', ['Gin']],
        ['Gin web framework', ['Gin']],
        ['Go and Gin', ['Gin', 'Go']],
        ['Gin, Golang', ['Gin', 'Go']],
        ['Go Gin', ['Gin', 'Go']],
        ['gin-gonic/gin', ['Gin']],
        ['github.com/gin-gonic/gin', ['Gin']],
      ])('extracts contextual Gin in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Gin',
        'Gin tonic',
        'Gin and tonic',
        'London dry gin',
        'Gin cocktail',
        'myGin',
      ])('rejects ambiguous Gin in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Fiber positive context', () => {
      it.each([
        ['Fiber framework', ['Fiber']],
        ['Fiber web framework', ['Fiber']],
        ['Go and Fiber', ['Fiber', 'Go']],
        ['Fiber, Golang', ['Fiber', 'Go']],
        ['Go Fiber', ['Fiber', 'Go']],
        ['GoFiber', ['Fiber']],
        ['github.com/gofiber/fiber', ['Fiber']],
      ])('extracts contextual Fiber in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Fiber',
        'Dietary fiber',
        'Fiber optic cable',
        'Carbon fiber',
        'Fiber supplement',
        'myFiber',
      ])('rejects ambiguous Fiber in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Phoenix positive context', () => {
      it.each([
        ['Phoenix framework', ['Phoenix']],
        ['Phoenix LiveView', ['Phoenix']],
        ['Phoenix developer', ['Phoenix']],
        ['Elixir and Phoenix', ['Elixir', 'Phoenix']],
        ['Phoenix, Elixir', ['Elixir', 'Phoenix']],
        ['Elixir Phoenix', ['Elixir', 'Phoenix']],
        ['Elixir web framework Phoenix', ['Elixir', 'Phoenix']],
      ])('extracts contextual Phoenix in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Phoenix',
        'Phoenix, Arizona',
        'Phoenix city',
        'Mythical phoenix',
        'Phoenix bird',
        'myPhoenix',
      ])('rejects ambiguous Phoenix in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'GinЖ',
        'ЖGin',
        'Fiber2',
        'GoFiberЖ',
        'Phoenix_',
        'myPhoenixFramework',
      ])('rejects partial backend skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed package aliases', () => {
      it.each([
        'Жgin-gonic/gin framework',
        'gin-gonic/ginЖ',
        'Жgofiber/fiber framework',
        'gofiber/fiberЖ',
      ])('rejects malformed package alias "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Backend technology combinations', () => {
      it.each([
        ['Go, Gin framework, Fiber framework', ['Fiber', 'Gin', 'Go']],
        ['Golang, gin-gonic/gin, PostgreSQL', ['Gin', 'Go', 'PostgreSQL']],
        ['Elixir, Phoenix, PostgreSQL', ['Elixir', 'Phoenix', 'PostgreSQL']],
        ['Gin and tonic. Go and Gin.', ['Gin', 'Go']],
        ['Dietary fiber. Go and Fiber.', ['Fiber', 'Go']],
        ['Phoenix, Arizona. Elixir and Phoenix.', ['Elixir', 'Phoenix']],
        ['Gin and tonic. TypeScript', ['TypeScript']],
        ['GoFiber and Fiber framework', ['Fiber']],
      ])('extracts backend technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Databases and search engines', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['MariaDB', ['MariaDB', 'Maria DB', 'Maria-DB']],
        [
          'Microsoft SQL Server',
          ['Microsoft SQL Server', 'SQL Server', 'MSSQL', 'MS SQL', 'MS-SQL'],
        ],
        [
          'Oracle Database',
          ['Oracle Database', 'Oracle DB', 'Oracle-Database'],
        ],
        ['DynamoDB', ['DynamoDB', 'Dynamo DB', 'Dynamo-DB']],
        [
          'Elasticsearch',
          ['Elasticsearch', 'Elastic Search', 'Elastic-Search'],
        ],
        ['OpenSearch', ['OpenSearch', 'OPENSEARCH', 'opensearch']],
        ['Cassandra', ['Cassandra', 'CASSANDRA', 'cassandra']],
        ['ClickHouse', ['ClickHouse', 'Click House', 'Click-House']],
        ['Neo4j', ['Neo4j', 'NEO4J', 'neo4j']],
        ['Mongoose', ['Mongoose', 'MONGOOSE', 'mongoose']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Oracle positive context', () => {
      it.each([
        ['Oracle RDBMS', ['Oracle Database']],
        ['Oracle SQL', ['Oracle Database', 'SQL']],
        ['Database: Oracle', ['Oracle Database']],
        ['Oracle and PostgreSQL', ['Oracle Database', 'PostgreSQL']],
        ['MySQL, Oracle', ['MySQL', 'Oracle Database']],
        ['Oracle / MariaDB', ['MariaDB', 'Oracle Database']],
      ])('extracts contextual Oracle in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Oracle',
        'Oracle Cloud',
        'Oracle Corporation',
        'Oracle ERP',
        'Oracle of Delphi',
        'Ancient oracle',
        'Blockchain oracle',
        'Decentralized oracle',
        'Price oracle',
        'Data oracle',
      ])('rejects ambiguous Oracle in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Negative context validation', () => {
      it.each([
        'Cassandra of Troy',
        'Cassandra mythology',
        'Mythological Cassandra',
        'Cassandra syndrome',

        'Wild mongoose',
        'Indian mongoose',
        'Mongoose habitat',
        'Mongoose species',
      ])('rejects non-technical context "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myMariaDB',
        'MariaDBЖ',

        'myMSSQL',
        'MSSQL2',

        'myOracle',
        'myDynamoDB',
        'DynamoDBЖ',

        'Elastic',
        'ElasticsearchClient',
        'myOpenSearch',

        'Cassandra2',
        'ClickHouseЖ',
        'Neo4j2',
        'myMongoose',
      ])('rejects partial database skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'SQL-ServerЖ',
        'ЖSQL-Server',
        'Microsoft-SQL-ServerЖ',
        'ЖMS-SQL',
        'Oracle-DatabaseЖ',
        'ЖOracle-DB',
      ])('rejects malformed database compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Overlapping database technologies', () => {
      it.each([
        ['Microsoft SQL Server', ['Microsoft SQL Server']],
        ['SQL Server and SQL', ['Microsoft SQL Server', 'SQL']],
        ['MS SQL and SQL', ['Microsoft SQL Server', 'SQL']],
        ['Microsoft SQL Server, MSSQL, MS SQL', ['Microsoft SQL Server']],
        ['MySQL Server', ['MySQL']],
        ['PostgreSQL, MySQL, SQL', ['MySQL', 'PostgreSQL', 'SQL']],
        ['Oracle Database and SQL', ['Oracle Database', 'SQL']],
        ['Oracle Database, Oracle DB', ['Oracle Database']],
      ])('resolves database overlaps in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Database technology combinations', () => {
      it.each([
        ['Node.js, MongoDB, Mongoose', ['MongoDB', 'Mongoose', 'Node.js']],
        [
          'C#, ASP.NET Core, MSSQL',
          ['ASP.NET Core', 'C#', 'Microsoft SQL Server'],
        ],
        ['PostgreSQL, MariaDB, MySQL', ['MariaDB', 'MySQL', 'PostgreSQL']],
        ['AWS, DynamoDB, TypeScript', ['AWS', 'DynamoDB', 'TypeScript']],
        [
          'Elasticsearch, OpenSearch, Redis',
          ['Elasticsearch', 'OpenSearch', 'Redis'],
        ],
        ['Apache Cassandra and ClickHouse', ['Cassandra', 'ClickHouse']],
        ['Neo4j, PostgreSQL, Redis', ['Neo4j', 'PostgreSQL', 'Redis']],
        ['Blockchain oracle using Solidity', ['Solidity']],
        ['Wild mongoose. MongoDB and Mongoose.', ['MongoDB', 'Mongoose']],
        ['SQL-ServerЖ and SQL', ['SQL']],
      ])('extracts database technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Message brokers and streaming', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['RabbitMQ', ['RabbitMQ', 'Rabbit MQ', 'Rabbit-MQ']],
        ['Apache Kafka', ['Apache Kafka', 'Apache-Kafka', 'Kafka']],
        [
          'NATS',
          [
            'NATS',
            'nats',
            'NATS.io',
            'NATS Streaming',
            'NATS JetStream',
            'NATS-JetStream',
          ],
        ],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myRabbitMQ',
        'RabbitMQЖ',
        'RabbitMQWorker',

        'myKafka',
        'KafkaЖ',
        'Kafka2',

        'myNATS',
        'NATSЖ',
        'NATS2',
      ])('rejects partial messaging skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'ЖApache-Kafka',
        'Apache-KafkaЖ',
        'NATS.ioЖ',
        'NATS-JetStream2',
        'ЖNATS-Streaming',
      ])('rejects malformed messaging compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Negative context validation', () => {
      it.each([
        'Franz Kafka',
        'Writer Kafka',
        'Kafka novels',
        "Kafka's literary works",

        'Washington Nats',
        'Nats baseball',
        'Nats fans',
        'Nats stadium',
      ])('rejects non-technical context "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Messaging technology combinations', () => {
      it.each([
        ['NestJS, RabbitMQ, PostgreSQL', ['NestJS', 'PostgreSQL', 'RabbitMQ']],
        [
          'Java, Spring Boot, Apache Kafka',
          ['Apache Kafka', 'Java', 'Spring Boot'],
        ],
        ['Go, NATS, PostgreSQL', ['Go', 'NATS', 'PostgreSQL']],
        ['RabbitMQ, Kafka, NATS', ['Apache Kafka', 'NATS', 'RabbitMQ']],
        ['Redis, BullMQ, RabbitMQ', ['BullMQ', 'RabbitMQ', 'Redis']],
        ['Apache Kafka, Kafka, Apache-Kafka', ['Apache Kafka']],
        ['Franz Kafka. Experience with Kafka.', ['Apache Kafka']],
        ['NATS.ioЖ and NATS', ['NATS']],
      ])('extracts messaging technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Blockchain networks and ecosystems', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Solana', ['Solana', 'SOLANA', 'solana']],
        ['Bitcoin', ['Bitcoin', 'BITCOIN', 'bitcoin']],
        ['Arbitrum', ['Arbitrum', 'ARBITRUM', 'arbitrum']],
        ['Optimism', ['OP Mainnet', 'OP-Mainnet']],
        [
          'BNB Chain',
          [
            'BNB Chain',
            'BNB-Chain',
            'BNB Smart Chain',
            'BNB-Smart-Chain',
            'Binance Smart Chain',
          ],
        ],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Positive blockchain context', () => {
      it.each([
        // Polygon
        ['Polygon blockchain', ['Polygon']],
        ['Polygon PoS', ['Polygon']],
        ['Ethereum and Polygon', ['Ethereum', 'Polygon']],
        ['Polygon / Arbitrum', ['Arbitrum', 'Polygon']],
        ['Deploy smart contracts on Polygon', ['Polygon']],

        // Optimism
        ['Optimism network', ['Optimism']],
        ['Optimism rollup', ['Optimism']],
        ['Ethereum and Optimism', ['Ethereum', 'Optimism']],
        ['Optimism / Arbitrum', ['Arbitrum', 'Optimism']],
        ['Deploy smart contracts on Optimism', ['Optimism']],

        // Base
        ['Base network', ['Base']],
        ['Base blockchain', ['Base']],
        ['Ethereum and Base', ['Base', 'Ethereum']],
        ['Base / Arbitrum', ['Arbitrum', 'Base']],
        ['Deploy smart contracts on Base', ['Base']],

        // Avalanche
        ['Avalanche blockchain', ['Avalanche']],
        ['Avalanche C-Chain', ['Avalanche']],
        ['Avalanche network', ['Avalanche']],
        ['Solana and Avalanche', ['Avalanche', 'Solana']],
        ['Deploy smart contracts on Avalanche', ['Avalanche']],
      ])(
        'extracts contextual blockchain network in "%s"',
        (input, expected) => {
          expect(extractor.extract(input)).toEqual(expected);
        },
      );
    });

    describe('Negative blockchain context', () => {
      it.each([
        // Polygon
        'Polygon',
        'Regular polygon',
        'Convex polygon',
        'Polygon rendering',
        'Polygon geometry',
        'Polygon mesh',

        // Optimism
        'Optimism',
        'Cautious optimism',
        'Growing optimism',
        'Optimism and enthusiasm',
        'Optimism about the future',
        'Optimism and confidence',

        // Base
        'Base',
        'Code base',
        'Customer base',
        'User base',
        'Base salary',
        'Base URL',

        // Avalanche
        'Avalanche',
        'Snow avalanche',
        'Mountain avalanche',
        'Avalanche warning',
        'Avalanche of requests',
        'Avalanche rescue',
      ])('rejects non-technical network context "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'mySolana',
        'SolanaЖ',
        'Bitcoin2',
        'myBitcoin',
        'ArbitrumЖ',
        'myArbitrum',
        'Polygon2',
        'myOptimism',
        'BaseЖ',
        'Avalanche_',
        'myBNB Chain',
        'BNB Chain2',
      ])('rejects partial blockchain skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Blockchain technology combinations', () => {
      it.each([
        ['Solidity, EVM, Arbitrum', ['Arbitrum', 'EVM', 'Solidity']],
        [
          'Polygon, Ethereum, Base, Arbitrum',
          ['Arbitrum', 'Base', 'Ethereum', 'Polygon'],
        ],
        ['Solana and Avalanche, Bitcoin', ['Avalanche', 'Bitcoin', 'Solana']],
        ['BNB Chain and Ethereum', ['BNB Chain', 'Ethereum']],
        ['Base salary. Deploy smart contracts on Base.', ['Base']],
        ['Polygon rendering. Ethereum and Polygon.', ['Ethereum', 'Polygon']],
        [
          'Optimism is important. Ethereum and Optimism.',
          ['Ethereum', 'Optimism'],
        ],
        ['Snow avalanche. Avalanche blockchain.', ['Avalanche']],
        ['React, Three.js, Polygon rendering', ['React', 'Three.js']],
        ['Polygon and Base', []],
      ])('extracts blockchain technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Web3 SDKs and infrastructure', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Web3.js', ['Web3.js', 'Web3JS', 'Web3 JS', 'Web3-JS']],
        [
          'Chainlink',
          ['Chainlink', 'CHAINLINK', 'Chainlink Functions', 'Chainlink VRF'],
        ],
        [
          'WalletConnect',
          ['WalletConnect', 'Wallet Connect', 'Wallet-Connect'],
        ],
        ['ConnectKit', ['ConnectKit', 'Connect Kit', 'Connect-Kit']],
        ['RainbowKit', ['RainbowKit', 'Rainbow Kit', 'Rainbow-Kit']],
        ['Pinata', ['Pinata', 'Piñata', 'PINATA']],
        ['Infura', ['Infura', 'INFURA', 'infura']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Anchor positive context', () => {
      it.each([
        ['Anchor framework', ['Anchor']],
        ['Anchor programs', ['Anchor']],
        ['Anchor IDL', ['Anchor']],
        ['Anchor accounts', ['Anchor']],
        ['Solana and Anchor', ['Anchor', 'Solana']],
        ['Anchor, Solana', ['Anchor', 'Solana']],
        ['Rust / Anchor', ['Anchor', 'Rust']],
        ['Solana framework Anchor', ['Anchor', 'Solana']],
      ])('extracts contextual Anchor in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Anchor',
        'anchor',
        'Ship anchor',
        'Boat anchor',
        'Anchor text',
        'Anchor tag',
        'Anchor point',
        'News anchor',
      ])('rejects ambiguous Anchor in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Alchemy positive context', () => {
      it.each([
        ['Alchemy SDK', ['Alchemy']],
        ['Alchemy API', ['Alchemy']],
        ['Alchemy RPC provider', ['Alchemy']],
        ['Alchemy node provider', ['Alchemy']],
        ['Ethereum and Alchemy', ['Alchemy', 'Ethereum']],
        ['Alchemy, Infura', ['Alchemy', 'Infura']],
        ['Viem / Alchemy', ['Alchemy', 'Viem']],
        ['RPC provider: Alchemy', ['Alchemy']],
      ])('extracts contextual Alchemy in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Alchemy',
        'Ancient alchemy',
        'Medieval alchemy',
        'Spiritual alchemy',
        'Alchemy of life',
        'Alchemy game',
      ])('rejects ambiguous Alchemy in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Pinata negative context', () => {
      it.each([
        'Birthday piñata',
        'Party pinata',
        'Paper piñata',
        'Break the piñata',
        'Pinata filled with candy',
      ])('rejects non-technical Pinata in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'Web3',
        'Web3 developer',
        'myWeb3JS',
        'ChainlinkЖ',
        'myChainlink',
        'WalletConnector',
        'WalletConnect2',
        'ConnectKitЖ',
        'myRainbowKit',
        'Pinata2',
        'InfuraЖ',
        'myInfura',
      ])('rejects partial Web3 skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'Web3.jsЖ',
        'Web3-JS2',
        'ЖWeb3-JS',
        'myWeb3.js',
        'Web3.js_',
        'Web3-JSΩ',
      ])('rejects malformed Web3 compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Web3 technology combinations', () => {
      it.each([
        ['Solidity, Chainlink, Foundry', ['Chainlink', 'Foundry', 'Solidity']],
        [
          'React, Wagmi, Viem, RainbowKit',
          ['RainbowKit', 'React', 'Viem', 'Wagmi'],
        ],
        [
          'Next.js, ConnectKit, WalletConnect',
          ['ConnectKit', 'Next.js', 'WalletConnect'],
        ],
        ['Solana, Rust, Anchor', ['Anchor', 'Rust', 'Solana']],
        ['IPFS, Pinata, Solidity', ['IPFS', 'Pinata', 'Solidity']],
        ['Ethereum, Alchemy, Infura', ['Alchemy', 'Ethereum', 'Infura']],
        ['Web3.js, Ethers.js, Viem', ['Ethers.js', 'Viem', 'Web3.js']],
        ['HTML anchor tag. Solana and Anchor.', ['Anchor', 'HTML', 'Solana']],
        ['Medieval alchemy. Ethereum and Alchemy.', ['Alchemy', 'Ethereum']],
        ['Anchor and Alchemy', []],
      ])('extracts Web3 technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Smart contract languages, security and standards', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Yul', ['Yul', 'YUL', 'yul']],
        ['Vyper', ['Vyper', 'VYPER', 'vyper']],
        ['ERC-4626', ['ERC-4626', 'ERC4626', 'ERC 4626']],
        ['EIP-712', ['EIP-712', 'EIP712', 'EIP 712']],
        ['EIP-2612', ['EIP-2612', 'EIP2612', 'EIP 2612']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Slither positive context', () => {
      it.each([
        ['Slither static analyzer', ['Slither']],
        ['Slither static analysis', ['Slither']],
        ['Slither detectors', ['Slither']],
        ['Static analyzer: Slither', ['Slither']],
        ['Solidity and Slither', ['Slither', 'Solidity']],
        ['Slither / Foundry', ['Foundry', 'Slither']],
      ])('extracts contextual Slither in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Slither',
        'slither',
        'Snake can slither',
        'Slither across the floor',
        'Slither through the grass',
      ])('rejects ambiguous Slither in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Echidna positive context', () => {
      it.each([
        ['Echidna fuzzer', ['Echidna']],
        ['Echidna fuzzing', ['Echidna']],
        ['Echidna fuzz testing', ['Echidna']],
        ['Smart contract fuzzer: Echidna', ['Echidna']],
        ['Echidna, Foundry', ['Echidna', 'Foundry']],
        ['Solidity and Echidna', ['Echidna', 'Solidity']],
      ])('extracts contextual Echidna in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Echidna',
        'Wild echidna',
        'Australian echidna',
        'Echidna habitat',
        'Echidna species',
      ])('rejects ambiguous Echidna in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and numeric boundaries', () => {
      it.each([
        'mySlither',
        'Slither2',

        'myEchidna',
        'EchidnaЖ',

        'myYul',
        'Yul2',

        'myVyper',
        'VyperЖ',

        'ERC-46260',
        'ERC-4626Ж',
        'myERC-4626',

        'EIP-7120',
        'EIP-712_',

        'EIP-26120',
        'EIP-2612Ж',
        'myEIP2612',
      ])('rejects partial smart contract skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode standard aliases', () => {
      it.each([
        ['ERC–4626', ['ERC-4626']],
        ['ERC—4626', ['ERC-4626']],
        ['EIP–712', ['EIP-712']],
        ['EIP—2612', ['EIP-2612']],
      ])('normalizes Unicode separators in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Smart contract technology combinations', () => {
      it.each([
        ['Solidity, Yul, Vyper', ['Solidity', 'Vyper', 'Yul']],
        [
          'Solidity, Slither, Foundry, Echidna',
          ['Echidna', 'Foundry', 'Slither', 'Solidity'],
        ],
        [
          'Foundry, Hardhat, Certora, Slither',
          ['Certora', 'Foundry', 'Hardhat', 'Slither'],
        ],
        [
          'ERC-20, ERC-721, ERC-1155, ERC-4626',
          ['ERC-1155', 'ERC-20', 'ERC-4626', 'ERC-721'],
        ],
        ['EIP-712 and EIP-2612', ['EIP-2612', 'EIP-712']],
        [
          'Solidity, OpenZeppelin, ERC-4626',
          ['ERC-4626', 'OpenZeppelin', 'Solidity'],
        ],
        ['ERC4626, ERC 4626, ERC-4626', ['ERC-4626']],
        ['Snake can slither. Solidity and Slither.', ['Slither', 'Solidity']],
        ['Wild echidna. Foundry and Echidna.', ['Echidna', 'Foundry']],
        ['Slither and Echidna', []],
      ])(
        'extracts smart contract technology stack in "%s"',
        (input, expected) => {
          expect(extractor.extract(input)).toEqual(expected);
        },
      );
    });
  });

  describe('Dictionary expansion - Infrastructure and CI/CD', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Terraform', ['Terraform', 'TERRAFORM', 'terraform']],
        ['Ansible', ['Ansible', 'ANSIBLE', 'ansible']],
        ['Nginx', ['Nginx', 'NGINX', 'nginx']],
        [
          'Apache HTTP Server',
          ['Apache HTTP Server', 'Apache HTTPD', 'Apache Web Server', 'httpd'],
        ],
        ['Jenkins', ['Jenkins', 'JENKINS', 'jenkins']],
        [
          'GitLab CI',
          ['GitLab CI', 'GitLab-CI', 'GitLab CI/CD', 'GitLab-CI/CD'],
        ],
        [
          'Docker Compose',
          ['Docker Compose', 'Docker-Compose', 'docker-compose'],
        ],
        ['Prometheus', ['Prometheus', 'PROMETHEUS', 'prometheus']],
        ['Grafana', ['Grafana', 'GRAFANA', 'grafana']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Helm positive context', () => {
      it.each([
        ['Helm charts', ['Helm']],
        ['Helm releases', ['Helm']],
        ['Helm package manager', ['Helm']],
        ['Kubernetes and Helm', ['Helm', 'Kubernetes']],
        ['Helm, Kubernetes', ['Helm', 'Kubernetes']],
        ['K8s / Helm', ['Helm', 'Kubernetes']],
        ['Kubernetes package manager Helm', ['Helm', 'Kubernetes']],
      ])('extracts contextual Helm in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Helm',
        'helm',
        'At the helm',
        'Take the helm',
        'Ship helm',
        'Helm of the ship',
      ])('rejects ambiguous Helm in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Negative context validation', () => {
      it.each([
        'Mr. Jenkins',
        'Dr. Jenkins',
        'Jenkins family',

        'Mythological Prometheus',
        'Prometheus mythology',
        'Prometheus movie',
      ])('rejects non-technical context "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myTerraform',
        'TerraformЖ',

        'Ansible2',
        'myAnsible',

        'myNginx',
        'NginxЖ',

        'Apache',
        'httpd2',

        'JenkinsЖ',
        'myHelm',

        'Prometheus2',
        'GrafanaЖ',
      ])('rejects partial infrastructure skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'Docker-ComposeЖ',
        'Docker-Compose2',
        'ЖDocker-Compose',

        'GitLab-CIЖ',
        'ЖGitLab-CI/CD',
        'GitLab-CI/CD2',
      ])('rejects malformed infrastructure compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Infrastructure technology combinations', () => {
      it.each([
        ['Terraform, Ansible, AWS', ['AWS', 'Ansible', 'Terraform']],
        [
          'Docker, Docker Compose, Kubernetes',
          ['Docker', 'Docker Compose', 'Kubernetes'],
        ],
        [
          'Kubernetes, Helm charts, Prometheus, Grafana',
          ['Grafana', 'Helm', 'Kubernetes', 'Prometheus'],
        ],
        ['GitLab CI/CD and CI/CD', ['CI/CD', 'GitLab CI']],
        [
          'Jenkins, GitHub Actions, GitLab CI',
          ['GitHub Actions', 'GitLab CI', 'Jenkins'],
        ],
        ['Nginx, Apache HTTP Server', ['Apache HTTP Server', 'Nginx']],
        [
          'Apache Kafka and Apache HTTP Server',
          ['Apache HTTP Server', 'Apache Kafka'],
        ],
        ['Docker-ComposeЖ and Docker', ['Docker']],
        ['Prometheus mythology. Prometheus monitoring.', ['Prometheus']],
        ['At the helm. Kubernetes and Helm.', ['Helm', 'Kubernetes']],
      ])(
        'extracts infrastructure technology stack in "%s"',
        (input, expected) => {
          expect(extractor.extract(input)).toEqual(expected);
        },
      );
    });
  });

  describe('Dictionary expansion - Hosting and version control', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Vercel', ['Vercel', 'VERCEL', 'vercel']],
        ['Cloudflare', ['Cloudflare', 'CLOUDFLARE', 'cloudflare']],
        ['Netlify', ['Netlify', 'NETLIFY', 'netlify']],
        ['DigitalOcean', ['DigitalOcean', 'Digital Ocean', 'Digital-Ocean']],
        ['GitHub', ['GitHub', 'GITHUB', 'github']],
        ['GitLab', ['GitLab', 'GITLAB', 'gitlab']],
        ['Bitbucket', ['Bitbucket', 'BITBUCKET', 'bitbucket']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Render positive context', () => {
      it.each([
        ['Render hosting', ['Render']],
        ['Render cloud platform', ['Render']],
        ['Deploy to Render', ['Render']],
        ['Hosted on Render', ['Render']],
        ['Render and Vercel', ['Render', 'Vercel']],
        ['Netlify / Render', ['Netlify', 'Render']],
        ['Hosting: Render', ['Render']],
        ['Deployment on Render', ['Render']],
      ])('extracts contextual Render in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });

      it.each([
        'Render',
        'render',
        'Render components',
        'Render the page',
        'Server-side render',
        'Render the UI',
        'Render props',
        'Render images',
      ])('rejects ambiguous Render in "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myVercel',
        'VercelЖ',

        'myCloudflare',
        'Cloudflare2',

        'NetlifyЖ',
        'DigitalOcean2',

        'myGitHub',
        'GitLabЖ',

        'myBitbucket',
        'Render2',
      ])('rejects partial hosting skill "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Repository URLs', () => {
      it.each([
        ['github.com/gin-gonic/gin', ['Gin']],
        ['github.com/gofiber/fiber', ['Fiber']],
        ['github.com/example/project', []],
        ['gitlab.com/example/project', []],
        ['bitbucket.org/example/project', []],
      ])(
        'does not infer platform experience from URL "%s"',
        (input, expected) => {
          expect(extractor.extract(input)).toEqual(expected);
        },
      );
    });

    describe('Overlapping platform technologies', () => {
      it.each([
        ['GitHub Actions', ['GitHub Actions']],
        ['GitHub Copilot', ['GitHub Copilot']],
        ['GitLab CI/CD', ['GitLab CI']],
        ['GitHub and GitHub Actions', ['GitHub', 'GitHub Actions']],
        ['GitHub Copilot and GitHub', ['GitHub', 'GitHub Copilot']],
        ['GitLab and GitLab CI/CD', ['GitLab', 'GitLab CI']],
        ['GitHub-Actions', ['GitHub Actions']],
        ['GitHub-Copilot', ['GitHub Copilot']],
        [
          'GitHub Actions and GitHub Copilot',
          ['GitHub Actions', 'GitHub Copilot'],
        ],
      ])('resolves platform overlaps in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Hosting technology combinations', () => {
      it.each([
        ['ЖGitHub-Actions', []],
        ['GitHub-CopilotЖ', []],
        ['GitLab-CI/CDЖ', []],
        ['React, Next.js, Vercel', ['Next.js', 'React', 'Vercel']],
        [
          'Node.js, Render hosting, PostgreSQL',
          ['Node.js', 'PostgreSQL', 'Render'],
        ],
        [
          'Git, GitHub, GitLab, Bitbucket',
          ['Bitbucket', 'Git', 'GitHub', 'GitLab'],
        ],
        [
          'Cloudflare, Netlify, DigitalOcean',
          ['Cloudflare', 'DigitalOcean', 'Netlify'],
        ],
        [
          'Render components using React. Deploy to Render.',
          ['React', 'Render'],
        ],
      ])('extracts hosting technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Package managers and build tools', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['npm', ['npm', 'NPM', 'Npm']],
        ['pnpm', ['pnpm', 'PNPM', 'Pnpm']],
        ['Turbopack', ['Turbopack', 'TURBOPACK', 'turbopack']],
        ['Turborepo', ['Turborepo', 'TURBOREPO', 'turborepo']],
        ['Nx', ['Nx', 'NX', 'nx']],
        ['Babel', ['Babel', 'BABEL', 'Babel.js']],
        ['SWC', ['SWC', 'swc', 'Swc']],
        ['esbuild', ['esbuild', 'ESBUILD', 'Esbuild']],
        ['Make', ['GNU Make', 'Makefile', 'Makefiles']],
        ['CMake', ['CMake', 'CMAKE', 'cmake']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Positive technical context', () => {
      it.each([
        // Yarn
        ['Yarn package manager', ['Yarn']],
        ['Yarn workspaces', ['Yarn']],
        ['Yarn, npm', ['Yarn', 'npm']],
        ['Yarn and pnpm', ['Yarn', 'pnpm']],
        ['Package manager: Yarn', ['Yarn']],

        // Rollup
        ['Rollup bundler', ['Rollup']],
        ['Rollup plugin', ['Rollup']],
        ['Vite and Rollup', ['Rollup', 'Vite']],
        ['Rollup, Webpack', ['Rollup', 'Webpack']],
        ['Bundler: Rollup', ['Rollup']],

        // Parcel
        ['Parcel bundler', ['Parcel']],
        ['Parcel build tool', ['Parcel']],
        ['Webpack and Parcel', ['Parcel', 'Webpack']],
        ['Parcel, esbuild', ['Parcel', 'esbuild']],
        ['Bundler: Parcel', ['Parcel']],

        // Make
        ['Make build tool', ['Make']],
        ['Make build system', ['Make']],
        ['CMake and Make', ['CMake', 'Make']],
        ['Make / CMake', ['CMake', 'Make']],
        ['Build tool: Make', ['Make']],
      ])('extracts contextual build tool in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Negative context validation', () => {
      it.each([
        // Yarn
        'Yarn',
        'Cotton yarn',
        'Wool yarn',
        'Knitting yarn',
        'Yarn balls',

        // Rollup
        'Rollup',
        'Optimistic rollup',
        'ZK rollup',
        'Rollup of transactions',
        'Rollup banner',

        // Parcel
        'Parcel',
        'Parcel delivery',
        'Postal parcel',
        'Parcel tracking',
        'Parcel of land',

        // Make
        'Make',
        'Make a decision',
        'Make sure',
        'Make it work',
        'Make changes',

        // Babel
        'Tower of Babel',
        'Babel tower',
        'Biblical Babel',
      ])('rejects non-technical build tool context "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'mynpm',
        'pnpm2',
        'YarnЖ',
        'Rollup2',
        'ParcelЖ',
        'Turbopack2',
        'myTurborepo',
        'NxWorkspace',
        'SWC2',
        'myesbuild',
        'CMakeLists',
        'Babel.jsЖ',
        'myBabel.js',
        'Makefile2',
      ])('rejects partial build tool "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Build tool technology combinations', () => {
      it.each([
        ['npm, pnpm, Yarn', ['Yarn', 'npm', 'pnpm']],
        ['Vite, Rollup, esbuild', ['Rollup', 'Vite', 'esbuild']],
        ['Webpack, Parcel, Babel', ['Babel', 'Parcel', 'Webpack']],
        [
          'Next.js, Turbopack, Turborepo',
          ['Next.js', 'Turbopack', 'Turborepo'],
        ],
        ['Nx, pnpm, TypeScript', ['Nx', 'TypeScript', 'pnpm']],
        ['CMake, GNU Make, C++', ['C++', 'CMake', 'Make']],
        ['Optimistic rollup. Ethereum and Solidity.', ['Ethereum', 'Solidity']],
        ['Make changes in React. Build tool: Make.', ['Make', 'React']],
        ['Babel.jsЖ and Babel', ['Babel']],
      ])('extracts build tool technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - Testing and code quality', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Mocha', ['Mocha.js', 'MOCHA.JS']],
        ['Chai', ['Chai.js', 'CHAI.JS']],
        ['Supertest', ['Supertest', 'Super Test', 'Super-Test']],
        ['Selenium', ['Selenium', 'SELENIUM', 'selenium']],
        ['Puppeteer', ['Puppeteer', 'PUPPETEER', 'puppeteer']],
        [
          'Testing Library',
          ['Testing Library', 'Testing-Library', 'TESTING LIBRARY'],
        ],
        ['JUnit', ['JUnit', 'JUNIT', 'junit']],
        ['Pytest', ['Pytest', 'PYTEST', 'pytest']],
        ['xUnit', ['xUnit', 'XUNIT', 'xUnit.net']],
        ['ESLint', ['ESLint', 'ES Lint', 'ES-Lint']],
        ['SonarQube', ['SonarQube', 'Sonar Qube', 'Sonar-Qube']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Positive technical context', () => {
      it.each([
        // Mocha
        ['Mocha test framework', ['Mocha']],
        ['Mocha test runner', ['Mocha']],
        ['Testing with Mocha', ['Mocha']],
        ['Jest and Mocha', ['Jest', 'Mocha']],
        ['Mocha, Chai.js', ['Chai', 'Mocha']],

        // Chai
        ['Chai assertion library', ['Chai']],
        ['Chai assertions', ['Chai']],
        ['Assertion library: Chai', ['Chai']],
        ['Chai and Supertest', ['Chai', 'Supertest']],
        ['Mocha.js and Chai', ['Chai', 'Mocha']],

        // Prettier
        ['Prettier code formatter', ['Prettier']],
        ['Prettier configuration', ['Prettier']],
        ['ESLint and Prettier', ['ESLint', 'Prettier']],
        ['Prettier, ESLint', ['ESLint', 'Prettier']],
        ['Code formatter: Prettier', ['Prettier']],
      ])('extracts contextual testing tool in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Negative ambiguous context', () => {
      it.each([
        // Mocha
        'Mocha',
        'Mocha coffee',
        'Iced mocha',
        'Mocha latte',
        'Chocolate mocha',

        // Chai
        'Chai',
        'Masala chai',
        'Chai tea',
        'Spiced chai',
        'Chai latte',

        // Prettier
        'Prettier',
        'Much prettier',
        'Even prettier',
        'Prettier than before',
        'Prettier design',
      ])('rejects ambiguous testing tool "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Negative context validation', () => {
      it.each([
        'Selenium deficiency',
        'Selenium supplements',
        'Dietary selenium',

        'Street puppeteer',
        'Traditional puppeteer',
        'Puppeteer performances',
      ])('rejects non-technical context "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myMocha',
        'ChaiЖ',
        'Supertest2',
        'mySelenium',
        'PuppeteerЖ',
        'myTesting Library',
        'JUnit2',
        'PytestЖ',
        'myxUnit',
        'ESLintЖ',
        'Prettier2',
        'SonarQubeЖ',
      ])('rejects partial testing tool "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'Mocha.jsЖ',
        'myMocha.js',
        'Chai.jsЖ',
        'ЖChai.js',
        'React-Testing-LibraryЖ',
        'ЖReact-Testing-Library',
        'Testing-Library2',
        'xUnit.netЖ',
      ])('rejects malformed testing compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Testing technology combinations and overlaps', () => {
      it.each([
        ['React Testing Library', ['React Testing Library']],
        ['React-Testing-Library', ['React Testing Library']],
        ['React and Testing Library', ['React', 'Testing Library']],
        ['React and React Testing Library', ['React', 'React Testing Library']],
        [
          'React Testing Library and Testing Library',
          ['React Testing Library', 'Testing Library'],
        ],
        ['.NET and xUnit.net', ['.NET', 'xUnit']],
        ['NestJS, Jest, Supertest', ['Jest', 'NestJS', 'Supertest']],
        ['Mocha.js, Chai, Supertest', ['Chai', 'Mocha', 'Supertest']],
        [
          'TypeScript, ESLint, Prettier, SonarQube',
          ['ESLint', 'Prettier', 'SonarQube', 'TypeScript'],
        ],
        [
          'Playwright, Selenium, Puppeteer, Cypress',
          ['Cypress', 'Playwright', 'Puppeteer', 'Selenium'],
        ],
        ['Python, Pytest, Java, JUnit', ['JUnit', 'Java', 'Pytest', 'Python']],
        ['Mocha and Chai', []],
      ])('extracts testing technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });

  describe('Dictionary expansion - AI and developer assistants', () => {
    describe('Standard aliases', () => {
      const cases: Array<[string, string[]]> = [
        ['Codex', ['OpenAI Codex', 'OpenAI-Codex', 'OPENAI CODEX']],
        [
          'MCP',
          [
            'Model Context Protocol',
            'Model-Context-Protocol',
            'MODEL CONTEXT PROTOCOL',
          ],
        ],
        ['LangChain', ['LangChain', 'Lang Chain', 'Lang-Chain']],
        ['LangGraph', ['LangGraph', 'Lang Graph', 'Lang-Graph']],
        ['OpenAI API', ['OpenAI API', 'OpenAI-API', 'OPENAI API']],
        ['Anthropic API', ['Anthropic API', 'Anthropic-API', 'ANTHROPIC API']],
        ['Ollama', ['Ollama', 'OLLAMA', 'ollama']],
        ['Hugging Face', ['Hugging Face', 'HuggingFace', 'Hugging-Face']],
      ];

      for (const [canonicalName, aliases] of cases) {
        it.each(aliases)(`normalizes "%s" to ${canonicalName}`, (input) => {
          expect(extractor.extract(input)).toEqual([canonicalName]);
        });
      }
    });

    describe('Positive technical context', () => {
      it.each([
        // Codex
        ['Codex CLI', ['Codex']],
        ['Codex coding agent', ['Codex']],
        ['Codex AI coding assistant', ['Codex']],
        ['Coding assistant: Codex', ['Codex']],
        ['Claude Code and Codex', ['Claude Code', 'Codex']],
        ['Codex, GitHub Copilot', ['Codex', 'GitHub Copilot']],

        // Windsurf
        ['Windsurf IDE', ['Windsurf']],
        ['Windsurf editor', ['Windsurf']],
        ['Windsurf AI editor', ['Windsurf']],
        ['Windsurf coding assistant', ['Windsurf']],
        ['AI editor: Windsurf', ['Windsurf']],
        ['Windsurf and Claude Code', ['Claude Code', 'Windsurf']],

        // Cline
        ['Cline extension', ['Cline']],
        ['Cline VS Code extension', ['Cline']],
        ['Cline coding agent', ['Cline']],
        ['Coding agent: Cline', ['Cline']],
        ['Cline and Claude Code', ['Claude Code', 'Cline']],
        ['GitHub Copilot / Cline', ['Cline', 'GitHub Copilot']],

        // MCP
        ['MCP server', ['MCP']],
        ['MCP client', ['MCP']],
        ['MCP tools', ['MCP']],
        ['MCP integrations', ['MCP']],
        ['MCP over stdio', ['MCP']],
        ['LangChain and MCP', ['LangChain', 'MCP']],
      ])('extracts contextual AI technology in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });

    describe('Negative ambiguous context', () => {
      it.each([
        // Codex
        'Codex',
        'Ancient codex',
        'Medieval codex',
        'Codex manuscripts',
        'Codex Alimentarius',

        // Windsurf
        'Windsurf',
        'Learn to windsurf',
        'Windsurf equipment',
        'Windsurf boards',
        'Windsurf lessons',

        // Cline
        'Cline',
        'Mr. Cline',
        'Dr. Cline',
        'Cline surname',
        'Cline family',

        // MCP
        'MCP',
        'MCP certification',
        'MCP exams',
        'MCP credentials',
        'MCP qualification',
      ])('rejects ambiguous AI technology "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Unicode and word boundaries', () => {
      it.each([
        'myCodex',
        'CodexЖ',
        'Windsurf2',
        'myCline',
        'MCPЖ',
        'LangChain2',
        'myLangGraph',
        'OpenAI',
        'Anthropic',
        'OllamaЖ',
        'HuggingFace2',
        'myHuggingFace',
      ])('rejects partial AI technology "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('Malformed compound aliases', () => {
      it.each([
        'ЖOpenAI-Codex CLI',
        'myOpenAI-Codex CLI',
        'OpenAI-CodexЖ',
        'OpenAI-Codex2',
      ])('rejects malformed AI compound "%s"', (input) => {
        expect(extractor.extract(input)).toEqual([]);
      });
    });

    describe('AI technology combinations', () => {
      it.each([
        [
          'OpenAI Codex, Claude Code, GitHub Copilot',
          ['Claude Code', 'Codex', 'GitHub Copilot'],
        ],
        [
          'Python, LangChain, LangGraph, Ollama',
          ['LangChain', 'LangGraph', 'Ollama', 'Python'],
        ],
        [
          'OpenAI API, LangChain, Hugging Face, Ollama',
          ['Hugging Face', 'LangChain', 'Ollama', 'OpenAI API'],
        ],
        ['OpenAI API and Anthropic API', ['Anthropic API', 'OpenAI API']],
        ['ChatGPT and OpenAI API', ['ChatGPT', 'OpenAI API']],
        [
          'MCP server, Claude Code, Cline extension',
          ['Claude Code', 'Cline', 'MCP'],
        ],
        ['Ancient codex. OpenAI Codex.', ['Codex']],
        ['MCP certification. MCP server.', ['MCP']],
        ['OpenAI-CodexЖ and Codex CLI', ['Codex']],
        ['Codex and Windsurf', []],
      ])('extracts AI technology stack in "%s"', (input, expected) => {
        expect(extractor.extract(input)).toEqual(expected);
      });
    });
  });
});
