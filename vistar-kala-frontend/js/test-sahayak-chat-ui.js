const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== TEST SUITE: Sahayak AI Chat Window UI & Layout ===\n');

// 1. Read files
const chatJsPath = path.join(__dirname, 'chat.js');
const indexHtmlPath = path.join(__dirname, '..', 'index.html');

const chatJs = fs.readFileSync(chatJsPath, 'utf8');
const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');

// --- Check 1: HTML Structure and Responsive Classes in index.html ---
console.log('--- Check 1: HTML Structure & Class Verification in index.html ---');

// Drawer container
const drawerMatch = indexHtml.match(/<div id="sahayak-chat-drawer"[\s\S]*?class="([^"]+)"/);
assert(drawerMatch, '#sahayak-chat-drawer must exist in index.html');
const drawerClasses = drawerMatch[1].split(/\s+/);
console.log('  Drawer classes:', drawerClasses.join(' '));

assert(drawerClasses.includes('flex-col'), 'Drawer must include flex-col for vertical column layout');
assert(drawerClasses.includes('hidden'), 'Drawer must start hidden by default');
assert(drawerClasses.some(c => c.includes('w-[calc(100vw-2rem)]') || c.includes('w-[calc(100vw-32px)]')), 'Drawer must be responsive width on mobile');
assert(drawerClasses.includes('sm:w-96'), 'Drawer must have fixed comfortable width on sm+ screens');
assert(drawerClasses.some(c => c.includes('max-h-')), 'Drawer must have max-height constraint to avoid viewport overflow');

// Header, Messages, Chips, Input layout
const headerMatch = indexHtml.match(/<!-- Bot Header -->[\s\S]*?<div class="([^"]+)"/);
assert(headerMatch && headerMatch[1].includes('shrink-0'), 'Bot Header must have shrink-0');

const messagesMatch = indexHtml.match(/<div id="bot-messages" class="([^"]+)"/);
assert(messagesMatch, '#bot-messages must exist');
const msgClasses = messagesMatch[1].split(/\s+/);
assert(msgClasses.includes('flex-1'), '#bot-messages must have flex-1 to fill available space');
assert(msgClasses.includes('overflow-y-auto'), '#bot-messages must have overflow-y-auto for independent scrolling');

const chipsMatch = indexHtml.match(/<!-- Quick Questions Carousel -->[\s\S]*?<div[\s\S]*?class="([^"]+)"/);
assert(chipsMatch && chipsMatch[1].includes('shrink-0'), 'Quick Questions carousel must have shrink-0');

const inputMatch = indexHtml.match(/<!-- Bot Input Box -->[\s\S]*?<div class="([^"]+)"/);
assert(inputMatch && inputMatch[1].includes('shrink-0'), 'Input Box container must have shrink-0');

const botInputElMatch = indexHtml.match(/<input type="text" id="bot-input"[\s\S]*?class="([^"]+)"/);
assert(botInputElMatch && botInputElMatch[1].includes('py-2.5'), '#bot-input must have vertical padding (py-2.5) for proper visibility');

console.log('✓ Check 1 Passed: All responsive layout, flex-col, and padding classes verified in index.html.\n');

// --- Check 2: toggleBot / toggleSahayakBot / closeSahayakBot in chat.js ---
console.log('--- Check 2: JavaScript Toggle & Close Behavior ---');

class MockElement {
    constructor(id) {
        this.id = id;
        this.classes = new Set();
        this.innerHTML = '';
        this.value = '';
        this.scrollTop = 0;
        this.scrollHeight = 100;
        this._focused = false;
    }
    get classList() {
        const self = this;
        return {
            add(...cls) { cls.forEach(c => self.classes.add(c)); },
            remove(...cls) { cls.forEach(c => self.classes.delete(c)); },
            contains(c) { return self.classes.has(c); },
            toggle(c) {
                if (self.classes.has(c)) self.classes.delete(c);
                else self.classes.add(c);
            }
        };
    }
    focus() { this._focused = true; }
    appendChild(child) { this.innerHTML += child.outerHTML || child.innerHTML || ''; }
}

const mockDrawer = new MockElement('sahayak-chat-drawer');
mockDrawer.classList.add('hidden', 'flex-col');

const mockInput = new MockElement('bot-input');
const mockMessages = new MockElement('bot-messages');

const domElements = {
    'sahayak-chat-drawer': mockDrawer,
    'bot-input': mockInput,
    'bot-messages': mockMessages
};

global.document = {
    getElementById: (id) => domElements[id] || null,
    createElement: (tag) => new MockElement(tag)
};
global.window = {
    speechSynthesis: null
};
global.currentLang = 'en';
global.translateDynamic = async (t) => t;

// Evaluate chat.js
const toggleBotMatch = chatJs.match(/function toggleBot\(\) \{[\s\S]*?\n\}/);
const toggleSahayakMatch = chatJs.match(/function toggleSahayakBot\(\) \{[\s\S]*?\n\}/);
const closeSahayakMatch = chatJs.match(/function closeSahayakBot\(\) \{[\s\S]*?\n\}/);
const sendBotMessageMatch = chatJs.match(/async function sendBotMessage\(\) \{[\s\S]*?\n\}/);
const askBotPresetMatch = chatJs.match(/function askBotPreset\(topic\) \{[\s\S]*?\n\}/);

assert(toggleBotMatch && toggleSahayakMatch && closeSahayakMatch, 'Chat functions must exist in chat.js');

const toggleBot = new Function(`
    let isBotOpen = false;
    ${toggleBotMatch[0]}
    return toggleBot;
`)();

const closeSahayakBot = new Function(`
    let isBotOpen = true;
    ${closeSahayakMatch[0]}
    return closeSahayakBot;
`)();

// 1. Initial state
assert(mockDrawer.classList.contains('hidden'), 'Drawer must initially be hidden');

// 2. Open drawer via toggleBot
toggleBot();
assert(!mockDrawer.classList.contains('hidden'), 'Drawer must not be hidden when opened');
assert(mockDrawer.classList.contains('flex'), 'Drawer must have flex class when opened');
assert(mockDrawer.classList.contains('flex-col'), 'Drawer must have flex-col class when opened');
console.log('  Drawer opened successfully with [flex, flex-col]');

// 3. Close drawer via toggleBot
toggleBot();
assert(mockDrawer.classList.contains('hidden'), 'Drawer must be hidden after toggle close');
assert(!mockDrawer.classList.contains('flex'), 'Drawer must not have flex class after close');
assert(!mockDrawer.classList.contains('flex-col'), 'Drawer must not have flex-col class after close');
console.log('  Drawer closed successfully (classes cleaned up)');

// 4. Open again and test explicit closeSahayakBot
toggleBot();
assert(!mockDrawer.classList.contains('hidden'), 'Drawer must be open again');
closeSahayakBot();
assert(mockDrawer.classList.contains('hidden'), 'Drawer must be hidden by closeSahayakBot');
assert(!mockDrawer.classList.contains('flex'), 'Drawer must not have flex after closeSahayakBot');
console.log('  Drawer explicitly closed via closeSahayakBot()');

console.log('✓ Check 2 Passed: Open/Close/Toggle behavior fully verified without state desync.\n');

// --- Check 3: Chat Messaging & Preset Quick Questions ---
console.log('--- Check 3: Messaging and Preset Interaction ---');

const sendBotMessage = new Function(`
    ${sendBotMessageMatch[0]}
    return sendBotMessage;
`)();

const askBotPreset = new Function(`
    let sendBotMessage = ${sendBotMessageMatch[0]};
    ${askBotPresetMatch[0]}
    return askBotPreset;
`)();

(async () => {
    // Test sending custom user message
    mockInput.value = 'How do I check my cluster sales?';
    await sendBotMessage();
    assert.strictEqual(mockInput.value, '', 'Input must be cleared after sending message');
    assert(mockMessages.innerHTML.includes('How do I check my cluster sales?'), 'User message must be appended to messages container');

    // Test askBotPreset('ranking')
    mockInput.value = '';
    askBotPreset('ranking');
    assert(mockMessages.innerHTML.includes('rank #1 in my Warli cluster'), 'Preset question must be submitted');

    console.log('✓ Check 3 Passed: User messaging and preset chips function correctly.\n');

    console.log('=== ALL SAHAYAK AI CHAT WINDOW TESTS PASSED ===\n');
})();
