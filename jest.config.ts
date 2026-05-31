import type { Config } from 'jest';

const config: Config = {
  projects: [
    {
      displayName: 'shared',
      testMatch: ['<rootDir>/packages/shared/**/*.test.ts'],
      transform: {
        '^.+\\.ts$': [
          'ts-jest',
          {
            tsconfig: {
              resolveJsonModule: true,
              esModuleInterop: true,
              module: 'commonjs',
              moduleResolution: 'node',
              types: ['jest'],
            },
          },
        ],
      },
    },
    {
      displayName: 'backend',
      testMatch: ['<rootDir>/packages/backend/**/*.test.ts'],
      transform: {
        '^.+\\.ts$': [
          'ts-jest',
          {
            tsconfig: {
              resolveJsonModule: true,
              esModuleInterop: true,
              module: 'commonjs',
              moduleResolution: 'node',
              types: ['jest', 'node'],
            },
          },
        ],
      },
    },
  ],
};

export default config;
