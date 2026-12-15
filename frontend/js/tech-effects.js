/**
 * ============================================================================
 * ONLINE QUIZ PORTAL — OPTION C (CARBON MINIMAL) LIGHTWEIGHT SNOWFALL ENGINE
 * Deep-black ambient snowfall (<= 32 particles, pauses when tab is hidden,
 * respects prefers-reduced-motion, zero layout/click interference).
 * ============================================================================
 */
(function () {
    'use strict';

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    function initSnowfall() {
        let canvas = document.getElementById('snowBgCanvas');
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.id = 'snowBgCanvas';
            canvas.setAttribute('aria-hidden', 'true');
            canvas.style.position = 'fixed';
            canvas.style.inset = '0';
            canvas.style.width = '100vw';
            canvas.style.height = '100vh';
            canvas.style.pointerEvents = 'none';
            canvas.style.zIndex = '0';
            document.body.prepend(canvas);
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        let width = 0;
        let height = 0;
        const flakeCount = window.innerWidth < 768 ? 20 : 32;
        const flakes = [];

        function resize() {
            width = canvas.width = window.innerWidth;
            height = canvas.height = window.innerHeight;
        }

        window.addEventListener('resize', resize, { passive: true });
        resize();

        for (let i = 0; i < flakeCount; i++) {
            flakes.push({
                x: Math.random() * width,
                y: Math.random() * height,
                r: Math.random() * 1.6 + 0.7,
                vy: Math.random() * 0.45 + 0.2,
                vx: (Math.random() - 0.5) * 0.2,
                alpha: Math.random() * 0.28 + 0.14
            });
        }

        let isVisible = !document.hidden;
        let rafId = null;

        document.addEventListener('visibilitychange', () => {
            isVisible = !document.hidden;
            if (isVisible && !rafId) {
                rafId = requestAnimationFrame(render);
            }
        });

        function render() {
            rafId = null;
            if (!isVisible) return;

            ctx.clearRect(0, 0, width, height);
            for (let i = 0; i < flakes.length; i++) {
                const f = flakes[i];
                f.y += f.vy;
                f.x += f.vx;
                if (f.y > height + 4) {
                    f.y = -4;
                    f.x = Math.random() * width;
                }
                if (f.x > width + 4) f.x = -4;
                else if (f.x < -4) f.x = width + 4;

                ctx.beginPath();
                ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha})`;
                ctx.fill();
            }
            rafId = requestAnimationFrame(render);
        }

        rafId = requestAnimationFrame(render);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initSnowfall);
    } else {
        initSnowfall();
    }
})();
