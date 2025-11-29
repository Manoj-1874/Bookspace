// This file is deprecated - i18n is now handled by ui-controls.js
// Keeping this file for backward compatibility but it should not be loaded
console.warn('i18n.js is deprecated. Use ui-controls.js instead.');

class I18nManager {
    constructor() {
        this.currentLanguage = 'en';
        this.translations = {};
        this.supportedLanguages = ['en', 'hi', 'es', 'ru', 'ta', 'nl'];
    }

    async init() {
        const stored = localStorage.getItem('bookspace_language') || 
                     (navigator.language ? navigator.language.split('-')[0] : 'en');
        
        const lang = this.supportedLanguages.includes(stored) ? stored : 'en';
        await this.setLanguage(lang);
    }

    async loadTranslations(lang) {
        try {
            const response = await fetch(`/js/i18n/${lang}.json`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            
            this.translations = await response.json();
            this.currentLanguage = lang;
            
            localStorage.setItem('bookspace_language', lang);
            return this.translations;
        } catch (error) {
            console.warn('Failed to load translations for', lang, ':', error);
            this.translations = { bookspace: 'Bookspace', books: 'Books' };
            return this.translations;
        }
    }

    translateKey(key) {
        return this.translations[key] || key;
    }

    applyTranslations() {
        document.querySelectorAll('[data-i18n]').forEach(element => {
            const key = element.getAttribute('data-i18n');
            const translation = this.translateKey(key);
            element.textContent = translation;
        });

        document.querySelectorAll('[data-i18n-placeholder]').forEach(element => {
            const key = element.getAttribute('data-i18n-placeholder');
            element.placeholder = this.translateKey(key);
        });
    }

    async setLanguage(lang) {
        await this.loadTranslations(lang);
        this.applyTranslations();
        
        window.dispatchEvent(new CustomEvent('languageChanged', {
            detail: { language: lang, translations: this.translations }
        }));
    }
}

window.i18nManager = new I18nManager();
