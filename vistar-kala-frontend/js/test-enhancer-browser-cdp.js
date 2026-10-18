const { spawn } = require('child_process');
const http = require('http');

async function runBrowserVerification() {
  console.log('=== REAL BROWSER CDP VERIFICATION: AI ENHANCER OPTION BUTTONS ===\n');

  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const chrome = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9222',
    '--disable-gpu',
    '--no-sandbox',
    'http://localhost:3000'
  ]);

  await new Promise(r => setTimeout(r, 2000));

  const targets = await new Promise((resolve, reject) => {
    http.get('http://127.0.0.1:9222/json', (res) => {
      let d = '';
      res.on('data', chunk => d += chunk);
      res.on('end', () => resolve(JSON.parse(d)));
    }).on('error', reject);
  });

  const page = targets.find(t => t.type === 'page' && t.url.includes('3000'));
  if (!page) {
    console.error('Target page not found');
    chrome.kill();
    process.exit(1);
  }

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve) => {
      const msgId = id++;
      pending.set(msgId, resolve);
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  }

  ws.addEventListener('open', async () => {
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg.result);
        pending.delete(msg.id);
      }
    });

    await send('Runtime.enable');
    await send('Page.enable');

    // Authenticate as artisan
    await send('Runtime.evaluate', {
      expression: `
        localStorage.setItem('vk_token', 'mock-artisan-jwt-token');
        localStorage.setItem('vk_user', JSON.stringify({
          id: 'artisan-1',
          name: 'Devu Patil',
          role: 'artisan',
          cluster: 'Palghar Warli Cluster'
        }));
      `
    });

    const loadPromise = new Promise(resolve => {
      const handler = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.method === 'Page.loadEventFired') {
          ws.removeEventListener('message', handler);
          resolve();
        }
      };
      ws.addEventListener('message', handler);
    });

    await send('Page.navigate', { url: 'http://localhost:3000/' });
    await loadPromise;
    await new Promise(r => setTimeout(r, 800));

    // Helper to simulate real mouse click on element ID
    async function clickElementById(elemId) {
      const coordRes = await send('Runtime.evaluate', {
        expression: `
          (() => {
            const el = document.getElementById('${elemId}');
            if (!el) return null;
            el.scrollIntoView({ block: 'center' });
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          })()
        `,
        returnByValue: true
      });

      const coords = coordRes.result.value;
      if (!coords) {
        throw new Error('Element not found or not rendered: ' + elemId);
      }

      await send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: coords.x,
        y: coords.y,
        button: 'left',
        clickCount: 1
      });
      await send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: coords.x,
        y: coords.y,
        button: 'left',
        clickCount: 1
      });

      await new Promise(r => setTimeout(r, 300));
    }

    // Helper to inspect enhancer state
    async function getEnhancerState() {
      const stateRes = await send('Runtime.evaluate', {
        expression: `
          (() => {
            const studioBtn = document.getElementById('preset-studio-lighting');
            const bgBtn = document.getElementById('preset-bg-clean');
            const upscaleBtn = document.getElementById('preset-4k-upscale');
            const imgAfter = document.getElementById('img-src-after');
            const pcardImg = document.getElementById('pcard-img');
            const desc = document.getElementById('txt-after-desc');

            return {
              activePreset: window._currentEnhancePreset,
              studioSelected: studioBtn?.classList.contains('bg-gold-500'),
              bgSelected: bgBtn?.classList.contains('bg-gold-500'),
              upscaleSelected: upscaleBtn?.classList.contains('bg-gold-500'),
              imgFilter: imgAfter?.style.filter,
              pcardFilter: pcardImg?.style.filter,
              descText: desc?.innerText
            };
          })()
        `,
        returnByValue: true
      });
      return stateRes.result.value;
    }

    // Test 1: Click Studio Lighting
    console.log('Testing physical mouse click on #preset-studio-lighting...');
    await clickElementById('preset-studio-lighting');
    let state = await getEnhancerState();
    console.log('Studio Lighting State:', state);
    if (!state.studioSelected || !state.imgFilter.includes('brightness')) {
      throw new Error('Studio Lighting click verification failed');
    }
    console.log('✓ Studio Lighting button click successfully updated UI state.\n');

    // Test 2: Click Clean Background
    console.log('Testing physical mouse click on #preset-bg-clean...');
    await clickElementById('preset-bg-clean');
    state = await getEnhancerState();
    console.log('Clean Background State:', state);
    if (!state.bgSelected || !state.imgFilter.includes('drop-shadow')) {
      throw new Error('Clean Background click verification failed');
    }
    console.log('✓ Clean Background button click successfully updated UI state.\n');

    // Test 3: Click 4K Upscale
    console.log('Testing physical mouse click on #preset-4k-upscale...');
    await clickElementById('preset-4k-upscale');
    state = await getEnhancerState();
    console.log('4K Upscale State:', state);
    if (!state.upscaleSelected || !state.imgFilter.includes('contrast(1.15)')) {
      throw new Error('4K Upscale click verification failed');
    }
    console.log('✓ 4K Upscale button click successfully updated UI state.\n');

    // Test 4: Switch craft and verify preset filter persistence
    console.log('Testing physical mouse click on #craft-btn-ikat...');
    await clickElementById('craft-btn-ikat');
    state = await getEnhancerState();
    console.log('Ikat Craft State with Preset Filter:', state);
    if (!state.imgFilter.includes('contrast(1.15)')) {
      throw new Error('Filter preservation across craft switch failed');
    }
    console.log('✓ Preset filter preserved after craft switch.\n');

    console.log('=== REAL BROWSER CDP VERIFICATION PASSED ===\n');

    ws.close();
    chrome.kill();
    process.exit(0);
  });
}

runBrowserVerification().catch(e => {
  console.error('Test failed:', e);
  process.exit(1);
});
