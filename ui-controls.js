class UIControls {
    constructor() {
        this.initializeControls();
    }

    initializeControls() {
        this.addControlsToNavbar();
        this.attachEventListeners();
    }

    addControlsToNavbar() {
        // Find the appropriate header location for both dashboards
        const headerRight = document.querySelector('.header-right');

        if (headerRight) {
            // Check if controls already exist
            if (headerRight.querySelector('.theme-language-controls')) {
                return;
            }

            // Create controls container
            const controlsContainer = document.createElement('div');
            controlsContainer.className = 'theme-language-controls';

            // Theme toggle button
            const themeButton = document.createElement('button');
            themeButton.id = 'themeToggle';
            themeButton.className = 'control-btn theme-btn';
            themeButton.title = 'Toggle Theme';
            themeButton.innerHTML = `
                <span class="material-icons" id="themeIcon" style="font-size: 18px;">dark_mode</span>
                <span id="themeText" data-i18n="dark_mode">Dark</span>
            `;

            // Language selector
            const languageContainer = document.createElement('div');
            languageContainer.className = 'language-container';
            languageContainer.innerHTML = `
                <span class="material-icons" style="font-size: 18px; color: var(--text-medium);">language</span>
                <select id="languageSelector" class="control-select">
                    <option value="en">English</option>
                    <option value="es">Español</option>
                    <option value="fr">Français</option>
                    <option value="de">Deutsch</option>
                    <option value="hi">हिन्दी</option>
                    <option value="ta">தமிழ்</option>
                    <option value="ru">Русский</option>
                    <option value="nl">Nederlands</option>
                </select>
            `;

            controlsContainer.appendChild(themeButton);
            controlsContainer.appendChild(languageContainer);
            
            // Insert BEFORE user profile to maintain proper order
            const userProfile = document.querySelector('.user-profile');
            if (userProfile) {
                headerRight.insertBefore(controlsContainer, userProfile);
            } else {
                headerRight.appendChild(controlsContainer);
            }

            // Initialize theme button state
            this.updateThemeButton(window.themeManager?.currentTheme === 'dark');
        }
    }

    attachEventListeners() {
        // Theme toggle
        const themeToggle = document.getElementById('themeToggle');
        if (themeToggle && !themeToggle.hasEventListener) {
            themeToggle.hasEventListener = true;
            themeToggle.addEventListener('click', () => {
                if (window.themeManager) {
                    window.themeManager.toggleTheme();
                }
            });
        }

        // Language selector
        const languageSelector = document.getElementById('languageSelector');
        if (languageSelector && !languageSelector.hasEventListener) {
            languageSelector.hasEventListener = true;
            languageSelector.addEventListener('change', (e) => {
                if (window.languageManager) {
                    window.languageManager.setLanguage(e.target.value);
                }
            });
        }
    }

    updateThemeButton(isDark) {
        const themeIcon = document.getElementById('themeIcon');
        const themeText = document.getElementById('themeText');
        
        if (themeIcon && themeText) {
            if (isDark) {
                themeIcon.textContent = 'light_mode';
                themeText.setAttribute('data-i18n', 'light_mode');
                themeText.textContent = window.languageManager?.translateKey('light_mode') || 'Light';
            } else {
                themeIcon.textContent = 'dark_mode';
                themeText.setAttribute('data-i18n', 'dark_mode');
                themeText.textContent = window.languageManager?.translateKey('dark_mode') || 'Dark';
            }
        }
    }
}

// --- ENHANCED LANGUAGE MANAGER ---
window.languageManager = {
    current: 'en',
    translations: {},
    supportedLanguages: ['en', 'hi', 'bn', 'es', 'ru', 'ta', 'nl'],
    
    async init() {
        // Get stored language preference
        const stored = localStorage.getItem('bookspace_language') || 
                     localStorage.getItem('lang') || 
                     (navigator.language ? navigator.language.split('-')[0] : 'en');
        
        const lang = this.supportedLanguages.includes(stored) ? stored : 'en';
        
        await this.setLanguage(lang);
        console.log('Language manager initialized with:', lang);
    },
    
    async loadTranslations(lang) {
        try {
            const response = await fetch(`/js/i18n/${lang}.json`);
            if (!response.ok) {
                throw new Error(`Failed to load translations for ${lang}`);
            }
            
            this.translations = await response.json();
            this.current = lang;
            
            // Store preference
            localStorage.setItem('bookspace_language', lang);
            localStorage.setItem('lang', lang);
            
            console.log(`Translations loaded for ${lang}:`, Object.keys(this.translations).length, 'keys');
            return this.translations;
        } catch (error) {
            console.warn('Failed to load translations for', lang, ':', error);
            
            // Fallback to basic English if not already English
            if (lang !== 'en') {
                return this.loadTranslations('en');
            }
            
            // Basic fallback translations
            this.translations = {
                bookspace: 'Bookspace',
                books: 'Books',
                logout: 'Logout'
            };
            return this.translations;
        }
    },
    
    translateKey(key) {
        return this.translations[key] || key;
    },
    
    applyTranslations() {
        // Translate elements with data-i18n attribute
        document.querySelectorAll('[data-i18n]').forEach(element => {
            const key = element.getAttribute('data-i18n');
            const translation = this.translateKey(key);
            
            if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
                if (element.type === 'text' || element.type === 'search' || element.tagName === 'TEXTAREA') {
                    element.placeholder = translation;
                } else {
                    element.value = translation;
                }
            } else {
                element.textContent = translation;
            }
        });
        
        // Translate placeholder attributes
        document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
            const key = element.getAttribute('data-i18n-placeholder');
            element.placeholder = this.translateKey(key);
        });
        
        // Support data-i18n-attr for other attributes (like title)
        document.querySelectorAll('[data-i18n-attr]').forEach(element => {
            const attrMapping = element.getAttribute('data-i18n-attr');
            if (attrMapping && attrMapping.includes(':')) {
                const [attrName, key] = attrMapping.split(':');
                element.setAttribute(attrName, this.translateKey(key));
            }
        });
        
        // Update document language
        document.documentElement.lang = this.current;
        
        console.log(`Translations applied for language: ${this.current}`);
    },
    
    async setLanguage(lang) {
        if (!this.supportedLanguages.includes(lang)) {
            console.warn('Unsupported language:', lang, 'falling back to English');
            lang = 'en';
        }
        
        await this.loadTranslations(lang);
        this.applyTranslations();
        
        // Update language selector if it exists
        const selector = document.getElementById('languageSelect');
        if (selector) {
            selector.value = lang;
        }
        
        // Trigger custom event
        window.dispatchEvent(new CustomEvent('languageChanged', {
            detail: { language: lang, translations: this.translations }
        }));
    }
};

// Initialize UI controls when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.uiControls = new UIControls();
    
    // Initialize language manager after a short delay to ensure all elements are ready
    setTimeout(() => {
        if (window.languageManager) {
            window.languageManager.init();
        }
    }, 100);
});

(function() {
    'use strict';
    
    // Enhanced Language Manager
    class LanguageManager {
        constructor() {
            this.current = 'en';
            this.translations = {};
            this.supportedLanguages = ['en', 'hi', 'bn', 'es', 'ru', 'ta', 'nl'];
        }
        
        async init() {
            // Get stored language preference
            const stored = localStorage.getItem('bookspace_language') || 
                         localStorage.getItem('lang') || 
                         (navigator.language ? navigator.language.split('-')[0] : 'en');
            
            const lang = this.supportedLanguages.includes(stored) ? stored : 'en';
            
            await this.setLanguage(lang);
            console.log('Language manager initialized with:', lang);
        }
        
        async loadTranslations(lang) {
            try {
                const response = await fetch(`/js/i18n/${lang}.json`);
                if (!response.ok) {
                    throw new Error(`Failed to load translations for ${lang}`);
                }
                
                this.translations = await response.json();
                this.current = lang;
                
                // Store preference
                localStorage.setItem('bookspace_language', lang);
                localStorage.setItem('lang', lang);
                
                console.log(`Translations loaded for ${lang}:`, Object.keys(this.translations).length, 'keys');
                return this.translations;
            } catch (error) {
                console.warn('Failed to load translations for', lang, ':', error);
                
                // Fallback to basic English if not already English
                if (lang !== 'en') {
                    return this.loadTranslations('en');
                }
                
                // Basic fallback translations
                this.translations = {
                    bookspace: 'Bookspace',
                    books: 'Books',
                    my_downloads: 'My Downloads',
                    get_tokens: 'Get Tokens',
                    logout: 'Logout',
                    tokens: 'Tokens'
                };
                return this.translations;
            }
        }
        
        translateKey(key) {
            return this.translations[key] || key;
        }
        
        applyTranslations() {
            // Translate elements with data-i18n attribute
            document.querySelectorAll('[data-i18n]').forEach(element => {
                const key = element.getAttribute('data-i18n');
                const translation = this.translateKey(key);
                
                if (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA') {
                    if (element.type === 'text' || element.type === 'search' || element.tagName === 'TEXTAREA') {
                        element.placeholder = translation;
                    } else {
                        element.value = translation;
                    }
                } else {
                    element.textContent = translation;
                }
            });
            
            // Translate placeholder attributes
            document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
                const key = element.getAttribute('data-i18n-placeholder');
                element.placeholder = this.translateKey(key);
            });
            
            // Support data-i18n-attr for other attributes (like title)
            document.querySelectorAll('[data-i18n-attr]').forEach(element => {
                const attrMapping = element.getAttribute('data-i18n-attr');
                if (attrMapping && attrMapping.includes(':')) {
                    const [attrName, key] = attrMapping.split(':');
                    element.setAttribute(attrName, this.translateKey(key));
                }
            });
            
            // Update document language
            document.documentElement.lang = this.current;
            
            console.log(`Translations applied for language: ${this.current}`);
        }
        
        async setLanguage(lang) {
            if (!this.supportedLanguages.includes(lang)) {
                console.warn('Unsupported language:', lang, 'falling back to English');
                lang = 'en';
            }
            
            await this.loadTranslations(lang);
            this.applyTranslations();
            
            // Update language selector if it exists
            const selector = document.getElementById('languageSelect');
            if (selector) {
                selector.value = lang;
            }
            
            // Trigger custom event
            window.dispatchEvent(new CustomEvent('languageChanged', {
                detail: { language: lang, translations: this.translations }
            }));
        }
    }
    
    // UI Controls Manager
    class UIControls {
        constructor() {
            this.initialized = false;
        }
        
        init() {
            if (this.initialized) return;
            
            this.setupThemeControls();
            this.setupLanguageControls();
            this.initialized = true;
            
            console.log('UI Controls initialized');
        }
        
        setupThemeControls() {
            // Find theme toggle button
            let themeToggle = document.getElementById('themeToggle');
            
            if (themeToggle) {
                // Update button state
                this.updateThemeButton();
                
                // Remove existing listeners and add new one
                const newToggle = themeToggle.cloneNode(true);
                themeToggle.parentNode.replaceChild(newToggle, themeToggle);
                
                newToggle.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.themeManager) {
                        window.themeManager.toggleTheme();
                        this.updateThemeButton();
                    }
                });
            }
        }
        
        setupLanguageControls() {
            const languageSelect = document.getElementById('languageSelect');
            
            if (languageSelect) {
                // Set current value
                if (window.languageManager) {
                    languageSelect.value = window.languageManager.current;
                }
                
                // Remove existing listeners and add new one
                const newSelect = languageSelect.cloneNode(true);
                languageSelect.parentNode.replaceChild(newSelect, languageSelect);
                
                newSelect.addEventListener('change', async (e) => {
                    const selectedLang = e.target.value;
                    if (window.languageManager) {
                        await window.languageManager.setLanguage(selectedLang);
                    }
                });
            }
        }
        
        updateThemeButton() {
            if (window.themeManager) {
                window.themeManager.updateThemeButton(window.themeManager.currentTheme);
            }
        }
    }
    
    // Initialize managers
    window.languageManager = new LanguageManager();
    window.uiControls = new UIControls();
    
    // Initialize when DOM is ready
    function initialize() {
        try {
            // Initialize theme first
            if (window.themeManager) {
                window.themeManager.init();
            }
            
            // Initialize UI controls
            window.uiControls.init();
            
            // Initialize language manager
            window.languageManager.init();
            
            console.log('All UI systems initialized');
        } catch (error) {
            console.error('Error initializing UI systems:', error);
        }
    }
    
    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize);
    } else {
        // DOM is already ready
        setTimeout(initialize, 100);
    }
    
    // Listen for theme changes and update UI accordingly
    window.addEventListener('themeChanged', (e) => {
        if (window.uiControls) {
            window.uiControls.updateThemeButton();
        }
    });
    
})();
