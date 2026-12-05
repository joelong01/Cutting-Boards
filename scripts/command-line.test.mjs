import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { commandLine } from './command-line.mjs';

describe('one command line for a shell', () => {
  it('joins plain words with spaces and puts a word with a space in it in double quotes', () => {
    expect(commandLine('npm', ['run', 'check'])).toBe('npm run check');
    expect(commandLine('npx', ['electron-builder', '--win', '--config', 'electron-builder.json'])).toBe('npx electron-builder --win --config electron-builder.json');
    expect(commandLine('az', ['staticwebapp', 'show', '-n', 'an app', '--query', 'properties.apiKey'])).toBe('az staticwebapp show -n "an app" --query properties.apiKey');
    expect(commandLine('npx', ['swa', 'deploy', './dist', '--env', 'production'])).toBe('npx swa deploy ./dist --env production');
    expect(commandLine('node')).toBe('node');
  });

  it('refuses a word a shell would act on, so no argument can become a second command', () => {
    for (const word of ['a&b', 'a|b', 'a;b', '"quoted"', "it's", '%PATH%', '$HOME', 'a>b', '`x`', 'a^b', '(x)', '', 'two\nlines', 'C:\\a folder\\']) {
      expect(() => commandLine('npm', ['run', word]), JSON.stringify(word)).toThrow(/cannot put this on a command line safely/);
    }
  });

  it('a line handed to the shell runs as the words it was made from, with no warning from Node', () => {
    // Node itself, asked how many arguments it was given: itself and three more. A word with a
    // space in it that the shell had split would make it five.
    const line = commandLine(process.execPath, ['-p', 'process.argv.length', 'one', 'two words', 'C:/a/b.txt']);
    const r = spawnSync(line, { shell: true, encoding: 'utf8' });
    expect(r.stdout.trim()).toBe('4');
    expect(r.stderr).not.toMatch(/DEP0190/);
  });
});
