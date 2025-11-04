// Performance Optimizer - تحسين أداء التطبيق

// إيقاف جميع العمليات الثقيلة عند عدم التركيز على النافذة
let isWindowFocused = true;
let originalThrottleDelay = 100;

document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        // النافذة غير مرئية - تقليل الاستهلاك
        isWindowFocused = false;
        
        // زيادة التأخير بين إرسال المؤشرات
        if (typeof throttleDelay !== 'undefined') {
            originalThrottleDelay = throttleDelay;
            throttleDelay = 500; // تقليل من 100ms إلى 500ms
        }
        
        // إيقاف حلقة Air Hockey
        if (window.stopGameLoop) {
            window.stopGameLoop();
        }
        
        console.log('⚡ تم تقليل استهلاك الموارد (النافذة غير مرئية)');
    } else {
        // النافذة مرئية - استعادة الأداء الطبيعي
        isWindowFocused = true;
        
        // استعادة التأخير الأصلي
        if (typeof throttleDelay !== 'undefined') {
            throttleDelay = originalThrottleDelay;
        }
        
        // إعادة تشغيل حلقة Air Hockey إذا كانت اللعبة نشطة
        if (window.currentTab === 'games' && window.startGameLoop) {
            window.startGameLoop();
        }
        
        console.log('⚡ تم استعادة الأداء الطبيعي (النافذة مرئية)');
    }
});

// مراقبة استهلاك الذاكرة وتنظيفها
if (performance.memory) {
    setInterval(() => {
        const memoryUsage = performance.memory.usedJSHeapSize / performance.memory.jsHeapSizeLimit;
        
        if (memoryUsage > 0.9) {
            console.warn('⚠️ استهلاك الذاكرة مرتفع:', (memoryUsage * 100).toFixed(1) + '%');
            
            // تنظيف المؤشرات القديمة
            if (window.cursors) {
                const now = Date.now();
                window.cursors.forEach((cursor, userId) => {
                    if (cursor.lastUpdate && now - cursor.lastUpdate > 60000) {
                        window.cursors.delete(userId);
                    }
                });
            }
        }
    }, 30000); // كل 30 ثانية
}

// تحسين أداء Canvas
function optimizeCanvas(canvas) {
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (ctx) {
        // تفعيل تسريع الأجهزة
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'low'; // استخدام جودة منخفضة للأداء
    }
}

// تطبيق التحسينات على جميع Canvas
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        const canvases = document.querySelectorAll('canvas');
        canvases.forEach(optimizeCanvas);
        console.log('✅ تم تحسين أداء Canvas');
    }, 1000);
});

// إضافة مؤشر أداء بسيط
let fpsCounter = 0;
let lastFpsTime = Date.now();

function updateFPS() {
    fpsCounter++;
    const now = Date.now();
    
    if (now - lastFpsTime >= 1000) {
        const fps = fpsCounter;
        fpsCounter = 0;
        lastFpsTime = now;
        
        // عرض FPS في Console فقط إذا كان منخفض
        if (fps < 30 && isWindowFocused) {
            console.warn('⚠️ FPS منخفض:', fps);
        }
    }
    
    if (isWindowFocused) {
        requestAnimationFrame(updateFPS);
    }
}

// بدء مراقبة FPS فقط في وضع التطوير
if (window.location.hostname === 'localhost') {
    requestAnimationFrame(updateFPS);
}

console.log('✅ تم تفعيل محسن الأداء');
