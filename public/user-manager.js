// إدارة المستخدمين والأسماء
class UserManager {
    constructor() {
        this.currentUser = null;
        this.isLoggedIn = false;
        this.loginModal = document.getElementById('login-modal');
        this.usernameInput = document.getElementById('username-input');
        this.loginBtn = document.getElementById('login-btn');
        this.connectedUsers = new Map(); // قائمة المستخدمين المتصلين
        

        this.init();
        this.initUsersModal();
    }
    
    // تهيئة نظام تسجيل الدخول
    init() {
        // إظهار نافذة تسجيل الدخول عند تحميل الصفحة
        this.showLoginModal();
        
        // مراقبة تغيير النص في حقل الاسم
        this.usernameInput.addEventListener('input', () => {
            this.validateInput();
        });
        
        // تسجيل الدخول عند الضغط على Enter
        this.usernameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !this.loginBtn.disabled) {
                this.login();
            }
        });
        
        // تسجيل الدخول عند النقر على الزر
        this.loginBtn.addEventListener('click', () => {
            this.login();
        });
        
        // التحقق من وجود اسم محفوظ
        this.loadSavedUsername();
        
        // إضافة زر تسجيل الخروج
        this.initLogoutButton();
    }
    
    // إظهار نافذة تسجيل الدخول
    showLoginModal() {
        this.loginModal.style.display = 'flex';
        setTimeout(() => {
            this.usernameInput.focus();
        }, 300);
    }
    
    // إخفاء نافذة تسجيل الدخول
    hideLoginModal() {
        this.loginModal.style.display = 'none';
    }
    
    // التحقق من صحة الإدخال
    validateInput() {
        const username = this.usernameInput.value.trim();
        const isValid = username.length >= 2 && username.length <= 20;
        
        this.loginBtn.disabled = !isValid;
        
        // تغيير لون الحدود حسب الصحة
        if (username.length > 0) {
            this.usernameInput.style.borderColor = isValid ? '#4caf50' : '#ff6b6b';
        } else {
            this.usernameInput.style.borderColor = '#e1e8ed';
        }
    }
    
    // تسجيل الدخول
    login() {
        const username = this.usernameInput.value.trim();
        
        if (username.length < 2 || username.length > 20) {
            this.showError('الاسم يجب أن يكون بين 2-20 حرف');
            return;
        }
        
        // تنظيف الاسم من الرموز الخاصة
        const cleanUsername = this.sanitizeUsername(username);
        
        this.currentUser = {
            id: socket.id,
            name: cleanUsername,
            joinedAt: new Date().toISOString(),
            color: this.generateUserColor(cleanUsername)
        };
        
        this.isLoggedIn = true;
        
        // حفظ الاسم في localStorage
        localStorage.setItem('username', cleanUsername);
        
        // إرسال بيانات المستخدم للخادم
        socket.emit('user:login', this.currentUser);
        
        // تحديث لون المؤشر في script.js
        if (window.userColor !== this.currentUser.color) {
            window.userColor = this.currentUser.color;
        }
        
        // تحديث المؤشرات الموجودة بالأسماء الجديدة
        setTimeout(() => {
            if (window.updateAllCursorsWithNames) {
                window.updateAllCursorsWithNames();
            }
        }, 500);
        
        // إخفاء نافذة تسجيل الدخول
        this.hideLoginModal();
        

        
        // تحديث حالة الاتصال
        const connectionStatus = document.getElementById('connection-status');
        if (connectionStatus) {
            connectionStatus.textContent = `متصل كـ ${cleanUsername}`;
        }
        
        // إظهار رسالة ترحيب
        if (window.notificationManager) {
            window.notificationManager.showNotification(
                'system',
                'مرحباً!',
                `أهلاً بك ${cleanUsername} في التطبيق التعاوني`,
                3000,
                false
            );
        }
    }
    
    // تنظيف اسم المستخدم
    sanitizeUsername(username) {
        return username
            .replace(/[<>\"'&]/g, '') // إزالة الرموز الخطيرة
            .replace(/\s+/g, ' ') // تحويل المسافات المتعددة إلى مسافة واحدة
            .trim();
    }
    
    // توليد لون للمستخدم بناءً على الاسم
    generateUserColor(username) {
        const colors = [
            '#ff6b6b', '#4ecdc4', '#45b7d1', '#96ceb4', 
            '#feca57', '#ff9ff3', '#54a0ff', '#5f27cd',
            '#00d2d3', '#ff9f43', '#10ac84', '#ee5a24'
        ];
        
        // حساب hash بسيط للاسم
        let hash = 0;
        for (let i = 0; i < username.length; i++) {
            hash = username.charCodeAt(i) + ((hash << 5) - hash);
        }
        
        return colors[Math.abs(hash) % colors.length];
    }
    
    // عرض رسالة خطأ
    showError(message) {
        // إنشاء عنصر رسالة الخطأ
        let errorDiv = document.querySelector('.login-error');
        if (!errorDiv) {
            errorDiv = document.createElement('div');
            errorDiv.className = 'login-error';
            errorDiv.style.cssText = `
                color: #ff6b6b;
                font-size: 12px;
                margin-top: 10px;
                padding: 8px;
                background: #ffe6e6;
                border-radius: 5px;
                border: 1px solid #ffcccc;
            `;
            this.loginBtn.parentNode.appendChild(errorDiv);
        }
        
        errorDiv.textContent = message;
        
        // إزالة الرسالة بعد 3 ثوان
        setTimeout(() => {
            if (errorDiv.parentNode) {
                errorDiv.remove();
            }
        }, 3000);
    }
    
    // تحميل اسم المستخدم المحفوظ
    loadSavedUsername() {
        const savedUsername = localStorage.getItem('username');
        if (savedUsername) {
            this.usernameInput.value = savedUsername;
            this.validateInput();
        }
    }
    
    // الحصول على اسم المستخدم الحالي
    getCurrentUser() {
        return this.currentUser;
    }
    
    // الحصول على اسم مستخدم مختصر
    getShortName(userId, fullName = null) {
        if (fullName) {
            return fullName.length > 10 ? fullName.substring(0, 10) + '...' : fullName;
        }
        return `مستخدم ${userId.substring(0, 6)}`;
    }
    
    // تسجيل الخروج
    logout() {
        this.currentUser = null;
        this.isLoggedIn = false;
        localStorage.removeItem('username');
        
        // إرسال إشعار تسجيل الخروج للخادم
        socket.emit('user:logout');
        
        // إعادة تعيين حالة الاتصال
        const connectionStatus = document.getElementById('connection-status');
        if (connectionStatus) {
            connectionStatus.textContent = 'متصل';
        }
        
        // مسح قائمة المستخدمين
        this.connectedUsers.clear();
        
        // إزالة جميع المؤشرات
        document.querySelectorAll('.cursor').forEach(cursor => cursor.remove());
        
        // مسح الدردشة
        const chatMessages = document.getElementById('chatMessages');
        if (chatMessages) {
            chatMessages.innerHTML = '';
        }
        
        // مسح لوحة الرسم
        const canvas = document.getElementById('drawingCanvas');
        if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        
        // إظهار نافذة تسجيل الدخول مرة أخرى
        this.showLoginModal();
        

    }
    
    // تهيئة نافذة قائمة المستخدمين
    initUsersModal() {
        const usersBtn = document.getElementById('users-list-btn');
        const modal = document.getElementById('users-modal');
        const closeBtn = document.getElementById('users-close');
        
        // فتح نافذة المستخدمين
        usersBtn?.addEventListener('click', () => {
            modal.classList.add('show');
            this.updateUsersList();
        });
        
        // إغلاق النافذة
        const closeModal = () => {
            modal.classList.remove('show');
        };
        
        closeBtn?.addEventListener('click', closeModal);
        
        // إغلاق عند النقر خارج النافذة
        modal?.addEventListener('click', (e) => {
            if (e.target === modal) {
                closeModal();
            }
        });
        
        // الاستماع لأحداث المستخدمين
        this.setupUserEvents();
    }
    
    // إعداد أحداث المستخدمين
    setupUserEvents() {
        // قائمة المستخدمين
        socket.on('users:list', (users) => {

            users.forEach(user => {
                this.connectedUsers.set(user.id, user);
            });
            this.updateUsersList();
            
            // تحديث أسماء المؤشرات
            setTimeout(() => {
                if (window.updateAllCursorsWithNames) {
                    window.updateAllCursorsWithNames();
                }
            }, 100);
        });
        
        // انضمام مستخدم جديد
        socket.on('user:joined', (data) => {

            this.connectedUsers.set(data.user.id, data.user);
            this.updateUsersList();
            
            // تحديث أسماء المؤشرات
            setTimeout(() => {
                if (window.updateAllCursorsWithNames) {
                    window.updateAllCursorsWithNames();
                }
            }, 100);
        });
        
        // مغادرة مستخدم
        socket.on('user:left', (data) => {

            this.connectedUsers.delete(data.userId);
            this.updateUsersList();
        });
    }
    
    // تحديث قائمة المستخدمين
    updateUsersList() {
        const usersList = document.getElementById('users-list');
        if (!usersList) return;
        
        usersList.innerHTML = '';
        
        // إضافة المستخدم الحالي أولاً
        if (this.currentUser) {
            const userItem = this.createUserItem(this.currentUser, true);
            usersList.appendChild(userItem);
        }
        
        // إضافة باقي المستخدمين
        this.connectedUsers.forEach(user => {
            if (user.id !== socket.id) {
                const userItem = this.createUserItem(user, false);
                usersList.appendChild(userItem);
            }
        });
        
        // إذا لم يكن هناك مستخدمون آخرون
        if (this.connectedUsers.size <= 1) {
            const emptyMsg = document.createElement('div');
            emptyMsg.style.cssText = 'text-align: center; color: #666; padding: 20px; font-style: italic;';
            emptyMsg.textContent = 'لا يوجد مستخدمون آخرون متصلون حالياً';
            usersList.appendChild(emptyMsg);
        }
    }
    
    // إنشاء عنصر مستخدم
    createUserItem(user, isCurrentUser = false) {
        const userItem = document.createElement('div');
        userItem.className = 'user-item';
        userItem.style.borderRightColor = user.color || '#667eea';
        
        // إنشاء الأفاتار
        const avatar = document.createElement('div');
        avatar.className = 'user-avatar';
        avatar.style.backgroundColor = user.color || '#667eea';
        avatar.textContent = user.name ? user.name.charAt(0).toUpperCase() : '؟';
        
        // معلومات المستخدم
        const userInfo = document.createElement('div');
        userInfo.className = 'user-info';
        
        const userName = document.createElement('div');
        userName.className = 'user-name';
        userName.textContent = user.name + (isCurrentUser ? ' (أنت)' : '');
        
        const userStatus = document.createElement('div');
        userStatus.className = 'user-status online';
        userStatus.textContent = 'متصل';
        
        userInfo.appendChild(userName);
        userInfo.appendChild(userStatus);
        
        userItem.appendChild(avatar);
        userItem.appendChild(userInfo);
        
        return userItem;
    }
    
    // تهيئة زر تسجيل الخروج
    initLogoutButton() {
        const logoutBtn = document.getElementById('logout-btn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                if (confirm('هل أنت متأكد من تسجيل الخروج؟')) {
                    this.logout();
                }
            });
        }
    }
}

// إنشاء مثيل عام لمدير المستخدمين
const userManager = new UserManager();

// تصدير للاستخدام في الملفات الأخرى
window.userManager = userManager;


