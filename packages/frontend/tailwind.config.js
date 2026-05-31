/** @type {import('tailwindcss').Config} */
export default {
    content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
    theme: {
        extend: {
            colors: {
                fifa: {
                    navy: '#1a1f3d',
                    teal: '#0e4d64',
                    coral: '#e63946',
                    gold: '#d4a843',
                    sky: '#4cc9f0',
                    light: '#f0f4f8',
                    dark: '#0d1b2a',
                },
            },
            fontFamily: {
                display: ['"Inter"', 'system-ui', 'sans-serif'],
            },
        },
    },
    plugins: [],
};
