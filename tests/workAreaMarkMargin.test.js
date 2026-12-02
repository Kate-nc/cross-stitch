/**
 * @jest-environment jsdom
 *
 * Work-area margin marking (`trackerWorkAreaMarkMargin`):
 *  - Default off, persisted in UserPrefs and included in portable backups.
 *  - Synced between Preferences > Stitch Tracker > Work area and the
 *    Work area bar toggle ("Mark margin", shown when Margin > 0).
 *  - When enabled, manual marking (full, half, quarter, knots, backstitch,
 *    specialty, drag/range, keyboard, Unpick area) uses `markableArea`
 *    (work area + visible margin).
 *  - Area counts, "Mark all done", "Mark all lines done", row mode,
 *    next-stitch jump, Spotlight and the 72% margin fade stay strictly on
 *    `workArea`.
 *  - Marking a margin stitch updates overall pattern progress without
 *    affecting the active work area's counts.
 */
const fs = require('fs');
const path = require('path');
const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = require('react-dom/test-utils');

global.IS_REACT_ACT_ENVIRONMENT = true;
window.React = React;

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const WA = require('../work-area.js');
window.WorkArea = WA;

// Load UserPrefs and useStitchCounts into jsdom window
// eslint-disable-next-line no-eval
eval(read('user-prefs.js'));
// eslint-disable-next-line no-eval
eval(read('useStitchCounts.js'));

const trackerSrc = read('tracker-app.js');
const prefsModalSrc = read('preferences-modal.js');

describe('trackerWorkAreaMarkMargin preference & portability', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('defaults to false, persists via UserPrefs.set, and dispatches cs:prefchange', () => {
    expect(window.UserPrefs.DEFAULTS.trackerWorkAreaMarkMargin).toBe(false);
    expect(window.UserPrefs.get('trackerWorkAreaMarkMargin')).toBe(false);
    expect(window.UserPrefs.PORTABLE_KEYS).toContain('trackerWorkAreaMarkMargin');

    const events = [];
    const onEvt = (e) => events.push(e.detail && e.detail.key);
    window.addEventListener('cs:prefchange', onEvt);
    try {
      window.UserPrefs.set('trackerWorkAreaMarkMargin', true);
      expect(window.UserPrefs.get('trackerWorkAreaMarkMargin')).toBe(true);
      expect(events).toContain('trackerWorkAreaMarkMargin');
    } finally {
      window.removeEventListener('cs:prefchange', onEvt);
    }
  });

  test('Preferences > Stitch Tracker > Work area renders and toggles trackerWorkAreaMarkMargin live', () => {
    window.Icons = new Proxy({}, { get: () => () => null });
    window.Overlay = ({ children }) => React.createElement('div', { 'data-testid': 'overlay' }, children);
    window.Overlay.CloseButton = () => null;
    // eslint-disable-next-line no-eval
    eval(prefsModalSrc);
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const events = [];
    const onEvt = (e) => events.push(e.detail && e.detail.key);
    window.addEventListener('cs:prefchange', onEvt);
    try {
      act(() => {
        root.render(React.createElement(window.PreferencesModal, { initialCategory: 'tracker', onClose: () => {} }));
      });
      const sw = host.querySelector('button[role="switch"][aria-label="Allow marking stitches in the margin"]');
      expect(sw).not.toBeNull();
      expect(sw.getAttribute('aria-checked')).toBe('false');

      act(() => { sw.click(); });
      expect(sw.getAttribute('aria-checked')).toBe('true');
      expect(window.UserPrefs.get('trackerWorkAreaMarkMargin')).toBe(true);
      expect(events).toContain('trackerWorkAreaMarkMargin');

      act(() => { sw.click(); });
      expect(sw.getAttribute('aria-checked')).toBe('false');
      expect(window.UserPrefs.get('trackerWorkAreaMarkMargin')).toBe(false);
    } finally {
      window.removeEventListener('cs:prefchange', onEvt);
      act(() => { root.unmount(); });
      host.remove();
    }
  });
});

describe('Tracker wiring for markableArea vs workArea', () => {
  test('reads trackerWorkAreaMarkMargin live via useTrackerPref and derives markableArea', () => {
    expect(trackerSrc).toMatch(/const workAreaMarkMargin=useTrackerPref\("trackerWorkAreaMarkMargin",false\)===true;/);
    expect(trackerSrc).toMatch(/const markableArea=workAreaMarkMargin\?viewBounds:workArea;/);
  });

  test('Work area bar shows Mark margin toggle next to Margin size only when workAreaMargin > 0', () => {
    expect(trackerSrc).toMatch(
      /workAreaMargin>0&&<button type="button" className="work-area-bar__margin-toggle" aria-pressed=\{workAreaMarkMargin\} onClick=\{\(\)=>setWorkAreaMarkMargin\(!workAreaMarkMargin\)\}/
    );
    expect(trackerSrc).toMatch(/\{workAreaMarkMargin\?Icons\.unlock\(\):Icons\.lock\(\)\}<span>Mark margin<\/span>/);
  });

  test('manual marking gates use markableArea across all stitch types and gestures', () => {
    // Full cross (tap/drag/range)
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,gx,gy\)\)return -1;/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,gx,gy\)\)return;/);
    // French knots, half, quarter, backstitch, specialty, Unpick, keyboard
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,Math\.min\(sW-1,k\.x>>1\),Math\.min\(sH-1,k\.y>>1\)\)\)return null;/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(typeof markableArea!=="undefined"\?markableArea:workArea,gc\.gx,gc\.gy\)\)return null;/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,gx,gy\)\)return null;/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,Math\.max\(0,Math\.min\(sW-1,gx\)\),Math\.max\(0,Math\.min\(sH-1,gy\)\)\)\)return null;/);
    expect(trackerSrc).toMatch(/ProgressUnits\.specialty\.segments\(o\)\.every\([\s\S]{0,120}window\.WorkArea\.contains\(markableArea,/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,x,y\)\)continue;/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,g\.col,g\.row\)\)return;\s*\/\/ A backstitch line chosen with B:/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,g\.col,g\.row\)\)\{setBsSelect\(-1\);return;\}/);
    // Defense-in-depth commit guards + stale anchor cleanup when locking/shrinking margin
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.containsIndex\(markableArea,idx,sW\)\)return;/);
    expect(trackerSrc).toMatch(/dragCommitFilterRef\.current=function\(idx\)\{if\(areaOn&&!window\.WorkArea\.containsIndex\(markableArea,idx,sW\)\)return false;/);
    expect(trackerSrc).toMatch(/useEffect\(\(\)=>\{if\(areaOn\)\{dragMarkReset\(\);kbAnchorRef\.current=null;setBsSelect\(-1\);\}\},\[areaOn,workAreaMarkMargin,workAreaMargin,workArea\]\);/);
  });

  test('Mark margin toggle preserves accent active styling in dark mode', () => {
    const css = read('styles.css');
    expect(css).toMatch(/html\.pref-dark button\.work-area-bar__margin-toggle\.work-area-bar__margin-toggle\[aria-pressed="true"\]\{background:var\(--accent\) !important;border-color:var\(--accent\) !important;color:var\(--text-on-accent\) !important;\}/);
  });

  test('area-scoped bulk actions, counts and the 72% margin fade remain strictly on workArea', () => {
    // Area stats
    expect(trackerSrc).toMatch(/const st=areaCountsFor\(areaOn\?workArea:null,/);
    // Mark all of colour & Mark all backstitch lines of colour
    expect(trackerSrc).toMatch(/function colourAreaFilter\(\)\{const a=areaOn\?workArea:null;/);
    expect(trackerSrc).toMatch(/bsLines\.forEach\(\(ln,i\)=>\{[\s\S]{0,220}window\.WorkArea\.contains\(workArea,/);
    // Next stitch jump & Row mode
    expect(trackerSrc).toMatch(/function _isOpen\(idx\)\{if\(areaOn&&!window\.WorkArea\.containsIndex\(workArea,idx,sW\)\)return false;/);
    expect(trackerSrc).toMatch(/const rowSpan=areaOn&&workArea\?\{x0:workArea\.x0,x1:workArea\.x1,y0:workArea\.y0,y1:workArea\.y1\}/);
    // Fade stays 0.72 unconditionally
    expect(trackerSrc).toMatch(/ctx\.fillStyle="rgba\(239,231,214,0\.72\)";/);
  });
});

describe('margin marks update overall progress without changing work-area counts', () => {
  test('full and half marks in the margin change whole-pattern counts but leave areaStats and areaColourCounts unchanged', () => {
    const sW = 20, sH = 20;
    const area = { x0: 5, y0: 5, x1: 15, y1: 15 };
    const viewBounds = WA.bounds(area, 3, sW, sH);
    const pat = Array.from({ length: sW * sH }, () => ({ id: '310', type: 'solid' }));
    const marginIdx = 6 * sW + 3; // x=3, y=6 -> outside area (x0=5), inside viewBounds (x0=2)
    const insideIdx = 6 * sW + 6; // x=6, y=6 -> inside area
    expect(WA.containsIndex(area, marginIdx, sW)).toBe(false);
    expect(WA.containsIndex(viewBounds, marginIdx, sW)).toBe(true);

    const halfStitches = new Map([[marginIdx, { fwd: { id: '321' } }]]);
    let hookApi = null;
    let done = new Uint8Array(sW * sH);
    let halfDone = new Map();

    function Harness({ d, hd }) {
      hookApi = window.useStitchCounts({ pat, done: d, halfStitches, halfDone: hd, sW });
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() => { root.render(React.createElement(Harness, { d: done, hd: halfDone })); });
      const area0 = hookApi.areaCountsFor(area, done, halfDone);
      expect(area0.total).toBe(100);
      expect(area0.done).toBe(0);
      expect(hookApi.doneCountRef.current).toBe(0);
      expect(hookApi.colourDoneCountsRef.current['310'].done).toBe(0);
      expect(hookApi.colourDoneCountsRef.current['321'].halfDone).toBe(0);

      // Mark a full stitch in the margin
      const nd1 = new Uint8Array(done);
      nd1[marginIdx] = 1;
      act(() => {
        hookApi.applyDoneCountsDelta([{ idx: marginIdx, oldVal: 0 }], pat, nd1, done);
        done = nd1;
        root.render(React.createElement(Harness, { d: done, hd: halfDone }));
      });
      const area1 = hookApi.areaCountsFor(area, done, halfDone);
      expect(hookApi.doneCountRef.current).toBe(1);
      expect(hookApi.colourDoneCountsRef.current['310'].done).toBe(1);
      expect(area1.done).toBe(0);
      expect(area1.colours['310'].done).toBe(0);

      // Mark a half stitch in the margin
      const nhd1 = new Map(halfDone);
      nhd1.set(marginIdx, { fwd: 1 });
      act(() => {
        hookApi.applyHalfDoneDelta(marginIdx, 'fwd', 0, 1, halfStitches, halfDone, nhd1);
        halfDone = nhd1;
        root.render(React.createElement(Harness, { d: done, hd: halfDone }));
      });
      const area2 = hookApi.areaCountsFor(area, done, halfDone);
      expect(hookApi.colourDoneCountsRef.current['321'].halfDone).toBe(1);
      expect(area2.done).toBe(0);
      expect(area2.colours['321']).toBeUndefined();

      // Mark a full stitch inside the work area -> updates BOTH overall and work-area counts
      const nd2 = new Uint8Array(done);
      nd2[insideIdx] = 1;
      act(() => {
        hookApi.applyDoneCountsDelta([{ idx: insideIdx, oldVal: 0 }], pat, nd2, done);
        done = nd2;
        root.render(React.createElement(Harness, { d: done, hd: halfDone }));
      });
      const area3 = hookApi.areaCountsFor(area, done, halfDone);
      expect(hookApi.doneCountRef.current).toBe(2);
      expect(hookApi.colourDoneCountsRef.current['310'].done).toBe(2);
      expect(area3.done).toBe(1);
      expect(area3.colours['310'].done).toBe(1);
    } finally {
      act(() => { root.unmount(); });
      host.remove();
    }
  });
});
