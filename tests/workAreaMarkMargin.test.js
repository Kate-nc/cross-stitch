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
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,cxCell,cyCell\)\)return null;/);
    expect(trackerSrc).toMatch(/ProgressUnits\.specialty\.segments\(o\)\.every\([\s\S]{0,140}pt\[0\]>=markableArea\.x0&&pt\[0\]<=markableArea\.x1&&pt\[1\]>=markableArea\.y0&&pt\[1\]<=markableArea\.y1/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,x,y\)\)continue;/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,g\.col,g\.row\)\)return;\s*\/\/ A backstitch line chosen with B:/);
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.contains\(markableArea,g\.col,g\.row\)\)\{setBsSelect\(-1\);return;\}/);
    // Defense-in-depth commit guards + pending press/anchor cancellation when locking/shrinking margin
    expect(trackerSrc).toMatch(/if\(areaOn&&!window\.WorkArea\.containsIndex\(markableArea,idx,sW\)\)return;/);
    expect(trackerSrc).toMatch(/dragCommitFilterRef\.current=function\(idx\)\{if\(areaOn&&!window\.WorkArea\.containsIndex\(markableArea,idx,sW\)\)return false;/);
    expect(trackerSrc).toMatch(/function cancelPendingAreaPresses\(\)\{[\s\S]*?commitBsDone\(\);pushBsHistory\(bp\.keys,bp\.on,bp\.colour\);[\s\S]*?setHalfDisambig\(null\);[\s\S]*?dragMarkReset\(\);kbAnchorRef\.current=null;setBsSelect\(-1\);/);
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

describe('specialty stitch inclusive boundary checks', () => {
  const ProgressUnits = require('../progress-units.js');
  const fnSrc = trackerSrc.slice(
    trackerSrc.indexOf('function specialtyAvailable('),
    trackerSrc.indexOf('function toggleSpecialtyDone(')
  );
  function makeSpecialtyAvailable(extra) {
    const ctx = {
      ProgressUnits,
      layerVis: { petite: true, long_stitch: true },
      isColourLocked: () => false,
      focusColour: null,
      areaOn: true,
      markableArea: { x0: 2, y0: 2, x1: 18, y1: 18 },
      ...extra,
    };
    return new Function('ctx', 'with(ctx){' + fnSrc + 'return specialtyAvailable;}')(ctx);
  }

  const thread = { id: '310', type: 'solid', rgb: [0, 0, 0] };

  test('petites and long stitches ending exactly on the visible right or bottom edge are available', () => {
    // Work area [5,15) with margin 3 => markableArea [2,18) x [2,18)
    const avail = makeSpecialtyAvailable({ markableArea: WA.bounds({ x0: 5, y0: 5, x1: 15, y1: 15 }, 3, 25, 25) });
    // Petite at x=17.5 ends at x=18 (exact right boundary); y=17.5 ends at y=18 (exact bottom boundary)
    expect(avail({ uid: 'p-right', type: 'petite', x: 17.5, y: 10, thread })).toBe(true);
    expect(avail({ uid: 'p-bottom', type: 'petite', x: 10, y: 17.5, thread })).toBe(true);
    expect(avail({ uid: 'p-corner', type: 'petite', x: 17.5, y: 17.5, thread })).toBe(true);
    expect(avail({ uid: 'p-left', type: 'petite', x: 2, y: 2, thread })).toBe(true);
    // Long stitches ending right on x=18 or y=18
    expect(avail({ uid: 'l-right', type: 'long_stitch', x1: 17, y1: 10, x2: 18, y2: 10, thread })).toBe(true);
    expect(avail({ uid: 'l-bottom', type: 'long_stitch', x1: 10, y1: 17, x2: 10, y2: 18, thread })).toBe(true);
    // Extending outside the visible margin is still rejected
    expect(avail({ uid: 'p-out-r', type: 'petite', x: 18, y: 10, thread })).toBe(false);
    expect(avail({ uid: 'p-out-b', type: 'petite', x: 10, y: 18, thread })).toBe(false);
    expect(avail({ uid: 'p-out-l', type: 'petite', x: 1.5, y: 10, thread })).toBe(false);
    expect(avail({ uid: 'l-out', type: 'long_stitch', x1: 17.5, y1: 10, x2: 18.5, y2: 10, thread })).toBe(false);
  });

  test('locked work area accepts petites ending on the area edge and rejects margin petites', () => {
    const avail = makeSpecialtyAvailable({ markableArea: { x0: 5, y0: 5, x1: 15, y1: 15 } });
    expect(avail({ uid: 'p-in-edge', type: 'petite', x: 14.5, y: 10, thread })).toBe(true);
    expect(avail({ uid: 'p-in-margin', type: 'petite', x: 15, y: 10, thread })).toBe(false);
  });
});

describe('pending presses and ranges when work-area margin bounds change', () => {
  // Load useDragMark internals for real range-state behaviour
  // eslint-disable-next-line no-eval
  eval(read('useDragMark.js'));

  const blockStart = trackerSrc.indexOf('const dragMarkHandlers=Object.assign(');
  const blockEnd = trackerSrc.indexOf('const areaPressResetRef=useRef(false);', blockStart);
  const handlerBlock = trackerSrc.slice(blockStart, blockEnd);

  function buildPressHarness(initialMarkable) {
    const state = {
      areaOn: true,
      sW: 20,
      sH: 20,
      markableArea: initialMarkable,
      bsDoneSet: new Set(),
      bsLines: [{ x1: 3, y1: 6, x2: 4, y2: 6, colorId: '310', color: '#000' }],
      bsKeys: ['3,6-4,6'],
    };
    const spies = {
      toggleBsLine: jest.fn(),
      commitBsDone: jest.fn(),
      pushBsHistory: jest.fn(),
      setBsKeysDone: jest.fn((keys, on) => {
        keys.forEach((k) => { if (on) state.bsDoneSet.add(k); else state.bsDoneSet.delete(k); });
      }),
      hideBsLoupe: jest.fn(),
      showBsLoupe: jest.fn(),
      toggleHalfAtPoint: jest.fn(),
      toggleQuarterDone: jest.fn(),
      toggleKnotDone: jest.fn(),
      toggleSpecialtyDone: jest.fn(),
      setHalfDisambig: jest.fn(),
      setBsSelect: jest.fn(),
      dragMarkReset: jest.fn(),
      releasePointerCapture: jest.fn(),
      setPointerCapture: jest.fn(),
    };
    const refs = {
      bsPressRef: { current: null },
      bsDragActiveRef: { current: false },
      knotPressRef: { current: null },
      kbAnchorRef: { current: { idx: 6 * 20 + 3, intent: 'mark' } },
      isSpaceDownRef: { current: false },
      panMomentumRafRef: { current: null },
      bsKeysRef: { current: state.bsKeys },
      bsDoneSetRef: { current: state.bsDoneSet },
      dragMarkGetStateRef: { current: () => ({ mode: 'idle' }) },
      stitchRef: { current: { releasePointerCapture: spies.releasePointerCapture, getBoundingClientRect: () => ({ left: 0, top: 0 }) } },
      chartTileRef: { current: { x: 0, y: 0 } },
    };
    const makeCtx = () => ({
      window: { WorkArea: WA, Beads: { hitTest: () => [] }, Backstitch: { segDist: () => 99 } },
      _dragMarkHandlers: { onPointerDown: jest.fn(), onPointerMove: jest.fn(), onPointerUp: jest.fn(), onPointerCancel: jest.fn() },
      isMacSecondaryClick: () => false,
      stopPanMomentum: jest.fn(),
      touchLocked: false,
      _dragMarkActive: true,
      beads: [],
      specialtyStitches: [],
      specialtyAvailable: () => false,
      selectedBead: null,
      setSelectedBead: jest.fn(),
      setBeadPanelOpen: jest.fn(),
      setSpecialtySelected: jest.fn(),
      scs: 20,
      G: 0,
      knotAtPoint: () => null,
      bsHitAt: () => null,
      halfAtPoint: () => null,
      quarterAtPoint: () => null,
      bsLines: state.bsLines,
      get areaOn() { return state.areaOn; },
      get sW() { return state.sW; },
      get sH() { return state.sH; },
      get markableArea() { return state.markableArea; },
      ...refs,
      ...spies,
    });
    const ctx = makeCtx();
    const api = new Function('ctx', 'with(ctx){' + handlerBlock + 'return { dragMarkHandlers, cancelPendingAreaPresses };}')(ctx);
    return { state, spies, refs, ctx, ...api };
  }

  const pointerEvt = (overrides = {}) => ({
    button: 0, pointerId: 1, pointerType: 'touch', clientX: 65, clientY: 125,
    currentTarget: { setPointerCapture: jest.fn(), releasePointerCapture: jest.fn() },
    ...overrides,
  });

  test('locking the margin while holding a half, quarter, knot or stationary backstitch press cancels it so release marks nothing', () => {
    const workArea = { x0: 5, y0: 5, x1: 15, y1: 15 };
    const withMargin = WA.bounds(workArea, 3, 20, 20);
    const marginIdx = 6 * 20 + 3; // x=3, y=6 (in margin)

    const cases = [
      { name: 'half', setup: (h) => { h.refs.knotPressRef.current = { half: { idx: marginIdx, gx: 3, gy: 6 }, id: 1, x: 65, y: 125 }; }, spy: 'toggleHalfAtPoint' },
      { name: 'quarter', setup: (h) => { h.refs.knotPressRef.current = { q: { idx: marginIdx, pos: 'TL', id: '310' }, id: 1, x: 65, y: 125 }; }, spy: 'toggleQuarterDone' },
      { name: 'knot', setup: (h) => { h.refs.knotPressRef.current = { k: { x: 6, y: 12, id: '310' }, id: 1, x: 65, y: 125 }; }, spy: 'toggleKnotDone' },
      { name: 'stationary backstitch', setup: (h) => { h.refs.bsPressRef.current = { id: 1, x: 65, y: 125, gx: 3, gy: 6, type: 'touch', first: 0, on: true, dragging: false, seen: new Set([0]), keys: [], colour: '310' }; }, spy: 'toggleBsLine' },
    ];

    for (const tc of cases) {
      // Path A: effect cancels pending press when margin is locked
      const h1 = buildPressHarness(withMargin);
      tc.setup(h1);
      h1.state.markableArea = workArea;
      h1.cancelPendingAreaPresses();
      h1.dragMarkHandlers.onPointerUp(pointerEvt());
      expect(h1.spies[tc.spy]).not.toHaveBeenCalled();
      expect(h1.spies.setHalfDisambig).toHaveBeenCalledWith(null);
      expect(h1.spies.dragMarkReset).toHaveBeenCalled();
      expect(h1.refs.kbAnchorRef.current).toBeNull();
      expect(h1.spies.setBsSelect).toHaveBeenCalledWith(-1);

      // Path B: even if pointerup races before effect runs, onPointerUp revalidates markableArea
      const h2 = buildPressHarness(withMargin);
      tc.setup(h2);
      h2.state.markableArea = workArea;
      h2.dragMarkHandlers.onPointerUp(pointerEvt());
      expect(h2.spies[tc.spy]).not.toHaveBeenCalled();
    }
  });

  test('cancelling an active backstitch stroke on margin change preserves undo history for already-applied marks', () => {
    const workArea = { x0: 5, y0: 5, x1: 15, y1: 15 };
    const withMargin = WA.bounds(workArea, 3, 20, 20);
    const h = buildPressHarness(withMargin);
    // Mid-stroke: first line in the margin was already marked during drag
    h.refs.bsPressRef.current = {
      id: 1, x: 65, y: 125, gx: 3, gy: 6, type: 'touch',
      first: 0, on: true, dragging: true, seen: new Set([0]), keys: ['3,6-4,6'], colour: '310',
    };
    h.refs.bsDragActiveRef.current = true;

    // Another finger locks the margin while the stroke is active
    h.state.markableArea = workArea;
    h.cancelPendingAreaPresses();

    expect(h.refs.bsPressRef.current).toBeNull();
    expect(h.refs.bsDragActiveRef.current).toBe(false);
    expect(h.spies.hideBsLoupe).toHaveBeenCalled();
    expect(h.spies.commitBsDone).toHaveBeenCalledTimes(1);
    expect(h.spies.pushBsHistory).toHaveBeenCalledWith(['3,6-4,6'], true, '310');

    // Lifting the original finger afterwards must not double-commit or toggle line 0
    h.dragMarkHandlers.onPointerUp(pointerEvt());
    expect(h.spies.commitBsDone).toHaveBeenCalledTimes(1);
    expect(h.spies.pushBsHistory).toHaveBeenCalledTimes(1);
    expect(h.spies.toggleBsLine).not.toHaveBeenCalled();
  });

  test('shrinking or locking the margin resets a pending full-stitch long-press range anchor in useDragMark', () => {
    const { dragMarkReducer, initialState } = window.__dragMarkInternals;
    const sW = 20, sH = 20;
    const pat = Array.from({ length: sW * sH }, () => ({ id: '310', type: 'solid' }));
    const done = new Uint8Array(sW * sH);
    const ctx = { w: sW, h: sH, pattern: pat, done, dragEnabled: true };
    const marginIdx = 6 * sW + 3; // x=3, y=6 (in margin)
    const insideIdx = 6 * sW + 6; // x=6, y=6 (inside area)

    // 1. Long-press in margin while Mark margin is on -> enters 'range' mode with anchor in margin
    let r = dragMarkReducer(initialState(), { type: 'POINTER_DOWN', idx: marginIdx, time: 0, pointerId: 1, pointerType: 'touch', x: 65, y: 125 }, ctx);
    r = dragMarkReducer(r.state, { type: 'LONG_PRESS_FIRED' }, ctx);
    r = dragMarkReducer(r.state, { type: 'POINTER_UP', idx: marginIdx, time: 520, pointerId: 1, pointerType: 'touch', x: 65, y: 125 }, ctx);
    expect(r.state.mode).toBe('range');
    expect(r.state.anchor).toBe(marginIdx);

    // 2. Margin is locked -> cancelPendingAreaPresses calls dragMarkReset() -> reducer RESET
    r = dragMarkReducer(r.state, { type: 'RESET' }, ctx);
    expect(r.state.mode).toBe('idle');
    expect(r.state.anchor).toBeNull();

    // 3. Next tap inside work area toggles ONLY that single cell, never commits a rectangle from the margin anchor
    r = dragMarkReducer(r.state, { type: 'POINTER_DOWN', idx: insideIdx, time: 700, pointerId: 2, pointerType: 'touch', x: 125, y: 125 }, ctx);
    r = dragMarkReducer(r.state, { type: 'POINTER_UP', idx: insideIdx, time: 750, pointerId: 2, pointerType: 'touch', x: 125, y: 125 }, ctx);
    expect(r.effects.some((ef) => ef.type === 'COMMIT_RANGE')).toBe(false);
    expect(r.effects).toContainEqual({ type: 'TOGGLE_CELL', idx: insideIdx });
  });
});

