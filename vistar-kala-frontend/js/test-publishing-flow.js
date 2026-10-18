const assert = require('assert');
const fs = require('fs');
const path = require('path');

const uiJsPath = path.join(__dirname, 'ui.js');
const uiJsContent = fs.readFileSync(uiJsPath, 'utf8');

console.log('=== TEST SUITE: Artisan Studio Product Publishing Flow & Navigation ===\n');

// -----------------------------------------------------------------------------
// CHECK 1: Static Code Inspection of confirmPublishMode in ui.js
// -----------------------------------------------------------------------------
console.log('--- Check 1: Static Inspection of confirmPublishMode in ui.js ---');

const confirmPublishFnMatch = uiJsContent.match(/async function confirmPublishMode\(mode\) \{[\s\S]*?\n\}/);
assert(confirmPublishFnMatch, 'confirmPublishMode function definition found in ui.js');
const confirmPublishCode = confirmPublishFnMatch[0];

// Assert no navigateTo('b2b') exists inside confirmPublishMode
assert(!confirmPublishCode.includes("navigateTo('b2b')"), 'confirmPublishMode does NOT contain navigateTo(\'b2b\')');
assert(!confirmPublishCode.includes('navigateTo("b2b")'), 'confirmPublishMode does NOT contain navigateTo("b2b")');

// Assert navigateTo('artisan') and setArtisanStep(5) are called in both branches
const artisanNavMatches = confirmPublishCode.match(/navigateTo\(['"]artisan['"]\)/g);
assert(artisanNavMatches && artisanNavMatches.length >= 2, 'confirmPublishMode calls navigateTo(\'artisan\') in both normal and bidding branches');

const step5Matches = confirmPublishCode.match(/setArtisanStep\(5\)/g);
assert(step5Matches && step5Matches.length >= 2, 'confirmPublishMode calls setArtisanStep(5) in both normal and bidding branches');

console.log('✓ Check 1 Passed: Both normal and bidding flows navigate to \'artisan\' and activate Step 5 instead of redirecting to \'b2b\'.\n');

// -----------------------------------------------------------------------------
// CHECK 2: Execution Simulation for Normal Publishing Flow
// -----------------------------------------------------------------------------
console.log('--- Check 2: Normal Fixed-Price Publication Flow Execution ---');

let navigationHistory = [];
let artisanStepsActivated = [];
let modalPublishClosed = false;
let alerts = [];
let confettiCalled = false;
let updateProductPayloads = [];

global.authToken = 'mock-artisan-token';
global.currentUser = { id: 'artisan-1', name: 'Master Warli Artisan', role: 'artisan' };
global.window = {
    _currentDraftProductId: 'prod-uuid-101',
    _lastPublishedProductId: 'prod-uuid-101',
    _currentProduct: { id: 'prod-uuid-101', name: 'Warli Canvas', price: 2850 }
};
global.sessionStorage = {
    getItem: (k) => (k === 'vk_current_product_id' ? 'prod-uuid-101' : null),
    setItem: () => {}
};
global.alert = (msg) => { alerts.push(msg); };
global.confetti = () => { confettiCalled = true; };
global.closePublishModal = () => { modalPublishClosed = true; };
global.navigateTo = (view) => { navigationHistory.push(view); };
global.setArtisanStep = (step) => { artisanStepsActivated.push(step); };
global.updateProductAPI = async (id, payload) => {
    updateProductPayloads.push({ id, payload });
    return { success: true, product: { id, status: 'PUBLISHED', ...payload } };
};
global.createAuctionAPI = async (payload) => {
    return { success: true, auction: { id: 'auction-uuid-201', ...payload } };
};
global.fetchProductByIdAPI = async (id) => {
    return { success: true, product: { id, price: 2850, quantity: 5, productionTimeDays: 7 } };
};
global.document = {
    querySelector: () => ({ disabled: false, innerText: 'Publish Fixed Price Listing →' }),
    getElementById: (id) => {
        if (id === 'add-price' || id === 'step1-product-price') return { value: '2850' };
        if (id === 'add-title' || id === 'step1-product-name') return { value: 'Warli Village Painting' };
        if (id === 'add-description' || id === 'step1-product-desc') return { value: 'Handmade Warli canvas' };
        return null;
    }
};

// Evaluate confirmPublishMode in simulated environment
const executeConfirmPublish = new Function('mode', `
    ${confirmPublishCode}
    return confirmPublishMode(mode);
`);

(async () => {
    // Run normal mode
    await executeConfirmPublish('normal');

    assert.strictEqual(modalPublishClosed, true, 'Publish modal was closed on success');
    assert.strictEqual(updateProductPayloads.length, 1, 'updateProductAPI called once');
    assert.strictEqual(updateProductPayloads[0].id, 'prod-uuid-101', 'Correct product ID passed to updateProductAPI');
    assert.strictEqual(updateProductPayloads[0].payload.status, 'PUBLISHED', 'Status set to PUBLISHED');
    assert(alerts.some(a => a.includes('Fixed price craft listing is now live')), 'Success alert shown to artisan');
    assert.strictEqual(confettiCalled, true, 'Confetti triggered on success');
    assert(!navigationHistory.includes('b2b'), 'Did NOT redirect to B2B portal');
    assert.strictEqual(navigationHistory[navigationHistory.length - 1], 'artisan', 'Navigated to artisan view');
    assert.strictEqual(artisanStepsActivated[artisanStepsActivated.length - 1], 5, 'Activated Step 5: Buyer Chat & Sync');

    console.log('  Navigation called:', navigationHistory);
    console.log('  Artisan steps activated:', artisanStepsActivated);
    console.log('✓ Check 2 Passed: Normal fixed-price publication successfully keeps artisan in Artisan Studio at Step 5.\n');

    // -----------------------------------------------------------------------------
    // CHECK 3: Execution Simulation for Live Bidding / Auction Flow
    // -----------------------------------------------------------------------------
    console.log('--- Check 3: Live Heritage Bidding Publication Flow Execution ---');

    navigationHistory = [];
    artisanStepsActivated = [];
    modalPublishClosed = false;
    alerts = [];
    confettiCalled = false;

    await executeConfirmPublish('bidding');

    assert.strictEqual(modalPublishClosed, true, 'Publish modal was closed on success');
    assert(alerts.some(a => a.includes('Heritage Auction successfully launched')), 'Success auction alert shown to artisan');
    assert.strictEqual(confettiCalled, true, 'Confetti triggered on auction launch');
    assert(!navigationHistory.includes('b2b'), 'Did NOT redirect to B2B portal');
    assert.strictEqual(navigationHistory[navigationHistory.length - 1], 'artisan', 'Navigated to artisan view');
    assert.strictEqual(artisanStepsActivated[artisanStepsActivated.length - 1], 5, 'Activated Step 5: Buyer Chat & Sync');

    console.log('  Navigation called:', navigationHistory);
    console.log('  Artisan steps activated:', artisanStepsActivated);
    console.log('✓ Check 3 Passed: Live Heritage Bidding successfully keeps artisan in Artisan Studio at Step 5.\n');

    // -----------------------------------------------------------------------------
    // CHECK 4: Error Handling & Failure Preservation (No Fake Success / No Navigation)
    // -----------------------------------------------------------------------------
    console.log('--- Check 4: Error Handling When Backend Fails ---');

    navigationHistory = [];
    artisanStepsActivated = [];
    modalPublishClosed = false;
    alerts = [];

    // Make backend reject
    global.updateProductAPI = async () => {
        throw new Error('Database network timeout');
    };

    await executeConfirmPublish('normal');

    assert.strictEqual(modalPublishClosed, false, 'Modal MUST NOT close when API fails');
    assert.strictEqual(navigationHistory.length, 0, 'MUST NOT navigate to any view when API fails');
    assert.strictEqual(artisanStepsActivated.length, 0, 'MUST NOT change step when API fails');
    assert(alerts.some(a => a.includes('Publishing product failed: Database network timeout')), 'Failure alert shown');

    console.log('✓ Check 4 Passed: Publishing failure does not fake success and preserves current state without navigation.\n');

    console.log('=== ALL PUBLISHING FLOW TESTS PASSED (4/4) ===');
})().catch(err => {
    console.error('Test Suite Failed:', err);
    process.exit(1);
});
