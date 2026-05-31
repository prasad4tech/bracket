/** @type {import('jest').Config} */
const config = {
  projects: [
    {
      displayName: 'shared',
      testMatch: ['<rootDir>/packages/shared/**/*.test.ts'],
      moduleNameMapper: {
        '^(\\.{1,2}/.*)\\.js$': '$1',
      },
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
      moduleNameMapper: {
        '^(\\.{1,2}/.*)\\.js$': '$1',
        '^@worldcup/shared$': '<rootDir>/packages/shared/src/index.ts',
        '^@worldcup/shared/(.*)$': '<rootDir>/packages/shared/src/$1',
      },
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

module.exports = config;
