import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { presetA, presetC } from './lib/presets';
import { decodeLayoutFromHash, encodeLayoutToHash, maxHashPayloadLength, maxImportedTitleLength } from './lib/state';

const brokenLinkBanner = 'This share link could not be read. The Gym Fair is open instead.';

function renderApp(hash = '', storage: { getItem: (key: string) => string | null } = { getItem: () => null }): string {
  vi.stubGlobal('window', { location: { hash }, localStorage: storage });
  return renderToStaticMarkup(<App />);
}

afterEach(() => vi.unstubAllGlobals());

describe('a hostile share link never blanks the app', () => {
  it.each([
    ['an empty payload', '#l='],
    ['invalid characters', '#l=!!!bad'],
    ['a percent escape', '#l=%41%42'],
    ['a space', '#l=abc def'],
    ['standard base64 symbols', '#l=ab+c/d='],
    ['invalid utf-8', '#l=_w'],
    ['a payload that is not json', '#l=eyJ9'],
    ['a truncated payload', encodeLayoutToHash(presetA()).slice(0, 30)],
    ['one byte over the limit', '#l=' + 'A'.repeat(maxHashPayloadLength + 1)],
    ['at the limit but not json', '#l=' + 'A'.repeat(maxHashPayloadLength)],
  ])('keeps the floor plan on screen for %s', (_label, hash) => {
    const markup = renderApp(hash);

    // The plan is still drawn, the modeled checks still run, and the demo venue is open.
    expect(markup).toContain('id="plan-heading"');
    expect(markup).toContain('Gym Fair (3 Issues Demo)');
    expect(markup).toContain('3 modeled issues');
    // The failure is reported and can be dismissed.
    expect(markup).toContain(brokenLinkBanner);
    expect(markup).toContain('Dismiss notice');
  });

  it('keeps the demo venue and warns when a share link cannot be read at startup', () => {
    const markup = renderApp('#l=not-a-real-payload');

    expect(markup).toContain('id="plan-heading"');
    expect(markup).toContain('Gym Fair (3 Issues Demo)');
    expect(markup).toContain(brokenLinkBanner);
  });

  it('opens a share link that carries a valid layout', () => {
    const shared = { ...presetC(), title: 'Robotics Night' };
    const markup = renderApp(encodeLayoutToHash(shared));

    expect(markup).toContain('<h2 id="plan-heading" tabindex="-1">Robotics Night</h2>');
    expect(markup).not.toContain(brokenLinkBanner);
  });

  it('refuses a share link whose payload is a layout the importer rejects', () => {
    // A venue title longer than the import limit is not a layout the app may draw.
    const overlong = { ...presetC(), title: 'T'.repeat(maxImportedTitleLength + 1) };
    expect(decodeLayoutFromHash(encodeLayoutToHash(overlong))).toBeNull();

    const markup = renderApp(encodeLayoutToHash(overlong));
    expect(markup).toContain('id="plan-heading"');
    expect(markup).toContain(brokenLinkBanner);
  });

  it('ignores a fragment that is not a share link without claiming it failed', () => {
    const markup = renderApp('#some-other-fragment');

    expect(markup).toContain('id="plan-heading"');
    expect(markup).toContain('Gym Fair (3 Issues Demo)');
    expect(markup).not.toContain(brokenLinkBanner);
  });
});

describe('a broken browser storage never blanks the app', () => {
  it('opens the app when localStorage throws on read', () => {
    const markup = renderApp('', {
      getItem: () => { throw new Error('SecurityError: storage is blocked'); },
    });

    expect(markup).toContain('id="plan-heading"');
    expect(markup).toContain('Gym Fair (3 Issues Demo)');
    expect(markup).toContain('Quick start');
  });

  it('opens the app when localStorage returns a value the app does not recognise', () => {
    for (const stored of ['', '0', 'true', 'null', '{"dismissed":true}', 'x'.repeat(10000)]) {
      const markup = renderApp('', { getItem: () => stored });
      expect(markup).toContain('id="plan-heading"');
    }
  });
});
