import { afterEach, expect, it, vi } from 'vitest';
import { inUnits, setLocale, tl } from '../../src/app/lib/i18n';

vi.stubGlobal('document', { documentElement: {} }); afterEach(() => setLocale('he', 'kg'));
it('sentences from the rules follow the chosen unit', () => {
  const x = { he: 'שינוי של 0.5 ק״ג בשבוע, 6 ב-100 ק״ג', en: '2.5–5 kg, 1.6 g/kg, 100 kg.' };
  setLocale('he', 'kg'); expect(tl(x)).toBe(x.he);
  setLocale('he', 'lb'); expect(tl(x)).toBe('שינוי של 1.1 lb בשבוע, 6 ב-220.5 lb');
  setLocale('en', 'lb'); expect(tl(x)).toBe('5.5–11 lb, 1.6 g/kg, 220.5 lb.'); expect(inUnits('no weight')).toBe('no weight');
});
