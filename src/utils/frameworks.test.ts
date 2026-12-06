import { describe, expect, it } from 'vitest';
import { detectFrameworks } from './frameworks.js';

describe('detectFrameworks', () => {
  it('detects Next.js from dependencies', () => {
    const frameworks = detectFrameworks({
      dependencies: { next: '^15.0.0', react: '^19.0.0' },
    });

    expect(frameworks).toEqual([
      {
        id: 'next',
        name: 'Next.js',
        guideUrl: 'https://nextjs.org/docs/app/guides/upgrading',
      },
    ]);
  });

  it('detects multiple frameworks and devDependencies', () => {
    const frameworks = detectFrameworks({
      dependencies: { vite: '^6.0.0' },
      devDependencies: { '@remix-run/react': '^2.0.0' },
    });

    expect(frameworks.map(framework => framework.id)).toEqual(['remix', 'vite']);
  });

  it('does not flag a plain React project', () => {
    expect(
      detectFrameworks({
        dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' },
      })
    ).toEqual([]);
  });
});
