const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== TEST SUITE: AI Image Enhancer Option Buttons & Presets ===\n');

// 1. Read files
const uiJsPath = path.join(__dirname, 'ui.js');
const indexHtmlPath = path.join(__dirname, '..', 'index.html');

const uiJs = fs.readFileSync(uiJsPath, 'utf8');
const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');

// --- Check 1: HTML Element Verification in index.html ---
console.log('--- Check 1: HTML Buttons and Presets in index.html ---');

// AI Enhancement Preset Option Buttons
assert(indexHtml.includes('id="preset-studio-lighting"'), '#preset-studio-lighting button must exist in index.html');
assert(indexHtml.includes('id="preset-bg-clean"'), '#preset-bg-clean button must exist in index.html');
assert(indexHtml.includes('id="preset-4k-upscale"'), '#preset-4k-upscale button must exist in index.html');
assert(indexHtml.includes('onclick="applyImageEnhancePreset(\'lighting\')"'), '#preset-studio-lighting has onclick binding');
assert(indexHtml.includes('onclick="applyImageEnhancePreset(\'bg\')"'), '#preset-bg-clean has onclick binding');
assert(indexHtml.includes('onclick="applyImageEnhancePreset(\'upscale\')"'), '#preset-4k-upscale has onclick binding');

// Craft Preset Option Buttons
assert(indexHtml.includes('id="craft-btn-warli"'), '#craft-btn-warli button must exist in index.html');
assert(indexHtml.includes('id="craft-btn-ikat"'), '#craft-btn-ikat button must exist in index.html');
assert(indexHtml.includes('id="craft-btn-pottery"'), '#craft-btn-pottery button must exist in index.html');
assert(indexHtml.includes('id="craft-btn-dhokra"'), '#craft-btn-dhokra button must exist in index.html');
assert(indexHtml.includes('onclick="selectCraftSample(\'warli\')"'), '#craft-btn-warli has onclick binding');
assert(indexHtml.includes('onclick="selectCraftSample(\'ikat\')"'), '#craft-btn-ikat has onclick binding');
assert(indexHtml.includes('onclick="selectCraftSample(\'pottery\')"'), '#craft-btn-pottery has onclick binding');
assert(indexHtml.includes('onclick="selectCraftSample(\'dhokra\')"'), '#craft-btn-dhokra has onclick binding');

// Photo Enhancement Action Button
assert(indexHtml.includes('id="btn-photo-enhance"'), '#btn-photo-enhance must exist in index.html');
assert(indexHtml.includes('onclick="triggerPhotoEnhancement()"'), '#btn-photo-enhance has onclick binding');

console.log('✓ Check 1 Passed: All HTML option buttons, IDs, and onclick bindings verified in index.html.\n');

// --- Check 2: JavaScript Function Implementations in ui.js ---
console.log('--- Check 2: JavaScript Implementation Verification in ui.js ---');

assert(uiJs.includes('function applyImageEnhancePreset(presetType)'), 'applyImageEnhancePreset is defined in ui.js');
assert(uiJs.includes('function selectCraftSample(craftKey)'), 'selectCraftSample is defined in ui.js');
assert(uiJs.includes('function initImageEnhanceButtons()'), 'initImageEnhanceButtons is defined in ui.js');
assert(uiJs.includes('function triggerPhotoEnhancement()'), 'triggerPhotoEnhancement is defined in ui.js');
assert(uiJs.includes('window._currentEnhancePreset = presetType;'), 'applyImageEnhancePreset tracks current active preset');
assert(uiJs.includes('brightness(1.12) contrast(1.08)'), 'applyImageEnhancePreset applies studio lighting filter');
assert(uiJs.includes('drop-shadow(0 15px 25px rgba(0,0,0,0.8)) contrast(1.05)'), 'applyImageEnhancePreset applies background shadow filter');
assert(uiJs.includes('contrast(1.15) saturate(1.1)'), 'applyImageEnhancePreset applies 4K upscale filter');

console.log('✓ Check 2 Passed: Functions and preset filter definitions verified in ui.js.\n');

// --- Check 3: DOM Simulation of applyImageEnhancePreset ---
console.log('--- Check 3: DOM Simulation of applyImageEnhancePreset ---');

class MockElement {
    constructor(id) {
        this.id = id;
        this.className = '';
        this.style = {};
        this.src = '';
        this.innerText = '';
        this.innerHTML = '';
        this.value = '';
        this.attributes = {};
        this.listeners = {};
        this.classList = {
            classes: new Set(),
            add: (c) => this.classList.classes.add(c),
            remove: (c) => this.classList.classes.delete(c),
            contains: (c) => this.classList.classes.has(c)
        };
    }
    setAttribute(k, v) { this.attributes[k] = v; }
    getAttribute(k) { return this.attributes[k] || null; }
    addEventListener(type, fn) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(fn);
    }
    dispatchEvent(event) {
        const type = event.type || event;
        if (this.listeners[type]) {
            this.listeners[type].forEach(fn => fn(event));
        }
    }
}

const mockElements = {
    'img-src-after': new MockElement('img-src-after'),
    'img-src-before': new MockElement('img-src-before'),
    'pcard-img': new MockElement('pcard-img'),
    'txt-after-desc': new MockElement('txt-after-desc'),
    'preset-studio-lighting': new MockElement('preset-studio-lighting'),
    'preset-bg-clean': new MockElement('preset-bg-clean'),
    'preset-4k-upscale': new MockElement('preset-4k-upscale'),
    'craft-btn-warli': new MockElement('craft-btn-warli'),
    'craft-btn-ikat': new MockElement('craft-btn-ikat'),
    'craft-btn-pottery': new MockElement('craft-btn-pottery'),
    'craft-btn-dhokra': new MockElement('craft-btn-dhokra'),
    'step1-product-name': new MockElement('step1-product-name'),
    'step1-craft-category': new MockElement('step1-craft-category'),
    'step1-product-price': new MockElement('step1-product-price'),
    'step1-cluster-origin': new MockElement('step1-cluster-origin'),
    'step1-product-desc': new MockElement('step1-product-desc'),
    'step1-product-stock': new MockElement('step1-product-stock'),
    'btn-photo-enhance': new MockElement('btn-photo-enhance')
};

global.document = {
    getElementById: (id) => mockElements[id] || null,
    readyState: 'complete',
    addEventListener: () => {}
};
global.window = {};
global.sessionStorage = {
    removeItem: () => {},
    setItem: () => {},
    getItem: () => null
};

// Evaluate the functions extracted from ui.js
const applyImageEnhancePresetFn = new Function('presetType', `
    ${uiJs.match(/function applyImageEnhancePreset\(presetType\) \{[\s\S]*?\n\}/)[0]}
    return applyImageEnhancePreset(presetType);
`);

const selectCraftSampleFn = new Function('craftKey', `
    ${uiJs.match(/function selectCraftSample\(craftKey\) \{[\s\S]*?\n\}/)[0]}
    return selectCraftSample(craftKey);
`);

const initImageEnhanceButtonsFn = new Function(`
    let applyImageEnhancePreset = ${uiJs.match(/function applyImageEnhancePreset\(presetType\) \{[\s\S]*?\n\}/)[0]};
    let selectCraftSample = ${uiJs.match(/function selectCraftSample\(craftKey\) \{[\s\S]*?\n\}/)[0]};
    let triggerPhotoEnhancement = () => {};
    ${uiJs.match(/function initImageEnhanceButtons\(\) \{[\s\S]*?\n\}/)[0]}
    return initImageEnhanceButtons();
`);

// Test Preset 1: Studio Lighting
applyImageEnhancePresetFn('lighting');
assert(mockElements['preset-studio-lighting'].className.includes('bg-gold-500'), 'Studio Lighting button highlighted in gold');
assert(mockElements['preset-bg-clean'].className.includes('bg-maroon-900'), 'Clean BG button in inactive maroon');
assert(mockElements['preset-4k-upscale'].className.includes('bg-maroon-900'), '4K Upscale button in inactive maroon');
assert.strictEqual(mockElements['preset-studio-lighting'].getAttribute('aria-pressed'), 'true');
assert.strictEqual(mockElements['preset-bg-clean'].getAttribute('aria-pressed'), 'false');
assert.strictEqual(mockElements['img-src-after'].style.filter, 'brightness(1.12) contrast(1.08)');
assert.strictEqual(mockElements['pcard-img'].style.filter, 'brightness(1.12) contrast(1.08)');
assert(mockElements['txt-after-desc'].innerHTML.includes('Studio softbox lighting'), 'Description updated for lighting');
console.log('✓ Preset 1 (Studio Lighting) successfully verified: active styling, filter applied, synchronized to preview card.');

// Test Preset 2: Clean Background
applyImageEnhancePresetFn('bg');
assert(mockElements['preset-bg-clean'].className.includes('bg-gold-500'), 'Clean BG button highlighted in gold');
assert(mockElements['preset-studio-lighting'].className.includes('bg-maroon-900'), 'Studio Lighting button in inactive maroon');
assert.strictEqual(mockElements['preset-bg-clean'].getAttribute('aria-pressed'), 'true');
assert.strictEqual(mockElements['img-src-after'].style.filter, 'drop-shadow(0 15px 25px rgba(0,0,0,0.8)) contrast(1.05)');
assert.strictEqual(mockElements['pcard-img'].style.filter, 'drop-shadow(0 15px 25px rgba(0,0,0,0.8)) contrast(1.05)');
assert(mockElements['txt-after-desc'].innerHTML.includes('Clean isolated background'), 'Description updated for background');
console.log('✓ Preset 2 (Clean Background) successfully verified: active styling, drop-shadow filter applied.');

// Test Preset 3: 4K Upscale
applyImageEnhancePresetFn('upscale');
assert(mockElements['preset-4k-upscale'].className.includes('bg-gold-500'), '4K Upscale button highlighted in gold');
assert(mockElements['preset-bg-clean'].className.includes('bg-maroon-900'), 'Clean BG button in inactive maroon');
assert.strictEqual(mockElements['preset-4k-upscale'].getAttribute('aria-pressed'), 'true');
assert.strictEqual(mockElements['img-src-after'].style.filter, 'contrast(1.15) saturate(1.1)');
assert.strictEqual(mockElements['pcard-img'].style.filter, 'contrast(1.15) saturate(1.1)');
assert(mockElements['txt-after-desc'].innerHTML.includes('4K texture sharp'), 'Description updated for upscale');
console.log('✓ Preset 3 (4K Upscale) successfully verified: active styling, contrast/saturate filter applied.\n');

// --- Check 4: Craft Selection with Preset Preservation ---
console.log('--- Check 4: Craft Selection with Preset Preservation ---');

// Active preset is 'upscale'. Now switch craft to 'pottery'
selectCraftSampleFn('pottery');
assert(mockElements['craft-btn-pottery'].className.includes('bg-gold-500'), 'Pottery button has active gold highlight');
assert(mockElements['craft-btn-warli'].className.includes('bg-maroon-950'), 'Warli button has inactive maroon styling');
assert.strictEqual(mockElements['img-src-before'].src, 'pottery.png', 'Before image updated to pottery.png');
assert.strictEqual(mockElements['img-src-after'].src, 'pottery.png', 'After image updated to pottery.png');
assert.strictEqual(mockElements['img-src-after'].style.filter, 'contrast(1.15) saturate(1.1)', 'Active upscale filter preserved across craft change');
assert.strictEqual(mockElements['pcard-img'].style.filter, 'contrast(1.15) saturate(1.1)', 'Preview card filter preserved across craft change');
assert.strictEqual(mockElements['step1-product-name'].value, 'Jaipur Blue Pottery Glazed Floral Urn Set', 'Product title synced');
assert.strictEqual(mockElements['step1-craft-category'].value, 'pottery', 'Category synced');
assert.strictEqual(mockElements['step1-product-price'].value, 1420, 'Price synced');

console.log('✓ Check 4 Passed: Craft selection updates UI state and preserves active preset filter.\n');

// --- Check 5: Event Listener Wiring via initImageEnhanceButtons ---
console.log('--- Check 5: Event Listener Wiring via initImageEnhanceButtons ---');

initImageEnhanceButtonsFn();

// Test clicking via event dispatch
assert(mockElements['preset-studio-lighting'].listeners['click'].length > 0, 'click listener registered on preset-studio-lighting');
assert(mockElements['craft-btn-dhokra'].listeners['click'].length > 0, 'click listener registered on craft-btn-dhokra');

// Dispatch click event on preset-studio-lighting
mockElements['preset-studio-lighting'].dispatchEvent({ type: 'click', preventDefault: () => {} });
assert(mockElements['preset-studio-lighting'].className.includes('bg-gold-500'), 'Click event listener triggered applyImageEnhancePreset');
assert.strictEqual(mockElements['img-src-after'].style.filter, 'brightness(1.12) contrast(1.08)');

// Dispatch click event on craft-btn-dhokra
mockElements['craft-btn-dhokra'].dispatchEvent({ type: 'click', preventDefault: () => {} });
assert(mockElements['craft-btn-dhokra'].className.includes('bg-gold-500'), 'Click event listener triggered selectCraftSample');
assert.strictEqual(mockElements['img-src-after'].src, 'dhokra.png');

console.log('✓ Check 5 Passed: Event listeners handle clicks and update UI state correctly.\n');

console.log('=== ALL AI IMAGE ENHANCER OPTION BUTTON TESTS PASSED ===\n');
process.exit(0);
