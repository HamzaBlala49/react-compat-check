import type { FrameworkInfo, PackageJson } from '../types/index.js';

interface FrameworkDefinition extends FrameworkInfo {
  packages: string[];
}

const FRAMEWORKS: FrameworkDefinition[] = [
  {
    id: 'next',
    name: 'Next.js',
    guideUrl: 'https://nextjs.org/docs/app/guides/upgrading',
    packages: ['next'],
  },
  {
    id: 'remix',
    name: 'Remix',
    guideUrl: 'https://remix.run/docs/en/main/guides/upgrading',
    packages: ['@remix-run/react', '@remix-run/dev'],
  },
  {
    id: 'vite',
    name: 'Vite',
    guideUrl: 'https://vite.dev/guide/migration',
    packages: ['vite'],
  },
  {
    id: 'cra',
    name: 'Create React App',
    guideUrl: 'https://create-react-app.dev/docs/upgrading-to-create-react-app-5/',
    packages: ['react-scripts'],
  },
  {
    id: 'astro',
    name: 'Astro',
    guideUrl: 'https://docs.astro.build/en/guides/upgrade-to/',
    packages: ['astro', '@astrojs/react'],
  },
  {
    id: 'gatsby',
    name: 'Gatsby',
    guideUrl: 'https://www.gatsbyjs.com/docs/reference/release-notes/',
    packages: ['gatsby'],
  },
  {
    id: 'react-native',
    name: 'React Native',
    guideUrl: 'https://reactnative.dev/docs/upgrading',
    packages: ['react-native'],
  },
];

/**
 * Detect frameworks used by the project. This is only used to add migration
 * guidance; it does not perform framework-specific analysis.
 */
export function detectFrameworks(packageJson: PackageJson): FrameworkInfo[] {
  const dependencyNames = new Set([
    ...Object.keys(packageJson.dependencies ?? {}),
    ...Object.keys(packageJson.devDependencies ?? {}),
    ...Object.keys(packageJson.optionalDependencies ?? {}),
    ...Object.keys(packageJson.peerDependencies ?? {}),
  ]);

  return FRAMEWORKS.filter(framework =>
    framework.packages.some(packageName => dependencyNames.has(packageName))
  ).map(({ id, name, guideUrl }) => ({ id, name, guideUrl }));
}
