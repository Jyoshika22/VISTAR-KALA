const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== TEST SUITE: B2B Hub Trending Crafts & Image Resolution ===\n');

// 1. Read files
const productJsPath = path.join(__dirname, 'product.js');
const indexHtmlPath = path.join(__dirname, '..', 'index.html');

const productJs = fs.readFileSync(productJsPath, 'utf8');
const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');

// --- Check 1: Image URL Resolution Helper Unit Tests ---
console.log('--- Check 1: Image URL Resolution (resolveProductImageUrl) ---');

// Extract getCraftFallbackImage and resolveProductImageUrl functions from product.js
const fallbackFnMatch = productJs.match(/function getCraftFallbackImage\([^\)]*\) \{[\s\S]*?\n\}/);
const resolveFnMatch = productJs.match(/function resolveProductImageUrl\([^\)]*\) \{[\s\S]*?\n\}/);
assert(resolveFnMatch, 'resolveProductImageUrl function must exist in product.js');

const resolveProductImageUrl = new Function('rawUrl', 'category', `
    ${fallbackFnMatch ? fallbackFnMatch[0] : ''}
    ${resolveFnMatch[0]}
    return resolveProductImageUrl(rawUrl, category);
`);

// Test cases:
// 1. Backend Windows absolute path (actual data from backend database)
const winPath = 'C:\\Users\\jyosh\\Downloads\\Vistar-Kala-main\\Vistar-Kala-main\\vistar-kala-backend\\uploads\\00ae0fb2-3ea6-41cc-87c3-cec76e7b34bc.jpg';
const resolvedWin = resolveProductImageUrl(winPath);
console.log('  Windows backend path ->', resolvedWin);
assert.strictEqual(
    resolvedWin,
    'http://localhost:4000/uploads/00ae0fb2-3ea6-41cc-87c3-cec76e7b34bc.jpg',
    'Windows file path must resolve to http://localhost:4000/uploads/<filename>'
);

// 2. Relative uploads path
const relPath = '/uploads/sample-craft.jpg';
const resolvedRel = resolveProductImageUrl(relPath);
console.log('  Relative /uploads path ->', resolvedRel);
assert.strictEqual(resolvedRel, 'http://localhost:4000/uploads/sample-craft.jpg');

// 3. Simple uploads without leading slash
const relNoSlash = 'uploads/another-craft.jpg';
const resolvedNoSlash = resolveProductImageUrl(relNoSlash);
console.log('  uploads/ without slash ->', resolvedNoSlash);
assert.strictEqual(resolvedNoSlash, 'http://localhost:4000/uploads/another-craft.jpg');

// 4. Remote HTTP URL
const remoteUrl = 'https://example.com/crafts/artisan.jpg';
const resolvedRemote = resolveProductImageUrl(remoteUrl);
console.log('  Remote HTTP URL ->', resolvedRemote);
assert.strictEqual(resolvedRemote, remoteUrl);

// 5. Data URI
const dataUri = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY44YAAAAASUVORK5CYII=';
const resolvedData = resolveProductImageUrl(dataUri);
console.log('  Data URI -> length', resolvedData.length);
assert.strictEqual(resolvedData, dataUri);

// 6. Null / undefined / empty
assert.strictEqual(resolveProductImageUrl(null), 'warli.png');
assert.strictEqual(resolveProductImageUrl(''), 'warli.png');
assert.strictEqual(resolveProductImageUrl(undefined), 'warli.png');

console.log('✓ Check 1 Passed: All image URL resolution scenarios pass.\n');

// --- Check 2: Static Fallback Cards in index.html Have Proper <img> Tags ---
console.log('--- Check 2: Static Fallback Cards in index.html ---');

// Extract the 4 static cards in index.html
const warliCardMatch = indexHtml.match(/data-category="warli"[\s\S]*?(?=data-category="ikat")/);
const ikatCardMatch = indexHtml.match(/data-category="ikat"[\s\S]*?(?=data-category="pottery")/);
const potteryCardMatch = indexHtml.match(/data-category="pottery"[\s\S]*?(?=data-category="dhokra")/);
const dhokraCardMatch = indexHtml.match(/data-category="dhokra"[\s\S]*?(?=\s*<\/div>\s*<\/main>)/);

assert(warliCardMatch, 'Warli static card must exist');
assert(ikatCardMatch, 'Ikat static card must exist');
assert(potteryCardMatch, 'Pottery static card must exist');
assert(dhokraCardMatch, 'Dhokra static card must exist');

// Verify each card contains its distinct, craft-appropriate <img> tag
[
    { name: 'Warli Canvas', content: warliCardMatch[0], expectedImg: 'warli.png' },
    { name: 'Pochampally Ikat', content: ikatCardMatch[0], expectedImg: 'ikat.png' },
    { name: 'Jaipur Blue Pottery', content: potteryCardMatch[0], expectedImg: 'pottery.png' },
    { name: 'Bastar Dhokra', content: dhokraCardMatch[0], expectedImg: 'dhokra.png' }
].forEach(card => {
    const hasImg = new RegExp(`<img\\s+src="${card.expectedImg}"`).test(card.content);
    console.log(`  Card [${card.name}]: contains <img src="${card.expectedImg}"> -> ${hasImg}`);
    assert(hasImg, `Card [${card.name}] must have an <img> tag with ${card.expectedImg}`);
});

console.log('✓ Check 2 Passed: All 4 static cards contain distinct craft-appropriate <img> elements.\n');

// --- Check 3: Dynamic Product Card Element Creation & Image Wiring ---
console.log('--- Check 3: Dynamic Product Card Element Rendering ---');

class MockElement {
    constructor(tagName = 'div') {
        this.tagName = tagName;
        this.attributes = {};
        this.classList = {
            classes: new Set(),
            add: (c) => this.classList.classes.add(c),
            remove: (c) => this.classList.classes.delete(c),
            contains: (c) => this.classList.classes.has(c)
        };
        this.innerHTML = '';
        this.innerText = '';
        this.src = '';
    }
    setAttribute(k, v) { this.attributes[k] = v; }
    getAttribute(k) { return this.attributes[k]; }
}

global.document = {
    createElement: (tag) => new MockElement(tag),
    getElementById: (id) => null
};

// Evaluate getGIBadgeInfo and createProductCardElement
const badgeFnMatch = productJs.match(/function getGIBadgeInfo\(isGI, authStatus\) \{[\s\S]*?\n\}/);
const createCardFnMatch = productJs.match(/function createProductCardElement\(prod\) \{[\s\S]*?\n\}/);

const getGIBadgeInfo = new Function('isGI', 'authStatus', `
    ${badgeFnMatch[0]}
    return getGIBadgeInfo(isGI, authStatus);
`);

const createProductCardElement = new Function('prod', `
    ${fallbackFnMatch ? fallbackFnMatch[0] : ''}
    ${resolveFnMatch[0]}
    ${badgeFnMatch[0]}
    ${createCardFnMatch[0]}
    return createProductCardElement(prod);
`);

// Test with real backend product shape
const backendProduct = {
    id: "3439e5e9-e1dd-482c-9ef0-9628916a178b",
    name: "Sacred Harvest Celebration Warli Canvas",
    category: "warli",
    craftType: "WARLI",
    origin: "Palghar Master Cluster • Maharashtra",
    price: 2850,
    quantity: 20,
    isGI: true,
    authenticationStatus: "VERIFIED",
    images: [
        {
            id: "98583d2a-6d4e-49c8-a1f4-958fb5a1b9d7",
            url: "C:\\Users\\jyosh\\Downloads\\Vistar-Kala-main\\Vistar-Kala-main\\vistar-kala-backend\\uploads\\00ae0fb2-3ea6-41cc-87c3-cec76e7b34bc.jpg"
        }
    ]
};

const cardEl = createProductCardElement(backendProduct);
console.log('  Rendered Card Category:', cardEl.getAttribute('data-category'));
assert.strictEqual(cardEl.getAttribute('data-category'), 'warli');
assert(cardEl.innerHTML.includes('http://localhost:4000/uploads/00ae0fb2-3ea6-41cc-87c3-cec76e7b34bc.jpg'),
    'Rendered card HTML must contain resolved backend image URL');
assert(cardEl.innerHTML.includes('Sacred Harvest Celebration Warli Canvas'), 'Rendered card HTML must contain product name');
assert(cardEl.innerHTML.includes('₹2,850'), 'Rendered card HTML must contain formatted price');
assert(cardEl.innerHTML.includes('20 Pcs'), 'Rendered card HTML must contain stock');

console.log('✓ Check 3 Passed: Dynamic product card properly renders backend uploaded image and data.\n');

// --- Check 4: Modal ID Support & Fallback Craft Detail Population ---
console.log('--- Check 4: Modal Detail View & Fallback Craft Resolution ---');

const domElements = {
    'product-detail-modal': new MockElement('div'),
    'modal-product-img': new MockElement('img'),
    'modal-product-title': new MockElement('h3'),
    'modal-product-craft-tag': new MockElement('span'),
    'modal-product-desc': new MockElement('p'),
    'modal-product-material': new MockElement('span'),
    'modal-product-origin': new MockElement('span'),
    'modal-product-seller': new MockElement('span'),
    'modal-gi-badge': new MockElement('span'),
    'modal-product-specs': new MockElement('span'),
    'modal-product-moq': new MockElement('span'),
    'modal-product-prodtime': new MockElement('span'),
    'modal-product-custom': new MockElement('span'),
    'modal-product-price-badge': new MockElement('span'),
    'modal-story-heading': new MockElement('h4'),
    'modal-story-body': new MockElement('p'),
    'modal-price-mat-val': new MockElement('span'),
    'modal-price-labor-summary': new MockElement('span'),
    'modal-price-artisans': new MockElement('span'),
    'modal-out-labor': new MockElement('span'),
    'modal-out-cost': new MockElement('span'),
    'modal-out-premium': new MockElement('span'),
    'modal-out-msrp': new MockElement('span'),
    'modal-out-b2b': new MockElement('span')
};

domElements['product-detail-modal'].classList.add('hidden');

global.document.getElementById = (id) => domElements[id] || null;
global.window = {};
global.liveApiProducts = [backendProduct];
global.fetchProductByIdAPI = async () => { throw new Error('API fetchProductById mock'); };

const modalFnMatch = productJs.match(/async function openProductDetailModal\(productId\) \{[\s\S]*?\n\}/);
const closeModalFnMatch = productJs.match(/function closeProductDetailModal\(\) \{[\s\S]*?\n\}/);

const openProductDetailModal = new Function('productId', `
    ${fallbackFnMatch ? fallbackFnMatch[0] : ''}
    ${resolveFnMatch[0]}
    ${badgeFnMatch[0]}
    ${modalFnMatch[0]}
    return openProductDetailModal(productId);
`);

const closeProductDetailModal = new Function(`
    ${closeModalFnMatch[0]}
    return closeProductDetailModal();
`);

(async () => {
    // 1. Test clicking static card 'ikat'
    await openProductDetailModal('ikat');
    assert(!domElements['product-detail-modal'].classList.contains('hidden'), 'Modal must be visible after opening');
    console.log('  Static card [ikat] loaded title:', domElements['modal-product-title'].innerText);
    assert.strictEqual(domElements['modal-product-title'].innerText, 'Double Ikat Silk Stoles (6.5m)');
    assert.strictEqual(domElements['modal-product-img'].src, 'ikat.png');
    assert.strictEqual(domElements['modal-product-price-badge'].innerText, '₹1,950');

    // 2. Test closing modal
    closeProductDetailModal();
    assert(domElements['product-detail-modal'].classList.contains('hidden'), 'Modal must be hidden after closing');
    console.log('  ✓ Modal close verified');

    // 3. Test clicking live backend product
    await openProductDetailModal('3439e5e9-e1dd-482c-9ef0-9628916a178b');
    assert(!domElements['product-detail-modal'].classList.contains('hidden'), 'Modal must be visible');
    console.log('  Live API product loaded title:', domElements['modal-product-title'].innerText);
    console.log('  Live API product resolved img:', domElements['modal-product-img'].src);
    assert.strictEqual(domElements['modal-product-title'].innerText, 'Sacred Harvest Celebration Warli Canvas');
    assert.strictEqual(domElements['modal-product-img'].src, 'http://localhost:4000/uploads/00ae0fb2-3ea6-41cc-87c3-cec76e7b34bc.jpg');

    console.log('✓ Check 4 Passed: Product detail modal successfully resolves both static crafts and live backend products.\n');

    console.log('=== ALL B2B TRENDING CRAFTS TESTS PASSED ===\n');
})();
