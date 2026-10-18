/**
 * Vistar Kala - Main Application Entry Point & Initialization
 * Real Session & API Lifecycle Management
 */

let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;
let voiceAudioStream = null;
let activeSpeechRecognition = null;
let liveTranscribedSpeech = '';

// ─── ARTISAN PORTAL ROUTE GUARD ─────────────────────────────────────────────
const _origNavigateTo = typeof navigateTo === 'function' ? navigateTo : (window.navigateTo || function () { });

window.navigateTo = function (pageId) {
    if (pageId === 'artisan') {
        const token = localStorage.getItem('vk_token') || (typeof authToken !== 'undefined' ? authToken : null);
        let user = typeof currentUser !== 'undefined' ? currentUser : null;
        if (!user) {
            try {
                user = JSON.parse(localStorage.getItem('vk_user') || 'null');
            } catch (e) {
                user = null;
            }
        }

        // 1. If there is no valid logged-in user, redirect to/show login screen
        if (!token || !user) {
            if (typeof selectPortalRole === 'function') selectPortalRole('artisan');
            return _origNavigateTo('login');
        }

        // 2. If user is logged in but role is not "artisan", do not allow access
        if (user.role !== 'artisan') {
            alert('Access restricted: Only registered artisans can access the Artisan Studio.');
            return;
        }
    }

    // 3. If the user is an artisan, allow normal navigation
    return _origNavigateTo(pageId);
};
navigateTo = window.navigateTo;

document.addEventListener('DOMContentLoaded', async () => {
    // Set Footer Year
    const yearEl = document.getElementById('year');
    if (yearEl) yearEl.innerText = new Date().getFullYear();

    // Initialize Particle Canvas
    initParticles();

    // Check saved login auth state
    restoreUserSession();

    // Restore saved language preference
    const savedLang = localStorage.getItem('vk_selected_lang') || 'en';
    const langSelect = document.getElementById('lang-select');
    if (langSelect) langSelect.value = savedLang;
    if (typeof applyTranslations === 'function') {
        applyTranslations(savedLang);
    }

    // Set initial view & load products
    if (authToken && currentUser) {
        if (currentUser.role === 'artisan') {
            navigateTo('artisan');
            const savedStep = Number(sessionStorage.getItem('vk_artisan_step')) || 1;
            if (typeof setArtisanStep === 'function') setArtisanStep(savedStep);
        } else {
            navigateTo('b2b');
        }
    }
    else {
        navigateTo('landing');
    }

    // Bind Add Product Form submit
    const addProductForm = document.getElementById('form-add-product');
    if (addProductForm) {
        addProductForm.addEventListener('submit', handleAddProductSubmit);
    }

    // Search bar debounce
    // Search bar debounce & interaction
    const searchInput = document.getElementById('search-products') || document.getElementById('input-b2b-search');
    if (searchInput) {
        let debounceTimeout = null;
        searchInput.addEventListener('input', (e) => {
            const query = e.target.value;
            const clearBtn = document.getElementById('btn-clear-b2b-search');
            if (clearBtn) {
                if (query && query.trim()) {
                    clearBtn.classList.remove('hidden');
                } else {
                    clearBtn.classList.add('hidden');
                }
            }
            clearTimeout(debounceTimeout);
            debounceTimeout = setTimeout(() => {
                if (typeof loadMarketplaceProducts === 'function') {
                    loadMarketplaceProducts(null, query);
                }
            }, 300);
        });

        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                clearTimeout(debounceTimeout);
                if (typeof loadMarketplaceProducts === 'function') {
                    loadMarketplaceProducts(null, e.target.value);
                }
            }
        });

        const searchSubmitBtn = document.getElementById('btn-submit-b2b-search');
        if (searchSubmitBtn) {
            searchSubmitBtn.addEventListener('click', () => {
                clearTimeout(debounceTimeout);
                if (typeof triggerB2BSearch === 'function') {
                    triggerB2BSearch();
                } else if (typeof loadMarketplaceProducts === 'function') {
                    loadMarketplaceProducts(null, searchInput.value);
                }
            });
        }
    }
});

/**
 * Restore User Session from localStorage
 */
function restoreUserSession() {
    if (authToken && currentUser) {
        const topAuth = document.getElementById('lbl-top-auth');
        const badge = document.getElementById('user-badge');
        const btnAuth = document.getElementById('btn-top-auth');
        const btnSignOut = document.getElementById('btn-top-signout');

        const displayName = currentUser.name || currentUser.phone || 'User';
        const roleLabel = currentUser.role === 'artisan' ? 'Artisan' : 'Buyer';

        if (topAuth) topAuth.innerText = displayName;
        if (badge) badge.innerText = `${displayName} (${roleLabel})`;
        if (btnAuth) {
            btnAuth.onclick = () => openProfileModal();
            btnAuth.title = "Click to view and edit profile";
        }
        if (btnSignOut) btnSignOut.classList.remove('hidden');

        // Show "Publish Craft Product" button only for logged-in artisans
        const btnPublish = document.getElementById('btn-publish-craft');
        if (btnPublish) {
            if (currentUser.role === 'artisan') {
                btnPublish.classList.remove('hidden');
            } else {
                btnPublish.classList.add('hidden');
            }
        }
    } else {
        const btnSignOut = document.getElementById('btn-top-signout');
        if (btnSignOut) btnSignOut.classList.add('hidden');
        const btnPublish = document.getElementById('btn-publish-craft');
        if (btnPublish) btnPublish.classList.add('hidden');
    }
}

/**
 * Sign Out
 */
function signOut() {
    clearAuthState();
    const topAuth = document.getElementById('lbl-top-auth');
    const badge = document.getElementById('user-badge');
    const btnAuth = document.getElementById('btn-top-auth');
    const btnSignOut = document.getElementById('btn-top-signout');
    const btnPublish = document.getElementById('btn-publish-craft');

    if (topAuth) topAuth.innerText = 'Sign In';
    if (badge) badge.innerText = 'Guest Mode';
    if (btnAuth) btnAuth.onclick = () => navigateTo('login');
    if (btnSignOut) btnSignOut.classList.add('hidden');
    if (btnPublish) btnPublish.classList.add('hidden');

    alert('You have been signed out.');
    navigateTo('landing');
}

/**
 * Handle Phone + Password Login
 */
async function handleLoginSubmit(event) {
    if (event) event.preventDefault();
    const phoneInput = document.getElementById('login-phone');
    const passwordInput = document.getElementById('login-password');
    const msgEl = document.getElementById('auth-login-msg');
    const submitBtn = document.getElementById('btn-login-submit');
    const spinner = document.getElementById('btn-login-spinner');
    const label = document.getElementById('btn-login-label');

    const phone = phoneInput?.value.trim();
    const password = passwordInput?.value;

    if (!phone || !password) {
        showAuthMessage(msgEl, 'Please enter both phone number and password.', true);
        return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (spinner) spinner.classList.remove('hidden');
    if (label) label.innerText = 'Signing In...';
    hideAuthMessage(msgEl);

    try {
        const result = await loginAPI(phone, password);
        showAuthMessage(msgEl, 'Login successful! Redirecting...', false);

        restoreUserSession();

        if (passwordInput) passwordInput.value = '';

        setTimeout(() => {
            hideAuthMessage(msgEl);
            if (result.user.role === 'artisan') {
                navigateTo('artisan');
                if (typeof setArtisanStep === 'function') setArtisanStep(1);
            } else {
                navigateTo('b2b');
            }
        }, 500);
    } catch (err) {
        showAuthMessage(msgEl, err.message || 'Invalid phone number or password', true);
    } finally {
        if (submitBtn) submitBtn.disabled = false;
        if (spinner) spinner.classList.add('hidden');
        if (label) label.innerText = 'Sign In →';
    }
}

/**
 * Handle Registration
 */
async function handleRegisterSubmit(event) {
    if (event) event.preventDefault();
    const nameInput = document.getElementById('reg-name');
    const phoneInput = document.getElementById('reg-phone');
    const passwordInput = document.getElementById('reg-password');
    const confirmInput = document.getElementById('reg-confirm-password');
    const roleInput = document.querySelector('input[name="reg-role"]:checked');
    const msgEl = document.getElementById('auth-reg-msg');
    const submitBtn = document.getElementById('btn-reg-submit');
    const spinner = document.getElementById('btn-reg-spinner');
    const label = document.getElementById('btn-reg-label');

    const name = nameInput?.value.trim();
    const phone = phoneInput?.value.trim();
    const password = passwordInput?.value;
    const confirmPassword = confirmInput?.value;
    const role = roleInput?.value || selectedPortalRoleChoice || 'buyer';

    if (!phone || !password) {
        showAuthMessage(msgEl, 'Phone number and password are required.', true);
        return;
    }

    if (password.length < 8) {
        showAuthMessage(msgEl, 'Password must be at least 8 characters long.', true);
        return;
    }

    if (password !== confirmPassword) {
        showAuthMessage(msgEl, 'Passwords do not match. Please verify.', true);
        return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (spinner) spinner.classList.remove('hidden');
    if (label) label.innerText = 'Creating Account...';
    hideAuthMessage(msgEl);

    try {
        const result = await registerAPI(phone, password, name, role);
        showAuthMessage(msgEl, 'Account created successfully! Redirecting...', false);

        if (typeof confetti === 'function') {
            confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
        }

        restoreUserSession();
        document.getElementById('form-auth-register')?.reset();

        setTimeout(() => {
            hideAuthMessage(msgEl);
            if (result.user.role === 'artisan') {
                navigateTo('artisan');
                if (typeof setArtisanStep === 'function') setArtisanStep(1);
            } else {
                navigateTo('b2b');
            }
        }, 600);
    } catch (err) {
        showAuthMessage(msgEl, err.message || 'Registration failed. Please check your information.', true);
    } finally {
        if (submitBtn) submitBtn.disabled = false;
        if (spinner) spinner.classList.add('hidden');
        if (label) label.innerText = 'Create Account →';
    }
}

function showAuthMessage(el, message, isError = true) {
    if (!el) return;
    el.innerText = message;
    el.classList.remove('hidden');
    if (isError) {
        el.className = 'text-xs text-center py-2 px-3 rounded-xl bg-red-950/80 border border-red-500/50 text-red-200 font-semibold shadow-sm fade-in';
    } else {
        el.className = 'text-xs text-center py-2 px-3 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 font-semibold shadow-sm fade-in';
    }
}

function hideAuthMessage(el) {
    if (!el) return;
    el.classList.add('hidden');
    el.innerText = '';
}

function loginAsGuest() {
    clearAuthState();
    const badge = document.getElementById('user-badge');
    const topAuth = document.getElementById('lbl-top-auth');
    if (topAuth) topAuth.innerText = "Guest Mode";
    if (badge) badge.innerText = "Guest (Visitor)";
    navigateTo('b2b');
}

/**
 * Audio Recording and Real-Time Speech Transcription for Voice Catalog (Step 2)
 */
async function toggleVoiceRecording() {
    const micBtn = document.getElementById('btn-mic-toggle');
    const micIcon = document.getElementById('mic-icon');
    const statusLbl = document.getElementById('mic-status') || document.getElementById('recording-status-lbl');
    const notesInput = document.getElementById('artisan-notes-input');
    const waveform = document.getElementById('audio-waveform');

    if (!authToken) {
        alert('Please sign in as an artisan to record voice descriptions.');
        navigateTo('login');
        return;
    }

    if (!isRecording) {
        // ─── START RECORDING ─────────────────────────────────────────────────
        // 1. Check browser mediaDevices support
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            const errText = 'Microphone access is not supported by your browser. Please type your craft description or use Chrome/Edge.';
            if (statusLbl) {
                statusLbl.innerText = '⚠️ ' + errText;
                statusLbl.className = 'text-xs font-bold text-rose-400 mt-3 tracking-wider';
            }
            alert(errText);
            return;
        }

        // 2. Request user microphone permission
        try {
            voiceAudioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (permErr) {
            console.warn('Microphone permission/access error:', permErr);
            let userMsg = 'Unable to access microphone.';
            if (permErr.name === 'NotAllowedError' || permErr.name === 'PermissionDeniedError') {
                userMsg = 'Microphone permission was denied. Please allow microphone permissions in your browser and try again.';
            } else if (permErr.name === 'NotFoundError' || permErr.name === 'DevicesNotFoundError') {
                userMsg = 'No microphone device was detected on your system. Please connect an audio input device.';
            } else {
                userMsg = `Microphone error: ${permErr.message || 'Access failed'}`;
            }

            if (statusLbl) {
                statusLbl.innerText = '⚠️ ' + userMsg;
                statusLbl.className = 'text-xs font-bold text-rose-400 mt-3 tracking-wider';
            }
            alert(userMsg);
            return;
        }

        // 3. Initialize MediaRecorder on the real microphone stream
        try {
            mediaRecorder = new MediaRecorder(voiceAudioStream);
        } catch (mrInitErr) {
            console.warn('MediaRecorder init error:', mrInitErr);
            mediaRecorder = null;
        }

        audioChunks = [];
        if (mediaRecorder) {
            mediaRecorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) {
                    audioChunks.push(e.data);
                }
            };
        }

        // 4. Initialize real-time Speech Recognition (Web Speech API)
        liveTranscribedSpeech = '';
        let recognitionFinal = '';
        let recognitionInterim = '';
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

        if (SpeechRecognition) {
            try {
                activeSpeechRecognition = new SpeechRecognition();
                activeSpeechRecognition.continuous = true;
                activeSpeechRecognition.interimResults = true;

                const langCode = typeof currentLang !== 'undefined' ? currentLang : 'en';
                activeSpeechRecognition.lang = langCode === 'hi' ? 'hi-IN' : (langCode === 'te' ? 'te-IN' : 'en-US');

                activeSpeechRecognition.onresult = (event) => {
                    let f = '';
                    let it = '';
                    for (let i = 0; i < event.results.length; ++i) {
                        if (event.results[i].isFinal) {
                            f += event.results[i][0].transcript + ' ';
                        } else {
                            it += event.results[i][0].transcript;
                        }
                    }
                    recognitionFinal = f.trim();
                    recognitionInterim = it.trim();
                    const combined = (recognitionFinal + (recognitionInterim ? ' ' + recognitionInterim : '')).trim();
                    if (combined) {
                        liveTranscribedSpeech = combined;
                        if (notesInput) {
                            notesInput.value = combined;
                        }
                        if (statusLbl && isRecording) {
                            statusLbl.innerText = `🎙️ "${combined.slice(-50)}"`;
                        }
                    }
                };

                activeSpeechRecognition.onerror = (recErr) => {
                    console.warn('Speech recognition runtime error:', recErr.error);
                    if (recErr.error === 'not-allowed') {
                        if (statusLbl) {
                            statusLbl.innerText = '⚠️ Speech recognition permission denied.';
                            statusLbl.className = 'text-xs font-bold text-rose-400 mt-3 tracking-wider';
                        }
                    }
                };

                activeSpeechRecognition.start();
            } catch (srErr) {
                console.warn('SpeechRecognition could not start:', srErr);
                activeSpeechRecognition = null;
            }
        }

        // 5. Start MediaRecorder
        if (mediaRecorder && mediaRecorder.state === 'inactive') {
            mediaRecorder.start(250);
        }
        isRecording = true;

        // 6. Update UI with Clear Visual Recording Indicators
        if (micBtn) {
            micBtn.classList.remove('bg-gradient-to-br', 'from-gold-400', 'via-amber-500', 'to-gold-600', 'text-maroon-950', 'shadow-gold-500/30');
            micBtn.classList.add('bg-red-600', 'text-white', 'animate-pulse', 'ring-4', 'ring-red-400', 'ring-offset-2', 'ring-offset-maroon-950', 'shadow-2xl', 'shadow-red-500/50');
        }
        if (micIcon) {
            micIcon.className = 'fa-solid fa-stop text-white text-2xl';
        }
        if (statusLbl) {
            statusLbl.innerText = '🔴 Recording... Speak into your microphone (Click to stop)';
            statusLbl.className = 'text-xs font-bold text-red-400 mt-3 tracking-wider animate-pulse uppercase';
        }
        if (waveform) {
            waveform.classList.add('recording');
        }

    } else {
        // ─── STOP RECORDING & PROCESS SPEECH ────────────────────────────────
        isRecording = false;

        // 1. Reset Mic Button & Waveform Visual Indicators
        if (micBtn) {
            micBtn.classList.remove('bg-red-600', 'text-white', 'animate-pulse', 'ring-4', 'ring-red-400', 'ring-offset-2', 'ring-offset-maroon-950', 'shadow-2xl', 'shadow-red-500/50');
            micBtn.classList.add('bg-gradient-to-br', 'from-gold-400', 'via-amber-500', 'to-gold-600', 'text-maroon-950', 'shadow-gold-500/30');
        }
        if (micIcon) {
            micIcon.className = 'fa-solid fa-microphone text-3xl';
        }
        if (waveform) {
            waveform.classList.remove('recording');
        }
        if (statusLbl) {
            statusLbl.innerText = '⏳ Processing captured audio & finalizing transcription...';
            statusLbl.className = 'text-xs font-bold text-amber-300 mt-3 uppercase tracking-wider';
        }

        // 2. Stop Speech Recognition
        if (activeSpeechRecognition) {
            try {
                activeSpeechRecognition.stop();
            } catch (e) { }
            activeSpeechRecognition = null;
        }

        // 3. Stop Microphone Stream tracks (releases hardware microphone)
        if (voiceAudioStream) {
            voiceAudioStream.getTracks().forEach(track => track.stop());
            voiceAudioStream = null;
        }

        // 4. Collect recorded audio blob from MediaRecorder
        const stopMediaRecorderPromise = new Promise((resolve) => {
            if (!mediaRecorder || mediaRecorder.state === 'inactive') {
                resolve(new Blob(audioChunks, { type: 'audio/webm' }));
                return;
            }
            mediaRecorder.onstop = () => {
                const blob = new Blob(audioChunks, { type: 'audio/webm' });
                resolve(blob);
            };
            try {
                mediaRecorder.stop();
            } catch (mrStopErr) {
                resolve(new Blob(audioChunks, { type: 'audio/webm' }));
            }
        });

        const audioBlob = await stopMediaRecorderPromise;

        // Give SpeechRecognition a brief moment to deliver any trailing result
        await new Promise(r => setTimeout(r, 350));

        // 5. Determine actual captured speech transcript
        const finalTranscript = (liveTranscribedSpeech || (notesInput ? notesInput.value.trim() : '')).trim();

        if (finalTranscript) {
            // Speech successfully recognized!
            if (notesInput) {
                notesInput.value = finalTranscript;
            }

            try {
                const formData = new FormData();
                if (audioBlob && audioBlob.size > 0) {
                    formData.append('audio', audioBlob, 'artisan-voice.webm');
                }
                const langCode = typeof currentLang !== 'undefined' ? currentLang : 'en';
                formData.append('language', langCode);
                formData.append('transcript', finalTranscript);
                formData.append('mockText', finalTranscript);

                const res = await transcribeAudioAPI(formData);
                const displayLang = res?.detectedLanguage || langCode;
                if (statusLbl) {
                    statusLbl.innerText = `✓ Transcribed (${displayLang.toUpperCase()}): "${finalTranscript.slice(0, 40)}${finalTranscript.length > 40 ? '...' : ''}"`;
                    statusLbl.className = 'text-xs font-bold text-emerald-400 mt-3 tracking-wider';
                }
            } catch (apiErr) {
                console.warn('Backend transcription sync warning:', apiErr.message);
                if (statusLbl) {
                    statusLbl.innerText = `✓ Transcribed from speech: "${finalTranscript.slice(0, 40)}${finalTranscript.length > 40 ? '...' : ''}"`;
                    statusLbl.className = 'text-xs font-bold text-emerald-400 mt-3 tracking-wider';
                }
            }

            // Automatically extract & populate catalog fields from the user's real speech
            if (typeof processTextDescription === 'function') {
                processTextDescription();
            }
        } else {
            // No speech detected from the microphone session
            // CRITICAL: NEVER insert sample text when speech detection / transcription fails!
            if (statusLbl) {
                statusLbl.innerText = '⚠️ No speech detected. Please speak clearly into your microphone and try again.';
                statusLbl.className = 'text-xs font-bold text-rose-400 mt-3 tracking-wider';
            }
        }
    }
}

/**
 * Ambient Gold Particle Canvas Engine
 */
function initParticles() {
    const canvas = document.getElementById('gold-particles-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let particles = [];
    const numParticles = 40;

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    for (let i = 0; i < numParticles; i++) {
        particles.push({
            x: Math.random() * canvas.width,
            y: Math.random() * canvas.height,
            radius: Math.random() * 2 + 0.8,
            speedY: Math.random() * 0.4 + 0.1,
            speedX: (Math.random() - 0.5) * 0.3,
            opacity: Math.random() * 0.6 + 0.2,
            pulse: Math.random() * 0.02 + 0.01
        });
    }

    function animate() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        for (let p of particles) {
            p.y -= p.speedY;
            p.x += p.speedX;
            p.opacity += Math.sin(Date.now() * 0.002) * 0.005;

            if (p.y < 0) {
                p.y = canvas.height + 5;
                p.x = Math.random() * canvas.width;
            }
            if (p.x < 0) p.x = canvas.width;
            if (p.x > canvas.width) p.x = 0;

            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(250, 204, 21, ${Math.max(0.1, Math.min(0.8, p.opacity))})`;
            ctx.shadowBlur = 8;
            ctx.shadowColor = '#facc15';
            ctx.fill();
        }
        requestAnimationFrame(animate);
    }
    animate();
}