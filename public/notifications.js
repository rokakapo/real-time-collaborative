// نظام إدارة الإشعارات
class NotificationManager {
    constructor() {
        this.container = document.getElementById('notifications-container');
        this.tabNotifications = {
            todos: { element: document.getElementById('todos-notification'), count: 0 },
            drawing: { element: document.getElementById('drawing-notification'), count: 0 },
            chat: { element: document.getElementById('chat-notification'), count: 0 },
            tictactoe: { element: document.getElementById('tictactoe-notification'), count: 0 },
            ludo: { element: document.getElementById('ludo-notification'), count: 0 }
        };
        this.currentTab = 'todos'; // التبويب النشط حالياً
        this.notificationQueue = [];
        this.maxNotifications = 3;
        
        // إعدادات الإشعارات
        this.settings = {
            sound: true,
            desktop: true,
            duration: 4000
        };
        
        // طلب إذن الإشعارات المكتبية
        this.requestDesktopPermission();
        

        this.initTabObserver();
        this.initSettingsModal();
    }
    
    // طلب إذن الإشعارات المكتبية
    async requestDesktopPermission() {
        if ('Notification' in window && Notification.permission === 'default') {
            try {
                const permission = await Notification.requestPermission();

            } catch (error) {

            }
        }
    }
    
    // عرض إشعار مكتبي
    showDesktopNotification(title, message, icon = '📢') {
        if ('Notification' in window && Notification.permission === 'granted' && this.settings.desktop) {
            try {
                const notification = new Notification(title, {
                    body: message,
                    icon: `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">${icon}</text></svg>`,
                    tag: 'collaborative-app',
                    requireInteraction: false
                });
                
                // إغلاق الإشعار تلقائياً بعد 3 ثوان
                setTimeout(() => {
                    notification.close();
                }, 3000);
                
                return notification;
            } catch (error) {

            }
        }
        return null;
    }
    
    // تهيئة نافذة الإعدادات
    initSettingsModal() {
        const settingsBtn = document.getElementById('notification-settings');
        const modal = document.getElementById('settings-modal');
        const cancelBtn = document.getElementById('settings-cancel');
        const saveBtn = document.getElementById('settings-save');
        const soundToggle = document.getElementById('sound-toggle');
        const desktopToggle = document.getElementById('desktop-toggle');
        
        // فتح نافذة الإعدادات
        settingsBtn?.addEventListener('click', () => {
            modal.classList.add('show');
            this.updateSettingsUI();
        });
        
        // إغلاق النافذة
        const closeModal = () => {
            modal.classList.remove('show');
        };
        
        cancelBtn?.addEventListener('click', closeModal);
        
        // إغلاق عند النقر خارج النافذة
        modal?.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeModal();
            }
        });
        
        // تبديل الإعدادات
        soundToggle?.addEventListener('click', () => {
            soundToggle.classList.toggle('active');
        });
        
        desktopToggle?.addEventListener('click', () => {
            desktopToggle.classList.toggle('active');
        });
        
        // حفظ الإعدادات
        saveBtn?.addEventListener('click', () => {
            this.settings.sound = soundToggle?.classList.contains('active') || false;
            this.settings.desktop = desktopToggle?.classList.contains('active') || false;
            
            // حفظ في localStorage
            localStorage.setItem('notificationSettings', JSON.stringify(this.settings));
            

            closeModal();
        });
        
        // تحميل الإعدادات المحفوظة
        this.loadSettings();
    }
    
    // تحميل الإعدادات المحفوظة
    loadSettings() {
        try {
            const saved = localStorage.getItem('notificationSettings');
            if (saved) {
                this.settings = { ...this.settings, ...JSON.parse(saved) };

            }
        } catch (error) {

        }
    }
    
    // تحديث واجهة الإعدادات
    updateSettingsUI() {
        const soundToggle = document.getElementById('sound-toggle');
        const desktopToggle = document.getElementById('desktop-toggle');
        
        if (soundToggle) {
            soundToggle.classList.toggle('active', this.settings.sound);
        }
        
        if (desktopToggle) {
            desktopToggle.classList.toggle('active', this.settings.desktop);
        }
    }
    
    // مراقبة تغيير التبويبات
    initTabObserver() {
        const tabButtons = document.querySelectorAll('.tab-btn');
        tabButtons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const newTab = e.target.dataset.tab || e.target.closest('.tab-btn')?.dataset.tab;
                if (newTab) {
                    this.setActiveTab(newTab);
                }
            });
        });
        
        // مراقبة البطاقات أيضاً
        const featureCards = document.querySelectorAll('.feature-card');
        featureCards.forEach(card => {
            card.addEventListener('click', (e) => {
                const feature = card.dataset.feature;
                if (feature) {
                    this.setActiveTab(feature);
                }
            });
        });
    }
    
    // تعيين التبويب النشط
    setActiveTab(tabName) {
        this.currentTab = tabName;
        this.clearTabNotification(tabName);
    }
    
    // إضافة إشعار للتبويب
    addTabNotification(tabName, increment = 1) {
        if (tabName === this.currentTab) {
            return; // لا نضيف إشعار للتبويب النشط
        }
        
        const tab = this.tabNotifications[tabName];
        if (tab) {
            tab.count += increment;
            this.updateTabNotification(tabName);
            
            // إضافة تأثير الوميض للتبويب
            const tabBtn = document.querySelector(`[data-tab="${tabName}"]`);
            if (tabBtn) {
                tabBtn.classList.add('has-notification');
            }
        }
    }
    
    // تحديث عرض إشعار التبويب
    updateTabNotification(tabName) {
        const tab = this.tabNotifications[tabName];
        if (tab && tab.element) {
            if (tab.count > 0) {
                tab.element.textContent = tab.count > 99 ? '99+' : tab.count;
                tab.element.classList.remove('hidden');
            } else {
                tab.element.classList.add('hidden');
            }
        }
    }
    
    // مسح إشعار التبويب
    clearTabNotification(tabName) {
        const tab = this.tabNotifications[tabName];
        if (tab) {
            tab.count = 0;
            this.updateTabNotification(tabName);
            
            // إزالة تأثير الوميض
            const tabBtn = document.querySelector(`[data-tab="${tabName}"]`);
            if (tabBtn) {
                tabBtn.classList.remove('has-notification');
            }
        }
    }
    
    // تشغيل صوت الإشعار
    playNotificationSound() {
        try {
            // إنشاء صوت بسيط باستخدام Web Audio API
            const audioContext = new (window.AudioContext || window.webkitAudioContext)();
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();
            
            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            
            oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
            oscillator.frequency.setValueAtTime(600, audioContext.currentTime + 0.1);
            
            gainNode.gain.setValueAtTime(0.1, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
            
            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + 0.2);
        } catch (error) {

        }
    }

    // عرض إشعار منبثق
    showNotification(type, title, message, duration = 4000, playSound = true) {
        // إزالة الإشعارات الزائدة
        while (this.notificationQueue.length >= this.maxNotifications) {
            const oldNotification = this.notificationQueue.shift();
            if (oldNotification && oldNotification.parentNode) {
                oldNotification.remove();
            }
        }
        
        const notification = document.createElement('div');
        notification.className = `notification ${type}`;
        
        const icon = this.getNotificationIcon(type);
        
        notification.innerHTML = `
            <div class="notification-icon">${icon}</div>
            <div class="notification-content">
                <div class="notification-title">${title}</div>
                <div class="notification-message">${message}</div>
            </div>
            <button class="notification-close" onclick="this.parentNode.remove()">×</button>
        `;
        
        this.container.appendChild(notification);
        this.notificationQueue.push(notification);
        
        // تشغيل صوت الإشعار
        if (playSound && this.settings.sound) {
            this.playNotificationSound();
        }
        
        // إظهار الإشعار مع تأثير الانزلاق
        setTimeout(() => {
            notification.classList.add('show');
        }, 100);
        
        // إخفاء الإشعار تلقائياً
        setTimeout(() => {
            if (notification.parentNode) {
                notification.classList.remove('show');
                setTimeout(() => {
                    if (notification.parentNode) {
                        notification.remove();
                        const index = this.notificationQueue.indexOf(notification);
                        if (index > -1) {
                            this.notificationQueue.splice(index, 1);
                        }
                    }
                }, 300);
            }
        }, duration);
        

    }
    
    // الحصول على أيقونة الإشعار
    getNotificationIcon(type) {
        const icons = {
            chat: '💬',
            drawing: '🎨',
            todo: '📝',
            user: '👤',
            system: '⚙️',
            tictactoe: '🎮',
            ludo: '🎲'
        };
        return icons[type] || '📢';
    }
    
    // إشعار رسالة دردشة جديدة
    newChatMessage(senderName, messagePreview) {
        this.addTabNotification('chat');
        if (this.currentTab !== 'chat') {
            const message = `${senderName}: ${messagePreview.substring(0, 30)}${messagePreview.length > 30 ? '...' : ''}`;
            this.showNotification('chat', 'رسالة جديدة', message);
            this.showDesktopNotification('رسالة جديدة', message, '💬');
        }
    }
    
    // إشعار رسم جديد
    newDrawing(userName) {
        if (this.currentTab !== 'drawing') {
            this.addTabNotification('drawing');
            const message = `${userName} يرسم على اللوحة`;
            this.showNotification('drawing', 'رسم جديد', message);
            this.showDesktopNotification('رسم جديد', message, '🎨');
        }
    }
    
    // إشعار مهمة جديدة
    newTodo(todoText) {
        this.addTabNotification('todos');
        if (this.currentTab !== 'todos') {
            const message = `تمت إضافة: ${todoText.substring(0, 30)}${todoText.length > 30 ? '...' : ''}`;
            this.showNotification('todo', 'مهمة جديدة', message);
            this.showDesktopNotification('مهمة جديدة', message, '📝');
        }
    }
    
    // إشعار انضمام مستخدم
    userJoined(userName = 'مستخدم جديد') {
        this.showNotification(
            'user',
            'مستخدم جديد',
            `انضم ${userName} إلى الجلسة`,
            3000
        );
    }
    
    // إشعار مغادرة مستخدم
    userLeft(userName = 'مستخدم') {
        this.showNotification(
            'user',
            'مستخدم غادر',
            `غادر ${userName} الجلسة`,
            3000
        );
    }
    
    // إشعار مسح اللوحة
    canvasCleared(userName) {
        this.showNotification(
            'drawing',
            'تم مسح اللوحة',
            `${userName} قام بمسح لوحة الرسم`,
            3000
        );
        if (this.currentTab !== 'drawing') {
            this.addTabNotification('drawing');
        }
    }
}

// إنشاء مثيل عام لمدير الإشعارات
const notificationManager = new NotificationManager();

// تصدير للاستخدام في الملفات الأخرى
window.notificationManager = notificationManager;


