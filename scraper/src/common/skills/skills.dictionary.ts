import { createSkillPattern } from './skill-pattern.js';

/** Canonical technology, alias expression and optional overlap priority. */
export interface SkillDefinition {
  name: string;
  pattern: RegExp;
  priority?: number;
}

/** Technology names and bounded aliases used across all vacancy providers. */
export const SKILLS_DICTIONARY: SkillDefinition[] = [
  // Specific technologies first
  {
    name: 'JavaScript',
    pattern: createSkillPattern(String.raw`java[\s-]?script`),
  },
  {
    name: 'React Native',
    pattern: createSkillPattern(String.raw`react[\s-]+native`),
  },
  {
    name: 'Redux Toolkit',
    pattern: createSkillPattern(String.raw`redux[\s-]+toolkit`),
  },
  {
    name: 'TanStack Query',
    pattern: createSkillPattern(String.raw`(?:tanstack|react)[\s-]+query`),
  },
  {
    name: 'React Router',
    pattern: createSkillPattern(String.raw`react[\s-]+router`),
  },
  {
    name: 'React Hook Form',
    pattern: createSkillPattern(String.raw`react[\s-]+hook[\s-]+form|rhf`),
  },
  {
    name: 'ASP.NET',
    pattern: createSkillPattern(String.raw`asp[.\s-]?net`),
  },
  {
    name: 'Django REST Framework',
    pattern: createSkillPattern(String.raw`django\s+rest\s+framework`),
  },

  // Programming languages
  {
    name: 'Java',
    pattern: createSkillPattern('java'),
  },
  {
    name: 'Python',
    pattern: createSkillPattern('python'),
  },
  {
    name: 'C#',
    pattern: createSkillPattern('c#', {
      forbiddenAfter: '+#',
    }),
  },
  {
    name: 'C++',
    pattern: createSkillPattern(String.raw`c\+\+`, {
      forbiddenAfter: '+',
    }),
  },
  {
    name: 'PHP',
    pattern: createSkillPattern('php'),
  },
  {
    name: 'Go',
    pattern: createSkillPattern('Golang|Go', {
      caseSensitive: true,
    }),
  },
  {
    name: 'Rust',
    pattern: createSkillPattern('rust'),
  },
  {
    name: 'Solidity',
    pattern: createSkillPattern('solidity'),
  },
  {
    name: 'Kotlin',
    pattern: createSkillPattern('kotlin'),
  },
  {
    name: 'Swift',
    pattern: createSkillPattern('swift'),
  },

  {
    name: 'Scala',
    pattern: createSkillPattern('scala'),
  },
  {
    name: 'Elixir',
    pattern: createSkillPattern('elixir'),
  },
  {
    name: 'Dart',
    pattern: createSkillPattern('dart'),
  },
  {
    name: 'PowerShell',
    pattern: createSkillPattern(String.raw`power[\s-]?shell`),
  },

  {
    name: 'Ruby',
    pattern: createSkillPattern('ruby'),
  },
  {
    name: 'Bash',
    pattern: createSkillPattern('bash'),
  },
  {
    name: 'Deno',
    pattern: createSkillPattern('deno'),
  },
  {
    name: 'Bun',
    pattern: createSkillPattern(String.raw`bun(?:\.sh)?`),
  },
  {
    name: 'C',
    pattern: createSkillPattern('C', {
      caseSensitive: true,
      forbiddenAfter: '+#',
    }),
  },

  // Frontend
  {
    name: 'Next.js',
    pattern: createSkillPattern(String.raw`next[.\s-]?js`),
  },
  {
    name: 'React Testing Library',
    pattern: createSkillPattern(String.raw`react[\s-]+testing[\s-]+library`),
  },
  {
    name: 'React',
    pattern: createSkillPattern(String.raw`react(?:[.\s-]?js)?`),
  },
  {
    name: 'Angular',
    pattern: createSkillPattern('angular'),
  },
  {
    name: 'Vue.js',
    pattern: createSkillPattern(String.raw`vue(?:[.\s-]?js)?`),
  },
  {
    name: 'Nuxt.js',
    pattern: createSkillPattern(String.raw`nuxt(?:[.\s-]?js)?`),
  },
  {
    name: 'Svelte',
    pattern: createSkillPattern('svelte'),
  },
  {
    name: 'SvelteKit',
    pattern: createSkillPattern(String.raw`svelte[\s-]?kit`),
  },
  {
    name: 'SolidJS',
    pattern: createSkillPattern(String.raw`solid[.\s-]?js`),
  },
  {
    name: 'jQuery',
    pattern: createSkillPattern('jquery'),
  },
  {
    name: 'Alpine.js',
    pattern: createSkillPattern(String.raw`alpine[.\s-]?js`),
  },
  {
    name: 'RxJS',
    pattern: createSkillPattern(String.raw`rx[.\s-]?js`),
  },
  {
    name: 'Zustand',
    pattern: createSkillPattern('zustand'),
  },
  {
    name: 'MobX',
    pattern: createSkillPattern('mobx'),
  },
  {
    name: 'Pinia',
    pattern: createSkillPattern('pinia'),
  },
  {
    name: 'Vuex',
    pattern: createSkillPattern('vuex'),
  },
  {
    name: 'Redux',
    pattern: createSkillPattern('redux'),
  },
  {
    name: 'HTML',
    pattern: createSkillPattern('html5?'),
  },
  {
    name: 'SCSS',
    pattern: createSkillPattern('scss|sass'),
  },
  {
    name: 'Tailwind CSS',
    pattern: createSkillPattern(String.raw`tailwind(?:[\s-]?css)?`),
  },
  {
    name: 'CSS',
    pattern: createSkillPattern('css3?'),
  },
  {
    name: 'Vite',
    pattern: createSkillPattern('vite'),
  },
  {
    name: 'Webpack',
    pattern: createSkillPattern('webpack'),
  },
  {
    name: 'Zod',
    pattern: createSkillPattern('zod'),
  },
  {
    name: 'Material UI',
    pattern: createSkillPattern(String.raw`material[\s-]+ui|mui`),
  },
  {
    name: 'Ant Design',
    pattern: createSkillPattern(String.raw`ant[\s-]+design|antd`),
  },
  {
    name: 'Chakra UI',
    pattern: createSkillPattern(String.raw`chakra[\s-]?ui`),
  },
  {
    name: 'shadcn/ui',
    pattern: createSkillPattern(String.raw`shadcn(?:[/\s-]ui)?`),
  },
  {
    name: 'Radix UI',
    pattern: createSkillPattern(String.raw`radix[\s-]?ui`),
  },
  {
    name: 'Bootstrap',
    pattern: createSkillPattern('bootstrap'),
  },
  {
    name: 'Storybook',
    pattern: createSkillPattern('storybook'),
  },
  {
    name: 'Framer Motion',
    pattern: createSkillPattern(String.raw`framer[\s-]+motion`),
  },
  {
    name: 'Styled Components',
    pattern: createSkillPattern(String.raw`styled[\s-]+components`),
  },
  {
    name: 'React Select',
    pattern: createSkillPattern(String.raw`react[\s-]+select`),
  },
  {
    name: 'Recharts',
    pattern: createSkillPattern('recharts'),
  },
  {
    name: 'D3.js',
    pattern: createSkillPattern(String.raw`d3(?:[.\s-]?js)?`),
  },
  {
    name: 'Pixi.js',
    pattern: createSkillPattern(String.raw`pixi[.\s-]?js`),
  },
  {
    name: 'Three.js',
    pattern: createSkillPattern(String.raw`three[.\s-]?js`),
  },
  {
    name: 'GSAP',
    pattern: createSkillPattern('gsap'),
  },
  {
    name: 'Phaser',
    pattern: createSkillPattern(String.raw`phaser(?:\.js)?`),
  },
  {
    name: 'RTK Query',
    pattern: createSkillPattern(String.raw`rtk[\s-]+query`),
  },
  {
    name: 'Redux Saga',
    pattern: createSkillPattern(String.raw`redux[\s-]+saga`),
  },
  {
    name: 'Axios',
    pattern: createSkillPattern('axios'),
  },
  {
    name: 'SWR',
    pattern: createSkillPattern('swr|useswr'),
  },
  {
    name: 'Formik',
    pattern: createSkillPattern('formik'),
  },
  {
    name: 'Yup',
    pattern: createSkillPattern('yup'),
  },
  {
    name: 'Astro',
    pattern: createSkillPattern(String.raw`astro(?:[.\s-]?js)?`),
  },

  // Backend
  {
    name: 'Node.js',
    pattern: createSkillPattern(String.raw`node[.\s-]?js`),
  },
  {
    name: 'NestJS',
    pattern: createSkillPattern(String.raw`nest[.\s-]?js`),
  },
  {
    name: 'Express',
    pattern: createSkillPattern(String.raw`express(?:[.\s-]?js)?`),
  },
  {
    name: '.NET',
    pattern: createSkillPattern(String.raw`\.net`),
  },
  {
    name: 'Django',
    pattern: createSkillPattern('django'),
  },
  {
    name: 'FastAPI',
    pattern: createSkillPattern('fastapi'),
  },
  {
    name: 'Laravel',
    pattern: createSkillPattern('laravel'),
  },
  {
    name: 'Symfony',
    pattern: createSkillPattern('symfony'),
  },
  {
    name: 'REST API',
    pattern: createSkillPattern(String.raw`rest(?:ful)?(?:\s+apis?)?`),
  },
  {
    name: 'GraphQL',
    pattern: createSkillPattern('graphql'),
  },
  {
    name: 'WebSockets',
    pattern: createSkillPattern(String.raw`web[\s-]?sockets?`),
  },
  {
    name: 'gRPC',
    pattern: createSkillPattern('grpc'),
  },
  {
    name: 'Socket.IO',
    pattern: createSkillPattern(String.raw`socket[.\s-]?io`),
  },
  {
    name: 'JWT',
    pattern: createSkillPattern('jwt'),
  },
  {
    name: 'OAuth',
    pattern: createSkillPattern(String.raw`oauth(?:\s?2(?:\.0)?)?`),
  },
  {
    name: 'RBAC',
    pattern: createSkillPattern('rbac'),
  },
  {
    name: 'SQLAlchemy',
    pattern: createSkillPattern('sqlalchemy'),
  },

  {
    name: 'Fastify',
    pattern: createSkillPattern('fastify'),
  },
  {
    name: 'Koa',
    pattern: createSkillPattern(String.raw`koa(?:[.\s-]?js)?`),
  },
  {
    name: 'Hono',
    pattern: createSkillPattern(String.raw`hono(?:[.\s-]?js)?`),
  },
  {
    name: 'tRPC',
    pattern: createSkillPattern('trpc'),
  },
  {
    name: 'BullMQ',
    pattern: createSkillPattern(String.raw`bull[\s-]?mq`),
  },
  {
    name: 'ASP.NET Core',
    pattern: createSkillPattern(String.raw`asp[.\s-]?net[\s-]+core`),
  },
  {
    name: 'Entity Framework',
    pattern: createSkillPattern(String.raw`entity[\s-]+framework`),
  },
  {
    name: 'Entity Framework Core',
    pattern: createSkillPattern(
      String.raw`entity[\s-]+framework[\s-]+core|ef[\s-]+core`,
    ),
  },

  {
    name: 'Spring',
    pattern: createSkillPattern('spring'),
  },
  {
    name: 'Spring Boot',
    pattern: createSkillPattern(String.raw`spring[\s-]?boot`),
  },
  {
    name: 'Flask',
    pattern: createSkillPattern('flask'),
  },
  {
    name: 'Celery',
    pattern: createSkillPattern('celery'),
  },
  {
    name: 'Ruby on Rails',
    pattern: createSkillPattern(String.raw`ruby[\s-]+on[\s-]+rails|ror`),
  },
  {
    name: 'Sidekiq',
    pattern: createSkillPattern('sidekiq'),
  },

  {
    name: 'Gin',
    pattern: createSkillPattern(String.raw`gin-gonic/gin|gin`),
  },
  {
    name: 'Fiber',
    pattern: createSkillPattern(String.raw`gofiber/fiber|gofiber|fiber`),
  },
  {
    name: 'Phoenix',
    pattern: createSkillPattern('phoenix'),
  },

  // Databases and ORM
  {
    name: 'PostgreSQL',
    pattern: createSkillPattern('postgresql|postgres|psql'),
  },
  {
    name: 'MySQL',
    pattern: createSkillPattern('mysql'),
  },
  {
    name: 'MongoDB',
    pattern: createSkillPattern('mongodb'),
  },
  {
    name: 'Redis',
    pattern: createSkillPattern('redis'),
  },
  {
    name: 'SQLite',
    pattern: createSkillPattern('sqlite'),
  },
  {
    name: 'SQL',
    pattern: createSkillPattern('sql'),
  },
  {
    name: 'Prisma',
    pattern: createSkillPattern('prisma'),
  },
  {
    name: 'TypeORM',
    pattern: createSkillPattern('typeorm'),
  },
  {
    name: 'Sequelize',
    pattern: createSkillPattern('sequelize'),
  },
  {
    name: 'Drizzle',
    pattern: createSkillPattern(String.raw`drizzle(?:\s+orm)?`),
  },
  {
    name: 'Supabase',
    pattern: createSkillPattern('supabase'),
  },
  {
    name: 'Firebase',
    pattern: createSkillPattern('firebase'),
  },

  {
    name: 'MariaDB',
    pattern: createSkillPattern(String.raw`maria[\s-]?db`),
  },
  {
    name: 'Microsoft SQL Server',
    pattern: createSkillPattern(
      String.raw`(?:microsoft[\s-]+)?sql[\s-]+server|ms[\s-]?sql`,
    ),
  },
  {
    name: 'Oracle Database',
    pattern: createSkillPattern(String.raw`oracle[\s-]+(?:database|db)|oracle`),
  },
  {
    name: 'DynamoDB',
    pattern: createSkillPattern(String.raw`dynamo[\s-]?db`),
  },
  {
    name: 'Elasticsearch',
    pattern: createSkillPattern(String.raw`elastic[\s-]?search`),
  },
  {
    name: 'OpenSearch',
    pattern: createSkillPattern('opensearch'),
  },
  {
    name: 'Cassandra',
    pattern: createSkillPattern('cassandra'),
  },
  {
    name: 'ClickHouse',
    pattern: createSkillPattern(String.raw`click[\s-]?house`),
  },
  {
    name: 'Neo4j',
    pattern: createSkillPattern('neo4j'),
  },
  {
    name: 'Mongoose',
    pattern: createSkillPattern('mongoose'),
  },

  {
    name: 'RabbitMQ',
    pattern: createSkillPattern(String.raw`rabbit[\s-]?mq`),
  },
  {
    name: 'Apache Kafka',
    pattern: createSkillPattern(String.raw`(?:apache[\s-]+)?kafka`),
  },
  {
    name: 'NATS',
    pattern: createSkillPattern(
      String.raw`nats(?:\.io|[\s-]+(?:streaming|jetstream))?`,
    ),
  },

  // Blockchain
  {
    name: 'Ethereum',
    pattern: createSkillPattern('ethereum'),
  },
  {
    name: 'EVM',
    pattern: createSkillPattern('evm'),
  },
  {
    name: 'Foundry',
    pattern: createSkillPattern('foundry'),
  },
  {
    name: 'Hardhat',
    pattern: createSkillPattern('hardhat'),
  },
  {
    name: 'OpenZeppelin',
    pattern: createSkillPattern('openzeppelin'),
  },
  {
    name: 'Ethers.js',
    pattern: createSkillPattern(String.raw`ethers(?:\.js|js)?`),
  },
  {
    name: 'Wagmi',
    pattern: createSkillPattern('wagmi'),
  },
  {
    name: 'Viem',
    pattern: createSkillPattern('viem'),
  },
  {
    name: 'Subsquid',
    pattern: createSkillPattern('subsquid'),
  },
  {
    name: 'The Graph',
    pattern: createSkillPattern(String.raw`the\s+graph`),
  },
  {
    name: 'Certora',
    pattern: createSkillPattern('certora'),
  },
  {
    name: 'IPFS',
    pattern: createSkillPattern('ipfs'),
  },
  {
    name: 'ERC-20',
    pattern: createSkillPattern(String.raw`erc[\s-]?20`),
  },
  {
    name: 'ERC-721',
    pattern: createSkillPattern(String.raw`erc[\s-]?721`),
  },
  {
    name: 'ERC-1155',
    pattern: createSkillPattern(String.raw`erc[\s-]?1155`),
  },

  {
    name: 'Solana',
    pattern: createSkillPattern('solana'),
  },
  {
    name: 'Bitcoin',
    pattern: createSkillPattern('bitcoin'),
  },
  {
    name: 'Arbitrum',
    pattern: createSkillPattern('arbitrum'),
  },
  {
    name: 'Polygon',
    pattern: createSkillPattern('polygon'),
  },
  {
    name: 'Optimism',
    pattern: createSkillPattern(String.raw`optimism|op[\s-]+mainnet`),
  },
  {
    name: 'Base',
    pattern: createSkillPattern('base'),
  },
  {
    name: 'BNB Chain',
    pattern: createSkillPattern(
      String.raw`bnb[\s-]+(?:smart[\s-]+)?chain|binance[\s-]+smart[\s-]+chain`,
    ),
  },
  {
    name: 'Avalanche',
    pattern: createSkillPattern('avalanche'),
  },

  {
    name: 'Web3.js',
    pattern: createSkillPattern(String.raw`web3[.\s-]?js`),
  },
  {
    name: 'Anchor',
    pattern: createSkillPattern('anchor'),
  },
  {
    name: 'Chainlink',
    pattern: createSkillPattern('chainlink'),
  },
  {
    name: 'WalletConnect',
    pattern: createSkillPattern(String.raw`wallet[\s-]?connect`),
  },
  {
    name: 'ConnectKit',
    pattern: createSkillPattern(String.raw`connect[\s-]?kit`),
  },
  {
    name: 'RainbowKit',
    pattern: createSkillPattern(String.raw`rainbow[\s-]?kit`),
  },
  {
    name: 'Pinata',
    pattern: createSkillPattern('pi[nñ]ata'),
  },
  {
    name: 'Alchemy',
    pattern: createSkillPattern('alchemy'),
  },
  {
    name: 'Infura',
    pattern: createSkillPattern('infura'),
  },

  {
    name: 'Slither',
    pattern: createSkillPattern('slither'),
  },
  {
    name: 'Echidna',
    pattern: createSkillPattern('echidna'),
  },
  {
    name: 'Yul',
    pattern: createSkillPattern('yul'),
  },
  {
    name: 'Vyper',
    pattern: createSkillPattern('vyper'),
  },

  {
    name: 'ERC-4626',
    pattern: createSkillPattern(String.raw`erc[\s-]?4626`),
  },
  {
    name: 'EIP-712',
    pattern: createSkillPattern(String.raw`eip[\s-]?712`),
  },
  {
    name: 'EIP-2612',
    pattern: createSkillPattern(String.raw`eip[\s-]?2612`),
  },

  // DevOps and infrastructure
  {
    name: 'Docker',
    pattern: createSkillPattern('docker'),
  },
  {
    name: 'Kubernetes',
    pattern: createSkillPattern('kubernetes|k8s'),
  },
  {
    name: 'AWS',
    pattern: createSkillPattern('aws'),
  },
  {
    name: 'Azure',
    pattern: createSkillPattern('azure'),
  },
  {
    name: 'Google Cloud',
    pattern: createSkillPattern(String.raw`google\s+cloud|gcp`),
  },
  {
    name: 'Git',
    pattern: createSkillPattern('git'),
  },

  {
    name: 'GitHub Actions',
    pattern: createSkillPattern(String.raw`github[\s-]+actions`),
  },

  {
    name: 'CI/CD',
    pattern: createSkillPattern(String.raw`ci\s*/\s*cd`),
  },
  {
    name: 'Linux',
    pattern: createSkillPattern('linux'),
  },

  {
    name: 'Docker Compose',
    pattern: createSkillPattern(String.raw`docker[\s-]+compose`),
  },
  {
    name: 'Terraform',
    pattern: createSkillPattern('terraform'),
  },
  {
    name: 'Ansible',
    pattern: createSkillPattern('ansible'),
  },
  {
    name: 'Nginx',
    pattern: createSkillPattern('nginx'),
  },
  {
    name: 'Apache HTTP Server',
    pattern: createSkillPattern(
      String.raw`apache[\s-]+(?:http[\s-]+server|httpd|web[\s-]+server)|httpd`,
    ),
  },
  {
    name: 'Jenkins',
    pattern: createSkillPattern('jenkins'),
  },
  {
    name: 'GitLab CI',
    pattern: createSkillPattern(String.raw`gitlab[\s-]+ci(?:\s*/\s*cd)?`),
  },
  {
    name: 'Helm',
    pattern: createSkillPattern('helm'),
  },
  {
    name: 'Prometheus',
    pattern: createSkillPattern('prometheus'),
  },
  {
    name: 'Grafana',
    pattern: createSkillPattern('grafana'),
  },

  {
    name: 'Vercel',
    pattern: createSkillPattern('vercel'),
  },
  {
    name: 'Render',
    pattern: createSkillPattern('render'),
  },
  {
    name: 'Cloudflare',
    pattern: createSkillPattern('cloudflare'),
  },
  {
    name: 'Netlify',
    pattern: createSkillPattern('netlify'),
  },
  {
    name: 'DigitalOcean',
    pattern: createSkillPattern(String.raw`digital[\s-]?ocean`),
  },
  {
    name: 'GitHub',
    pattern: createSkillPattern('github'),
  },
  {
    name: 'GitLab',
    pattern: createSkillPattern('gitlab'),
  },
  {
    name: 'Bitbucket',
    pattern: createSkillPattern('bitbucket'),
  },

  {
    name: 'npm',
    pattern: createSkillPattern('npm'),
  },
  {
    name: 'pnpm',
    pattern: createSkillPattern('pnpm'),
  },
  {
    name: 'Yarn',
    pattern: createSkillPattern('yarn'),
  },
  {
    name: 'Rollup',
    pattern: createSkillPattern('rollup'),
  },
  {
    name: 'Parcel',
    pattern: createSkillPattern('parcel'),
  },
  {
    name: 'Turbopack',
    pattern: createSkillPattern('turbopack'),
  },
  {
    name: 'Turborepo',
    pattern: createSkillPattern('turborepo'),
  },
  {
    name: 'Nx',
    pattern: createSkillPattern('nx'),
  },
  {
    name: 'Babel',
    pattern: createSkillPattern(String.raw`babel(?:\.js)?`),
  },
  {
    name: 'SWC',
    pattern: createSkillPattern('swc'),
  },
  {
    name: 'esbuild',
    pattern: createSkillPattern('esbuild'),
  },
  {
    name: 'Make',
    pattern: createSkillPattern(String.raw`gnu\s+make|makefiles?|make`),
  },
  {
    name: 'CMake',
    pattern: createSkillPattern('cmake'),
  },

  // Testing
  {
    name: 'Jest',
    pattern: createSkillPattern('jest'),
  },
  {
    name: 'Vitest',
    pattern: createSkillPattern('vitest'),
  },
  {
    name: 'Playwright',
    pattern: createSkillPattern('playwright'),
  },
  {
    name: 'Cypress',
    pattern: createSkillPattern('cypress'),
  },

  {
    name: 'Mocha',
    pattern: createSkillPattern(String.raw`mocha(?:\.js)?`),
  },
  {
    name: 'Chai',
    pattern: createSkillPattern(String.raw`chai(?:\.js)?`),
  },
  {
    name: 'Supertest',
    pattern: createSkillPattern(String.raw`super[\s-]?test`),
  },
  {
    name: 'Selenium',
    pattern: createSkillPattern('selenium'),
  },
  {
    name: 'Puppeteer',
    pattern: createSkillPattern('puppeteer'),
  },
  {
    name: 'Testing Library',
    pattern: createSkillPattern(String.raw`testing[\s-]+library`),
  },
  {
    name: 'JUnit',
    pattern: createSkillPattern('junit'),
  },
  {
    name: 'Pytest',
    pattern: createSkillPattern('pytest'),
  },
  {
    name: 'xUnit',
    pattern: createSkillPattern(String.raw`xunit(?:\.net)?`),
  },
  {
    name: 'ESLint',
    pattern: createSkillPattern(String.raw`es[\s-]?lint`),
  },
  {
    name: 'Prettier',
    pattern: createSkillPattern('prettier'),
  },
  {
    name: 'SonarQube',
    pattern: createSkillPattern(String.raw`sonar[\s-]?qube`),
  },

  // AI Development Tools
  {
    name: 'Claude Code',
    pattern: createSkillPattern('claude code'),
  },
  {
    name: 'GitHub Copilot',
    pattern: createSkillPattern(String.raw`(?:github[\s-]+)?copilot`),
  },
  {
    name: 'ChatGPT',
    pattern: createSkillPattern('chatgpt'),
  },
  {
    name: 'Cursor',
    pattern: createSkillPattern('Cursor', {
      caseSensitive: true,
    }),
  },

  {
    name: 'Codex',
    pattern: createSkillPattern(String.raw`openai[\s-]+codex|codex`),
  },
  {
    name: 'Windsurf',
    pattern: createSkillPattern('windsurf'),
  },
  {
    name: 'Cline',
    pattern: createSkillPattern('cline'),
  },
  {
    name: 'MCP',
    pattern: createSkillPattern(
      String.raw`model[\s-]+context[\s-]+protocol|mcp`,
    ),
  },
  {
    name: 'LangChain',
    pattern: createSkillPattern(String.raw`lang[\s-]?chain`),
  },
  {
    name: 'LangGraph',
    pattern: createSkillPattern(String.raw`lang[\s-]?graph`),
  },
  {
    name: 'OpenAI API',
    pattern: createSkillPattern(String.raw`openai[\s-]+api`),
  },
  {
    name: 'Anthropic API',
    pattern: createSkillPattern(String.raw`anthropic[\s-]+api`),
  },
  {
    name: 'Ollama',
    pattern: createSkillPattern('ollama'),
  },
  {
    name: 'Hugging Face',
    pattern: createSkillPattern(String.raw`hugging[\s-]?face`),
  },

  // Generic language aliases last
  {
    name: 'JavaScript',
    pattern: createSkillPattern('js|ecmascript|es6', {
      forbiddenBefore: '.',
    }),
  },
  {
    name: 'TypeScript',
    pattern: createSkillPattern(String.raw`type[\s-]?script`),
  },
  {
    name: 'TypeScript',
    pattern: createSkillPattern('ts', {
      forbiddenBefore: '.',
    }),
  },

  // Contextual aliases last
  {
    name: 'NestJS',
    pattern: createSkillPattern('nest', {
      forbiddenBefore: '.',
    }),
  },
  {
    name: 'Node.js',
    pattern: createSkillPattern('node', {
      forbiddenBefore: '.',
    }),
  },
  {
    name: 'Next.js',
    pattern: createSkillPattern('next', {
      forbiddenBefore: '.',
    }),
  },
];
