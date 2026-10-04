import { describe, expect, it } from 'vitest';
import { namesForLanguage, presetScheme, schemeFromPatch } from './settings';

describe('schemeFromPatch (AI colour change)', () => {
  it('applies preset first, then colours, names and body; custom names survive a language switch', () => {
    const s = schemeFromPatch(presetScheme('standard'), {
      preset: 'neon',
      colours: { D: '#3E5' },
      names: { D: 'Neongrün' },
      body: '#111',
    })!;
    expect(s.preset).toBe('custom');
    expect(s.colours.D).toBe('#33ee55');
    expect(s.colours.U).toBe(presetScheme('neon').colours.U);
    expect(s.names.D).toBe('Neongrün');
    expect(s.body).toBe('#111111');
    expect(namesForLanguage(s, 'sv').names.D).toBe('Neongrün');
  });

  it('turns the scheme for a start face and rejects duplicate colours', () => {
    const neon = presetScheme('neon');
    const s = schemeFromPatch(neon, { startFace: 'U' })!;
    expect(s.colours.D).toBe(neon.colours.U);
    expect(s.startFace).toBe('D');
    expect(schemeFromPatch(neon, { colours: { D: neon.colours.U } })).toBeNull();
  });
});
