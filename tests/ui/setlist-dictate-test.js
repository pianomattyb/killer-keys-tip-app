// Verify the setlist Dictate button: renders beside each open setlist's
// search box, and dictating fills that setlist's search and filters its rows.
const fs = require('fs');
const { JSDOM } = require('/home/hatch/workspace/jsd/node_modules/jsdom');

const html = fs.readFileSync('/home/hatch/workspace/killer-keys-tip-app/standalone/public/index.html', 'utf8');

const TEST_SETLISTS = [{ id: 7, name: 'Killer Keys Full Show', date: '2026-11-20', viewers: true,
  songs: [
    { title: "(I Can't Get No) Satisfaction", artist: 'The Rolling Stones', off: 0 },
    { title: "(I've Had) The Time of My Life", artist: 'Bill Medley & Jennifer Warnes', off: 0 },
    { title: "1979", artist: 'The Smashing Pumpkins', off: 0 },
    { title: "3 AM", artist: 'Matchbox Twenty', off: 0 },
  ]}];

let lastSR = null;
class FakeSR {
  constructor(){ this.listeners = {}; lastSR = this; }
  start(){ this.started = true; }
  stop(){ if(this.onend) this.onend(); }
  // simulate a final transcript result
  emitResult(text){
    if(this.onresult) this.onresult({ results: [[{ transcript: text }]] });
    if(this.onend) this.onend();
  }
}

const dom = new JSDOM(html, {
  url: 'https://request.thekillerkeys.com/?view=setlists',
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  beforeParse(window){
    window.webkitSpeechRecognition = FakeSR;
    window.SpeechRecognition = FakeSR;
    // stub fetch for the api() calls the page makes
    window.fetch = async (url) => {
      if (String(url).includes('/api/setlists')) {
        return { ok: true, json: async () => ({ setlists: TEST_SETLISTS }) };
      }
      if (String(url).includes('/api/songs')) {
        return { ok: true, json: async () => ({ songs: [] }) };
      }
      return { ok: true, json: async () => ({}) };
    };
  }
});

const { window } = dom;
const { document } = window;

async function tick(n = 5){ for(let i=0;i<n;i++) await new Promise(r => setTimeout(r, 0)); }

(async () => {
  await tick(10);
  // open the setlist card (the View songs toggle) then re-render
  const win = window;
  // renderSetlists is a global function declared in the page script
  if (typeof win.renderSetlists !== 'function') { console.log('FAIL: renderSetlists not exposed'); process.exit(1); }
  // open the setlist card via its "View songs" toggle (openSetlists is a
  // script-scoped const, not a window property, so drive it through the UI)
  const toggle = document.querySelector('[data-toggle="7"]');
  if (!toggle) { console.log('FAIL: setlist card/toggle not rendered'); process.exit(1); }
  toggle.click();
  await tick(10);

  const btn = document.querySelector('[data-dict="7"]');
  const input = document.querySelector('.slQ[data-q="7"]');
  const msg = document.querySelector('.slDictMsg[data-msg="7"]');
  console.log('dictate button present:', !!btn, '| label:', btn ? btn.textContent.trim() : 'n/a');
  console.log('search input present:', !!input, '| msg area present:', !!msg);
  if (!btn || !input) { console.log('FAIL: button/input missing'); process.exit(1); }

  // click Dictate -> should start listening and flip label to Stop
  btn.click();
  await tick(3);
  console.log('after click, label:', btn.textContent.trim(), '| recog started:', lastSR && lastSR.started);

  // simulate the user saying "1979"
  lastSR.emitResult('1979');
  await tick(3);
  console.log('search box value after dictation:', JSON.stringify(input.value));
  const rows = [...document.querySelectorAll('#slList-7 .setlist-row')];
  const visible = rows.filter(r => r.style.display !== 'none').map(r => r.querySelector('.n').textContent);
  console.log('visible rows after dictation:', JSON.stringify(visible));
  console.log('button label after end:', btn.textContent.trim());

  // REGRESSION (Matthew, Dec 12, 2026): tapping Dictate again must erase the
  // first set of words and start fresh, not append after them.
  btn.click();
  await tick(3);
  console.log('second session started:', lastSR && lastSR.started, '| label:', btn.textContent.trim());
  console.log('search box cleared on second press:', JSON.stringify(input.value));
  lastSR.emitResult('satisfaction');
  await tick(3);
  console.log('search box value after second dictation:', JSON.stringify(input.value));
  const replaced = input.value === 'satisfaction';
  console.log(replaced ? 'PASS: second dictation replaces' : 'FAIL: second dictation appended to the first search');

  const ok = input.value === 'satisfaction'
    && visible.length === 1 && visible[0] === '1979'
    && replaced
    && btn.textContent.trim().includes('Dictate');
  console.log(ok ? 'PASS: setlist dictate works' : 'FAIL: setlist dictate did not filter as expected');
  process.exit(ok ? 0 : 1);
})().catch(e => { console.error('FAIL:', e); process.exit(1); });
