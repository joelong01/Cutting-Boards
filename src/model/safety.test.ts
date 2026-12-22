import { afterEach, describe, expect, it, vi } from 'vitest';
import { acknowledgeSafety, SAFETY_ACCEPT, SAFETY_BY, SAFETY_FIRST, SAFETY_MORE, SAFETY_QUOTE, SAFETY_TERMS, SAFETY_TERMS_TITLE, SAFETY_TITLE, safetyAcknowledged } from './safety';

describe('shop safety and the terms of use in the About box, acknowledged at a first launch', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('quotes Norm Abram word for word, and adds hearing and dust protection outside the quotation', () => {
    expect(SAFETY_TITLE).toBe('Shop safety');
    expect(SAFETY_QUOTE).toBe('Before we use any power tools, let’s take a moment to talk about shop safety. '
      + 'Be sure to read, understand, and follow all the safety rules that come with your power tools. '
      + 'Knowing how to use your power tools properly will greatly reduce the risk of personal injury. '
      + 'And remember this: there is no more important safety rule than to wear these — safety glasses.');
    expect(SAFETY_BY).toEqual({ who: 'Norm Abram', where: 'The New Yankee Workshop' });
    // What the app adds is its own, and is not put in his mouth.
    expect(SAFETY_MORE).toBe('Protect your hearing and your lungs as well as your eyes. Wear hearing protection whenever a machine is running, '
      + 'and a dust mask or respirator whenever you cut, rout or sand: fine wood dust is harmful to breathe. Use dust collection wherever your tools have it.');
    expect(SAFETY_QUOTE).not.toMatch(/hearing|dust/);
  });

  it('says on what terms the app is used: as it is, checked before cutting, at the person\'s own risk, and speaking for nobody it names', () => {
    expect(SAFETY_TERMS_TITLE).toBe('At your own risk');
    expect(SAFETY_TERMS).toHaveLength(3);
    const [asIs, risk, others] = SAFETY_TERMS;
    // Offered as it is, and to be checked: where a tool's manual says otherwise, the manual is followed.
    expect(asIs).toContain('a free hobby project, offered as it is, with no warranty of any kind');
    expect(asIs).toContain('worked out by software and can be wrong');
    expect(asIs).toContain('Check every measurement and every step against your own wood, your own tools and their manuals before you cut.');
    expect(asIs).toContain('Where the app and a tool’s manual differ, follow the manual.');
    // The risk is the person's, and the author is not liable.
    expect(risk).toContain('You use the app at your own risk, and you alone are responsible for how you work');
    expect(risk).toContain('As far as the law allows, its author is not liable for any injury, damage or loss');
    // It speaks for no tool maker and for nobody it quotes, and says that some steps are untried.
    expect(others).toContain('some have not been tried at a bench');
    expect(others).toContain('not affiliated with or endorsed by any tool maker, nor by Norm Abram or The New Yankee Workshop');
    // The tick is said to mean what it means, and a box put up unasked says why it is there and where it is found again.
    expect(SAFETY_ACCEPT).toBe('Ticking “Acknowledged” says that you have read this and accept it.');
    expect(SAFETY_FIRST).toBe('Please read this before you start. You can read it again under About.');
    // None of it is put inside the quotation.
    for (const words of SAFETY_TERMS) expect(SAFETY_QUOTE).not.toContain(words.slice(0, 30));
  });

  it('is due until it is acknowledged, and not again on that machine', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
    expect(safetyAcknowledged()).toBe(false);
    acknowledgeSafety();
    expect(safetyAcknowledged()).toBe(true);
    expect([...store.entries()]).toEqual([['cutting-boards.safety.v1', '1']]);
    // Only that is an acknowledgement: anything else kept under the name is not one.
    store.set('cutting-boards.safety.v1', 'later');
    expect(safetyAcknowledged()).toBe(false);
  });

  it('is shown when the storage cannot be read, and acknowledging it then harms nothing', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(safetyAcknowledged()).toBe(false);
    expect(() => acknowledgeSafety()).not.toThrow();
  });
});
