export const supportsUnicode =
  process.platform !== 'win32' ||
  Boolean(process.env.WT_SESSION) ||
  process.env.TERM_PROGRAM === 'vscode';

export const symbols = supportsUnicode
  ? {
      success: '✓',
      fail: '✗',
      warning: '⚠',
      info: 'ℹ',
      unknown: '?',
      arrow: '→',
      bullet: '•',
      ellipsis: '…',
      line: '─',
    }
  : {
      success: 'OK',
      fail: 'X',
      warning: '!',
      info: 'i',
      unknown: '?',
      arrow: '->',
      bullet: '*',
      ellipsis: '...',
      line: '-',
    };
