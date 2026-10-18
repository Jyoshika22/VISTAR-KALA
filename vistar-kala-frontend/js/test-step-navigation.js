const assert = require('assert');
const fs = require('fs');
const path = require('path');

const uiJsPath = path.join(__dirname, 'ui.js');
const uiJsContent = fs.readFileSync(uiJsPath, 'utf8');

console.log('=== TEST SUITE: Artisan Studio Step Navigation Highlighting ===\n');

class MockElement {
    constructor(id) {
        this.id = id;
        this.className = '';
        this.classList = {
            classes: new Set(),
            add(c) { this.classes.add(c); },
            remove(c) { this.classes.delete(c); },
            contains(c) { return this.classes.has(c); }
        };
        this.attributes = {};
    }
    setAttribute(k, v) { this.attributes[k] = v; }
    getAttribute(k) { return this.attributes[k]; }
}

const elements = {};
for (let i = 1; i <= 6; i++) {
    elements[`artisan-step-${i}`] = new MockElement(`artisan-step-${i}`);
    elements[`artisan-step-${i}`].classList.add('hidden');
    elements[`step-tab-${i}`] = new MockElement(`step-tab-${i}`);
    elements[`step-pill-${i}`] = new MockElement(`step-pill-${i}`);
}

const storage = {};
global.sessionStorage = {
    getItem(k) { return storage[k] || null; },
    setItem(k, v) { storage[k] = String(v); },
    removeItem(k) { delete storage[k]; }
};

global.document = {
    getElementById: (id) => elements[id] || null
};
global.window = {
    _currentDraftProductId: 'test-product-id-123'
};
global.translateDOM = () => {};
global.currentLang = 'en';

const setArtisanStepFn = new Function('step', `
    ${uiJsContent.match(/function setArtisanStep\(step\) \{[\s\S]*?\n\}/)[0]}
    return setArtisanStep(step);
`);

const activeClassSnippet = 'bg-gold-500 text-maroon-950 font-extrabold';
const inactiveClassSnippet = 'bg-maroon-950 text-gold-300 font-semibold';

const stepNames = [
    'Enhancer',
    'Voice Catalog',
    'Pricing (Dynamic Fair-Price)',
    'Product Card',
    'Chat & Sync'
];

for (let step = 1; step <= 5; step++) {
    console.log(`--- Testing Step ${step}: ${stepNames[step - 1]} ---`);
    setArtisanStepFn(step);

    // 1. Check active tab
    const activeTab = elements[`step-tab-${step}`];
    assert(activeTab.className.includes(activeClassSnippet), `step-tab-${step} has active gold highlight`);
    assert.strictEqual(activeTab.getAttribute('aria-selected'), 'true', `step-tab-${step} has aria-selected=true`);

    // 2. Check active panel visible
    const activePanel = elements[`artisan-step-${step}`];
    assert(!activePanel.classList.contains('hidden'), `artisan-step-${step} is visible (hidden removed)`);

    // 3. Check all other tabs are inactive maroon
    for (let other = 1; other <= 5; other++) {
        if (other !== step) {
            const otherTab = elements[`step-tab-${other}`];
            assert(otherTab.className.includes(inactiveClassSnippet), `step-tab-${other} has inactive maroon style`);
            assert(!otherTab.className.includes(activeClassSnippet), `step-tab-${other} does NOT have active gold highlight`);
            assert.strictEqual(otherTab.getAttribute('aria-selected'), 'false', `step-tab-${other} has aria-selected=false`);

            const otherPanel = elements[`artisan-step-${other}`];
            assert(otherPanel.classList.contains('hidden'), `artisan-step-${other} is hidden`);
        }
    }

    // 4. Check sessionStorage persistence
    assert.strictEqual(sessionStorage.getItem('vk_artisan_step'), String(step), `sessionStorage persisted step ${step}`);
    console.log(`✓ Step ${step} verified: only step-tab-${step} is highlighted in bright gold; panel is visible; persisted to sessionStorage.`);
}

console.log('\n--- Testing Step 3 specifically (User Issue Reproduction) ---');
// Switch to Step 3 and explicitly check that Step 1 is NOT highlighted
setArtisanStepFn(3);
assert(!elements['step-tab-1'].className.includes(activeClassSnippet), 'Step 1: Enhancer is NOT highlighted in bright yellow when Step 3 is active');
assert(elements['step-tab-1'].className.includes(inactiveClassSnippet), 'Step 1: Enhancer has inactive maroon styling');
assert(elements['step-tab-3'].className.includes(activeClassSnippet), 'Step 3: Pricing IS highlighted in bright yellow');
assert(!elements['artisan-step-3'].classList.contains('hidden'), 'Step 3 panel is active and visible');
console.log('✓ Bug verified fixed: Step 1 is inactive maroon, Step 3 is highlighted in bright gold.');

console.log('\n=== ALL 5 STEP NAVIGATION TESTS PASSED ===');
