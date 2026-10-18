const assert = require('assert');
const fs = require('fs');
const path = require('path');

const uiJsPath = path.join(__dirname, 'ui.js');
const indexHtmlPath = path.join(__dirname, '..', 'index.html');

const uiJsContent = fs.readFileSync(uiJsPath, 'utf8');
const indexHtmlContent = fs.readFileSync(indexHtmlPath, 'utf8');

console.log('=== TEST SUITE: Pricing Factors & Live Price Synchronization ===\n');

// 1. Static Verification
console.log('--- Check 1: HTML & JS Event Handler Wiring ---');
assert(indexHtmlContent.includes('id="slider-artisans"'), 'slider-artisans exists in HTML');
assert(indexHtmlContent.includes('id="val-artisans-cnt"'), 'val-artisans-cnt factor label exists in HTML');
assert(indexHtmlContent.includes('id="slider-hours"'), 'slider-hours exists in HTML');
assert(indexHtmlContent.includes('id="val-hours"'), 'val-hours factor label exists in HTML');
assert(indexHtmlContent.includes('id="slider-material"'), 'slider-material exists in HTML');
assert(indexHtmlContent.includes('id="val-material"'), 'val-material factor label exists in HTML');
assert(indexHtmlContent.includes('id="slider-pack"'), 'slider-pack exists in HTML');
assert(indexHtmlContent.includes('id="val-pack"'), 'val-pack factor label exists in HTML');
assert(indexHtmlContent.includes('onPriceInputChange(this)'), 'onPriceInputChange is attached to price inputs in HTML');
console.log('✓ Passed: All pricing factor elements and event handlers wired in HTML.');

// 2. DOM Mock Environment
class MockElement {
    constructor(id, value = '') {
        this.id = id;
        this.value = value;
        this.innerText = '';
    }
}

const elements = {
    'slider-material': new MockElement('slider-material', '450'),
    'slider-hours': new MockElement('slider-hours', '14'),
    'slider-artisans': new MockElement('slider-artisans', '1'),
    'sel-skill-level': new MockElement('sel-skill-level', '180'),
    'slider-pack': new MockElement('slider-pack', '150'),
    'sel-market-trend': new MockElement('sel-market-trend', '1.0'),
    'sel-complexity': new MockElement('sel-complexity', '1.15'),

    'val-artisans-cnt': new MockElement('val-artisans-cnt'),
    'val-hours': new MockElement('val-hours'),
    'val-material': new MockElement('val-material'),
    'val-pack': new MockElement('val-pack'),
    'val-labor-summary': new MockElement('val-labor-summary'),
    'val-days-req': new MockElement('val-days-req'),
    'val-detailing-lbl': new MockElement('val-detailing-lbl'),

    'out-labor': new MockElement('out-labor'),
    'out-cost': new MockElement('out-cost'),
    'out-market-premium': new MockElement('out-market-premium'),
    'out-msrp': new MockElement('out-msrp'),
    'out-b2b': new MockElement('out-b2b'),

    'step1-product-price': new MockElement('step1-product-price', '2850'),
    'add-price': new MockElement('add-price', '2850'),
    'pcard-price': new MockElement('pcard-price', '₹2,850'),
    'add-title': new MockElement('add-title', 'Warli Painting'),
    'pcard-name': new MockElement('pcard-name', 'Warli Painting')
};

global.document = {
    getElementById: (id) => elements[id] || null
};
global.window = {};
global.authToken = null; // Test unauthenticated local responsiveness
global.console = console;

// Extract functions
const calculatePricingFn = new Function(`
    ${uiJsContent.match(/async function calculatePricing\(\) \{[\s\S]*?\n\}/)[0]}
    return calculatePricing();
`);

const onPriceInputChangeFn = new Function('inputEl', `
    ${uiJsContent.match(/function onPriceInputChange\(inputEl\) \{[\s\S]*?\n\}/)[0]}
    return onPriceInputChange(inputEl);
`);

const updateLiveProductCardFn = new Function(`
    ${uiJsContent.match(/function updateLiveProductCard\(\) \{[\s\S]*?\n\}/)[0]}
    return updateLiveProductCard();
`);
global.updateLiveProductCard = updateLiveProductCardFn;

(async () => {
    // -------------------------------------------------------------
    // TEST 1: Initial Values
    // -------------------------------------------------------------
    console.log('\n--- Check 2: Initial Factor Values ---');
    await calculatePricingFn();

    console.log('  Artisans factor:', elements['val-artisans-cnt'].innerText);
    console.log('  Hours factor:', elements['val-hours'].innerText);
    console.log('  Material factor:', elements['val-material'].innerText);
    console.log('  Packaging factor:', elements['val-pack'].innerText);
    console.log('  Labor summary:', elements['val-labor-summary'].innerText);
    console.log('  Days required:', elements['val-days-req'].innerText);
    console.log('  Out MSRP:', elements['out-msrp'].innerText);

    assert.strictEqual(elements['val-artisans-cnt'].innerText, '1 Artisan');
    assert.strictEqual(elements['val-hours'].innerText, '14 Hours');
    assert.strictEqual(elements['val-material'].innerText, '₹450');
    assert.strictEqual(elements['val-pack'].innerText, '₹150');
    assert(elements['val-labor-summary'].innerText.includes('14 Hrs @ ₹180/hr'));
    console.log('✓ Passed: Initial pricing factors correctly formatted.');

    // -------------------------------------------------------------
    // TEST 2: Multiple Slider Changes (Artisans, Hours, Material, Pack)
    // -------------------------------------------------------------
    console.log('\n--- Check 3: Multiple Slider Changes ---');
    elements['slider-artisans'].value = '3';
    elements['slider-hours'].value = '25';
    elements['slider-material'].value = '1200';
    elements['slider-pack'].value = '350';
    elements['sel-skill-level'].value = '150';
    elements['sel-complexity'].value = '1.30';

    await calculatePricingFn();

    console.log('  Updated Artisans factor:', elements['val-artisans-cnt'].innerText);
    console.log('  Updated Hours factor:', elements['val-hours'].innerText);
    console.log('  Updated Material factor:', elements['val-material'].innerText);
    console.log('  Updated Packaging factor:', elements['val-pack'].innerText);
    console.log('  Updated Labor summary:', elements['val-labor-summary'].innerText);
    console.log('  Updated Detailing label:', elements['val-detailing-lbl'].innerText);
    console.log('  Updated Out MSRP:', elements['out-msrp'].innerText);

    assert.strictEqual(elements['val-artisans-cnt'].innerText, '3 Artisans', 'Artisans pluralized correctly');
    assert.strictEqual(elements['val-hours'].innerText, '25 Hours');
    assert.strictEqual(elements['val-material'].innerText, '₹1,200');
    assert.strictEqual(elements['val-pack'].innerText, '₹350');
    assert(elements['val-labor-summary'].innerText.includes('75 Total Hrs @ ₹150/hr'), 'Total labor hours calculated');
    assert(elements['val-detailing-lbl'].innerText.includes('Fine Line Sacred Lore'), 'Complexity label updated');
    console.log('✓ Passed: Displayed factors and dependent pricing updated dynamically.');

    // -------------------------------------------------------------
    // TEST 3: Returning Sliders to Original Values
    // -------------------------------------------------------------
    console.log('\n--- Check 4: Return Sliders to Original Values ---');
    elements['slider-artisans'].value = '1';
    elements['slider-hours'].value = '14';
    elements['slider-material'].value = '450';
    elements['slider-pack'].value = '150';
    elements['sel-skill-level'].value = '180';
    elements['sel-complexity'].value = '1.15';

    await calculatePricingFn();

    console.log('  Reverted Artisans factor:', elements['val-artisans-cnt'].innerText);
    console.log('  Reverted Hours factor:', elements['val-hours'].innerText);
    console.log('  Reverted Material factor:', elements['val-material'].innerText);
    console.log('  Reverted Packaging factor:', elements['val-pack'].innerText);

    assert.strictEqual(elements['val-artisans-cnt'].innerText, '1 Artisan', 'Returned to singular Artisan');
    assert.strictEqual(elements['val-hours'].innerText, '14 Hours');
    assert.strictEqual(elements['val-material'].innerText, '₹450');
    assert.strictEqual(elements['val-pack'].innerText, '₹150');
    console.log('✓ Passed: All factor displays reliably restored to original values.');

    // -------------------------------------------------------------
    // TEST 4: Manual Price Input Changes
    // -------------------------------------------------------------
    console.log('\n--- Check 5: Manual Price Input Changes & Reversion ---');
    // Change step1-product-price to 3450
    elements['step1-product-price'].value = '3450';
    onPriceInputChangeFn(elements['step1-product-price']);

    console.log('  After setting step1-product-price = 3450:');
    console.log('    add-price.value:', elements['add-price'].value);
    console.log('    pcard-price.innerText:', elements['pcard-price'].innerText);
    console.log('    out-b2b.innerText:', elements['out-b2b'].innerText);

    assert.strictEqual(elements['add-price'].value, 3450, 'add-price synced');
    assert.strictEqual(elements['pcard-price'].innerText, '₹3,450', 'Live product card updated');
    assert(elements['out-b2b'].innerText.includes('3,450'), 'Wholesale rate display updated');

    // Return to original 2850
    elements['step1-product-price'].value = '2850';
    onPriceInputChangeFn(elements['step1-product-price']);

    assert.strictEqual(elements['add-price'].value, 2850);
    assert.strictEqual(elements['pcard-price'].innerText, '₹2,850');
    console.log('✓ Passed: Manual price change correctly synchronizes and returns to original value.');

    console.log('\n=== ALL PRICING VERIFICATION CHECKS PASSED (5/5) ===');
})();
