(function() {
    'use strict';
    
    try {
        // Theme management with CSS variables for dark mode
        const THEME_KEY = 'bookspace_theme';
        
        // Define theme configurations
        const themes = {
            light: {
                '--primary-purple': '#8B47A9',
                '--secondary-purple-light': '#B472D4',
                '--dark-purple': '#3A2254',
                '--light-bg': '#f4f7f6',
                '--card-bg': '#ffffff',
                '--text-dark': '#333',
                '--text-medium': '#555',
                '--text-light': '#999',
                '--brand-orange': '#fca311',
                '--border-color': '#e0e0e0',
                '--sidebar-bg': '#ffffff',
                '--success-green': '#28a745',
                '--danger-red': '#dc3545'
            },
            dark: {
                '--primary-purple': '#B472D4',
                '--secondary-purple-light': '#D4A6E8',
                '--dark-purple': '#6B3D7A',
                '--light-bg': '#1a1a1a',
                '--card-bg': '#2d2d2d',
                '--text-dark': '#ffffff',
                '--text-medium': '#cccccc',
                '--text-light': '#999999',
                '--brand-orange': '#fca311',
                '--border-color': '#444444',
                '--sidebar-bg': '#2d2d2d',
                '--success-green': '#32cd32',
                '--danger-red': '#ff6b6b'
            }
        };
        
        // Get current theme
        function getCurrentTheme() {
            return localStorage.getItem(THEME_KEY) || 'light';
        }
        
        // Apply theme by updating CSS variables
        function applyTheme(theme) {
            const root = document.documentElement;
            const themeConfig = themes[theme] || themes.light;
            
            // Apply CSS variables
            Object.entries(themeConfig).forEach(([property, value]) => {
                root.style.setProperty(property, value);
            });
            
            // Set data attribute for theme-specific styles
            document.documentElement.setAttribute('data-theme', theme);
            document.body.setAttribute('data-theme', theme);
            
            // Store theme preference
            localStorage.setItem(THEME_KEY, theme);
            
            // Update theme toggle button if it exists
            updateThemeButton(theme);
            
            console.log(`Theme applied: ${theme}`);
        }
        
        // Update theme toggle button text and icon
        function updateThemeButton(theme) {
            const themeText = document.getElementById('themeText');
            const themeIcon = document.querySelector('#themeToggle .material-icons');
            
            if (themeText && themeIcon) {
                if (theme === 'dark') {
                    themeText.textContent = 'Light';
                    themeIcon.textContent = 'light_mode';
                } else {
                    themeText.textContent = 'Dark';
                    themeIcon.textContent = 'dark_mode';
                }
            }
        }
        
        // Initialize theme on page load
        function initTheme() {
            const currentTheme = getCurrentTheme();
            applyTheme(currentTheme);
        }
        
        // Toggle theme
        function toggleTheme() {
            const currentTheme = getCurrentTheme();
            const newTheme = currentTheme === 'light' ? 'dark' : 'light';
            applyTheme(newTheme);
            
            // Trigger custom event for other components
            window.dispatchEvent(new CustomEvent('themeChanged', { 
                detail: { theme: newTheme } 
            }));
        }
        
        // Initialize immediately if DOM is ready, otherwise wait
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', initTheme);
        } else {
            initTheme();
        }
        
        // Export functions for global access
        window.themeManager = {
            getCurrentTheme,
            applyTheme,
            toggleTheme,
            updateThemeButton,
            get currentTheme() {
                return getCurrentTheme();
            },
            init: initTheme
        };
        
        console.log('Enhanced theme manager initialized with theme:', getCurrentTheme());
        
    } catch (error) {
        console.error('Theme script error:', error);
        
        // Provide fallback theme manager
        window.themeManager = {
            getCurrentTheme: () => 'light',
            applyTheme: (theme) => {
                document.documentElement.setAttribute('data-theme', theme);
                localStorage.setItem('bookspace_theme', theme);
            },
            toggleTheme: () => {
                const current = localStorage.getItem('bookspace_theme') || 'light';
                const newTheme = current === 'light' ? 'dark' : 'light';
                window.themeManager.applyTheme(newTheme);
            },
            updateThemeButton: () => {},
            currentTheme: 'light',
            init: () => {}
        };
    }
})();
