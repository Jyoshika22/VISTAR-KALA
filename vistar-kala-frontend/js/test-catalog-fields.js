const assert = require('assert');
const fs = require('fs');
const path = require('path');

// 1. Verify files exist and read content
const uiJsPath = path.join(__dirname, 'ui.js');
const indexHtmlPath = path.join(__dirname, '..', 'index.html');

const uiJsContent = fs.readFileSync(uiJsPath, 'utf8');
const indexHtmlContent = fs.readFileSync(indexHtmlPath, 'utf8');

console.log('=== TEST SUITE: Catalog Field Population & Manual Edit Preservation ===\n');

// 2. Check Requirement 1 & 2: Removal of duplicate conditions & applying manual-edit check before assignment
console.log('--- Check 1: Manual-edit checks and removal of duplicate conditions ---');
assert(!uiJsContent.includes('!catTitle._manuallyEdited || !catTitle.value'), 'Duplicate condition (!catTitle._manuallyEdited || !catTitle.value) was removed');
assert(!uiJsContent.includes('!catMedium._manuallyEdited || !catMedium.value'), 'Duplicate condition (!catMedium._manuallyEdited || !catMedium.value) was removed');
assert(!uiJsContent.includes('!catSpecs._manuallyEdited || !catSpecs.value'), 'Duplicate condition (!catSpecs._manuallyEdited || !catSpecs.value) was removed');
assert(uiJsContent.includes('if (catTitle && !catTitle._manuallyEdited)'), 'catTitle checks manual edit BEFORE assigning');
assert(uiJsContent.includes('if (catMedium && !catMedium._manuallyEdited)'), 'catMedium checks manual edit BEFORE assigning');
assert(uiJsContent.includes('if (catSpecs && !catSpecs._manuallyEdited)'), 'catSpecs checks manual edit BEFORE assigning');
console.log('✓ Passed: Manual-edit checks applied strictly before assignment without duplicate conditions.');

// 3. Check Requirement 4: Consistent add-title and add-description population without duplicate assignments
console.log('\n--- Check 2: Consistent add-title & add-description population ---');
assert(uiJsContent.includes('if (addTitle && !addTitle._manuallyEdited)'), 'addTitle checks manual edit before assigning');
assert(uiJsContent.includes('if (addDesc && !addDesc._manuallyEdited)'), 'addDesc checks manual edit before assigning');
assert(uiJsContent.includes('addTitle.value = catTitle ? catTitle.value : extractedTitle;'), 'addTitle populated cleanly without redundant nested ternaries');
console.log('✓ Passed: add-title and add-description populated cleanly and consistently.');

// 4. Check Requirement 5: Inspect _manuallyEdited and input event listeners
console.log('\n--- Check 3: _manuallyEdited wiring and input event listeners ---');
assert(indexHtmlContent.includes('id="cat-title"') && indexHtmlContent.includes('oninput="onCatFieldInput(this)"'), 'cat-title has oninput="onCatFieldInput(this)"');
assert(indexHtmlContent.includes('id="cat-medium"') && indexHtmlContent.includes('oninput="onCatFieldInput(this)"'), 'cat-medium has oninput="onCatFieldInput(this)"');
assert(indexHtmlContent.includes('id="cat-specs"') && indexHtmlContent.includes('oninput="onCatFieldInput(this)"'), 'cat-specs has oninput="onCatFieldInput(this)"');
assert(indexHtmlContent.includes('id="add-title"') && indexHtmlContent.includes('oninput="onCatFieldInput(this)"'), 'add-title has oninput="onCatFieldInput(this)"');
assert(indexHtmlContent.includes('id="add-description"') && indexHtmlContent.includes('oninput="onCatFieldInput(this)"'), 'add-description has oninput="onCatFieldInput(this)"');
assert(uiJsContent.includes('initCatalogFieldListeners'), 'initCatalogFieldListeners registers standard input listeners');
console.log('✓ Passed: _manuallyEdited works with existing and initialized input event listeners.');

// 5. Dynamic DOM Simulation for Requirement 3 & 8 (Testing with 2 distinct product inputs)
console.log('\n--- Check 4: Testing with Two Different Product Inputs ---');

// Mock DOM elements
class MockElement {
    constructor(id) {
        this.id = id;
        this.value = '';
        this._manuallyEdited = false;
        this.listeners = {};
    }
    addEventListener(type, fn) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(fn);
    }
    dispatchEvent(type) {
        if (this.listeners[type]) {
            this.listeners[type].forEach(fn => fn({ target: this }));
        }
    }
}

const elements = {
    'artisan-notes-input': new MockElement('artisan-notes-input'),
    'cat-title': new MockElement('cat-title'),
    'cat-medium': new MockElement('cat-medium'),
    'cat-specs': new MockElement('cat-specs'),
    'add-title': new MockElement('add-title'),
    'add-description': new MockElement('add-description'),
    'btn-extract-text': new MockElement('btn-extract-text'),
    'text-option-feedback': { classList: { remove() {}, add() {} } },
    'text-option-feedback-msg': { innerText: '' },
    'step1-craft-category': new MockElement('step1-craft-category'),
    'step1-product-name': new MockElement('step1-product-name')
};

// Setup global mock environment
global.document = {
    getElementById: (id) => elements[id] || null,
    readyState: 'complete',
    addEventListener: () => {}
};
global.window = {
    _currentCraftSample: null
};
global.currentLang = 'en';
global.alert = () => {};
global.updateLiveProductCard = () => {};

// Evaluate the functions from ui.js
const onCatFieldInput = new Function('inputEl', `
    ${uiJsContent.match(/function onCatFieldInput\(inputEl\) \{[\s\S]*?\n\}/)[0]}
    return onCatFieldInput(inputEl);
`);

const processTextDescription = new Function(`
    ${uiJsContent.match(/async function processTextDescription\(\) \{[\s\S]*?\n\}/)[0]}
    return processTextDescription();
`);

(async () => {
    // -------------------------------------------------------------
    // TEST RUN 1: Jaipur Blue Pottery Ceramic Vase
    // -------------------------------------------------------------
    const input1 = "Handcrafted Jaipur Blue Pottery ceramic flower vase with glazed cobalt motifs, 12x6 inches";
    elements['artisan-notes-input'].value = input1;
    
    await processTextDescription();

    const result1Title = elements['cat-title'].value;
    const result1Medium = elements['cat-medium'].value;
    const result1Specs = elements['cat-specs'].value;
    const result1AddTitle = elements['add-title'].value;
    const result1AddDesc = elements['add-description'].value;

    console.log('Test Run 1 Output (Jaipur Blue Pottery):');
    console.log('  Product Title: ', result1Title);
    console.log('  Craft Form/Medium: ', result1Medium);
    console.log('  Dimensions/Specs: ', result1Specs);
    console.log('  Add Title: ', result1AddTitle);
    console.log('  Add Description: ', result1AddDesc);

    assert(result1Title.includes('Jaipur Blue Pottery') || result1Title.includes('Ceramic flower vase'), 'Title 1 extracted dynamically');
    assert(result1Medium.includes('Quartz Powder & Glaze'), 'Medium 1 extracted quartz/glaze');
    assert(result1Specs.includes('12x6 inches') || result1Specs.includes('12x6 Inches'), 'Specs 1 extracted 12x6 inches');
    assert.strictEqual(result1AddTitle, result1Title, 'add-title matches cat-title');
    assert.strictEqual(result1AddDesc, input1, 'add-description matches input 1');
    console.log('✓ Test Run 1 Passed: Correctly populated from Product 1 input.');

    // -------------------------------------------------------------
    // TEST RUN 2: Pochampally Ikat Silk Saree (different craft & dimensions)
    // -------------------------------------------------------------
    const input2 = "Handloom Pochampally Ikat pure silk saree woven with natural dyes, 5.5 meters length";
    elements['artisan-notes-input'].value = input2;

    await processTextDescription();

    const result2Title = elements['cat-title'].value;
    const result2Medium = elements['cat-medium'].value;
    const result2Specs = elements['cat-specs'].value;
    const result2AddTitle = elements['add-title'].value;
    const result2AddDesc = elements['add-description'].value;

    console.log('\nTest Run 2 Output (Pochampally Ikat Silk):');
    console.log('  Product Title: ', result2Title);
    console.log('  Craft Form/Medium: ', result2Medium);
    console.log('  Dimensions/Specs: ', result2Specs);
    console.log('  Add Title: ', result2AddTitle);
    console.log('  Add Description: ', result2AddDesc);

    assert(result2Title !== result1Title, 'Title updated for genuinely new product input (not stale)');
    assert(result2Medium !== result1Medium, 'Medium updated for genuinely new product input (not stale)');
    assert(result2Specs !== result1Specs, 'Specs updated for genuinely new product input (not stale)');
    assert(result2Medium.includes('Pure Mulberry Silk'), 'Medium 2 contains Pure Mulberry Silk');
    assert(result2Medium.includes('Natural Herbal Dyes'), 'Medium 2 contains Natural Herbal Dyes');
    assert(result2Specs.includes('5.5 meters'), 'Specs 2 contains 5.5 meters');
    console.log('✓ Test Run 2 Passed: Fields cleanly updated for distinct Product 2 without stale values.');

    // -------------------------------------------------------------
    // TEST RUN 3: Manual Edit Preservation Test
    // -------------------------------------------------------------
    console.log('\n--- Check 5: Manual Edit Preservation ---');
    // Simulate user editing cat-title manually
    const userCustomTitle = "Master Artisan Royal Floral Collection - Limited Edition";
    elements['cat-title'].value = userCustomTitle;
    onCatFieldInput(elements['cat-title']); // Simulates oninput triggering
    assert.strictEqual(elements['cat-title']._manuallyEdited, true, '_manuallyEdited is true after user input');

    // Now re-run extraction with a new description: Bastar Dhokra Bell Metal
    const input3 = "Ancient Bastar Dhokra bell metal sculpture molded with natural beeswax, 8x5 inches";
    elements['artisan-notes-input'].value = input3;
    await processTextDescription();

    console.log('After analyzing new craft with user manual edit on Product Title:');
    console.log('  cat-title.value (MUST remain user custom title):', elements['cat-title'].value);
    console.log('  cat-medium.value (MUST update to new craft medium):', elements['cat-medium'].value);
    console.log('  cat-specs.value (MUST update to new craft specs):', elements['cat-specs'].value);

    assert.strictEqual(elements['cat-title'].value, userCustomTitle, 'User manual title edit was preserved and NOT overwritten');
    assert(elements['cat-medium'].value.includes('Lost-Wax Cast Bell Metal'), 'Medium was updated because it was not manually edited');
    assert(elements['cat-specs'].value.includes('8x5 inches') || elements['cat-specs'].value.includes('8x5 Inches'), 'Specs was updated because it was not manually edited');
    console.log('✓ Passed: Manual edits are strictly preserved while unedited fields update dynamically.');

    console.log('\n=== ALL VERIFICATION CHECKS PASSED (5/5) ===');
})();
