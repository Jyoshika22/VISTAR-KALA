const fs = require('fs');
const path = require('path');

console.log('=== RUNNING VOICE-TO-CATALOG TESTS ===\n');

let passed = 0;
let failed = 0;

function assert(condition, message) {
    if (condition) {
        console.log(`PASS: ${message}`);
        passed++;
    } else {
        console.error(`FAIL: ${message}`);
        failed++;
    }
}

// 1. Verify index.html contains necessary DOM IDs and CSS
const htmlPath = 'c:/Users/jyosh/Downloads/Vistar-Kala-main/Vistar-Kala-main/vistar-kala-frontend/index.html';
const htmlContent = fs.readFileSync(htmlPath, 'utf8');

assert(htmlContent.includes('id="btn-mic-toggle"'), 'index.html contains #btn-mic-toggle');
assert(htmlContent.includes('id="mic-icon"'), 'index.html contains #mic-icon');
assert(htmlContent.includes('id="mic-status"'), 'index.html contains #mic-status');
assert(htmlContent.includes('id="audio-waveform"'), 'index.html contains #audio-waveform');
assert(htmlContent.includes('id="artisan-notes-input"'), 'index.html contains #artisan-notes-input');
assert(htmlContent.includes('#audio-waveform.recording .wave-bar'), 'index.html contains #audio-waveform.recording CSS rule');

// 2. Verify main.js code
const mainJsPath = 'c:/Users/jyosh/Downloads/Vistar-Kala-main/Vistar-Kala-main/vistar-kala-frontend/js/main.js';
const mainJsContent = fs.readFileSync(mainJsPath, 'utf8');

assert(mainJsContent.includes('SpeechRecognition'), 'main.js uses Web Speech API (SpeechRecognition)');
assert(mainJsContent.includes('navigator.mediaDevices.getUserMedia'), 'main.js captures real microphone via getUserMedia');
assert(mainJsContent.includes('waveform.classList.add(\'recording\')'), 'main.js activates waveform visual indicator during recording');
assert(mainJsContent.includes('waveform.classList.remove(\'recording\')'), 'main.js stops waveform visual indicator after recording');
assert(mainJsContent.includes('micBtn.classList.add(\'bg-red-600\''), 'main.js applies prominent red recording indicator on mic button');
assert(mainJsContent.includes('fa-solid fa-stop'), 'main.js changes mic icon to stop button during recording');
assert(mainJsContent.includes('document.getElementById(\'mic-status\')'), 'main.js references #mic-status for recording and error messages');

// 3. Verify complete elimination of fake fallback text in recording/transcription
const fakeWarli = "हम वारली चित्रकला चार पीढ़ियों से प्राकृतिक रंगों और चावल के लेप से बना रहे हैं।";
// Extract toggleVoiceRecording function content
const fnMatch = mainJsContent.match(/async function toggleVoiceRecording\(\)[\s\S]*?\n}\n/);
assert(fnMatch !== null, 'toggleVoiceRecording function found');
if (fnMatch) {
    const fnBody = fnMatch[0];
    assert(!fnBody.includes(fakeWarli), 'toggleVoiceRecording does NOT contain hardcoded fake Warli text fallback');
    assert(fnBody.includes('No speech detected'), 'toggleVoiceRecording informs user when no speech is detected without fake text');
    assert(fnBody.includes('Microphone permission was denied'), 'toggleVoiceRecording informs user when mic permission is denied');
    assert(fnBody.includes('No microphone device was detected'), 'toggleVoiceRecording informs user when mic device is not found');
}

// 4. Verify backend aiController.js
const backendPath = 'c:/Users/jyosh/Downloads/Vistar-Kala-main/Vistar-Kala-main/vistar-kala-backend/src/controllers/aiController.js';
const backendContent = fs.readFileSync(backendPath, 'utf8');

const fakeHindiBackend = "यह एक हस्तनिर्मित उत्पाद है जो पारंपरिक तकनीक से बनाया गया है।";
assert(!backendContent.includes(fakeHindiBackend), 'aiController.js does NOT contain hardcoded fake sample Hindi string');
assert(backendContent.includes('req.body.transcript'), 'aiController.js accepts real transcript field');

console.log(`\n=== SUMMARY: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
