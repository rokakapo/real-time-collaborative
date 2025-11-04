// التأكد من وجود متغير socket
if (typeof socket === 'undefined') {
    console.error('Socket.io غير متاح! تأكد من تحميل script.js قبل chat.js');
}



// عناصر الدردشة
const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const typingIndicator = document.getElementById('typingIndicator');
const onlineCount = document.getElementById('onlineCount');
const fileInput = document.getElementById('fileInput');
const fileBtn = document.getElementById('fileBtn');
const voiceBtn = document.getElementById('voiceBtn');
const searchBtn = document.getElementById('searchBtn');
const searchInput = document.getElementById('searchInput');
const pinnedMessages = document.getElementById('pinnedMessages');

// متغيرات الدردشة
let isTyping = false;
let typingTimeout;
let currentUser = null;
let onlineUsers = 1;
let replyingTo = null;
let isRecording = false;
let mediaRecorder = null;
let audioChunks = [];
let allMessages = [];

// تهيئة الدردشة
function initChat() {

    
    // إضافة رسالة ترحيب
    addSystemMessage('مرحباً بك في الدردشة! يمكنك التحدث مع المستخدمين الآخرين هنا.');
    
    // طلب تاريخ الرسائل من الخادم
    socket.emit('chat:get:history');
}

// إرسال رسالة
function sendMessage() {
    const message = chatInput.value.trim();
    if (!message) return;
    

    
    const messageData = {
        text: message,
        timestamp: new Date().toISOString(),
        userId: socket.id,
        replyToId: replyingTo ? replyingTo.id : null
    };
    
    // إرسال الرسالة للخادم
    socket.emit('chat:message', messageData);
    
    // مسح حقل الإدخال وإلغاء الرد
    chatInput.value = '';
    window.cancelReply();
    
    // إيقاف مؤشر الكتابة
    stopTyping();
    
    // تعطيل الزر مؤقتاً
    sendBtn.disabled = true;
    setTimeout(() => {
        sendBtn.disabled = false;
    }, 500);
}

// إضافة رسالة إلى الدردشة
function addMessage(messageData, isOwn = false) {
    if (!messageData) return;
    

    
    // تحديث أو إضافة الرسالة
    const existingIndex = allMessages.findIndex(m => m.id === messageData.id);
    if (existingIndex >= 0) {
        allMessages[existingIndex] = messageData;
    } else {
        allMessages.push(messageData);
    }
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `chat-message ${isOwn ? 'own' : 'other'}`;
    messageDiv.dataset.messageId = messageData.id || Date.now();
    
    const time = new Date(messageData.timestamp).toLocaleTimeString('ar-SA', {
        hour: '2-digit',
        minute: '2-digit'
    });
    
    const senderName = messageData.userName || `مستخدم ${messageData.userId?.substring(0, 6) || ''}`;
    const senderColor = messageData.userColor || '#667eea';
    
    let content = '';
    
    // Reply preview
    if (messageData.replyTo) {
        content += `<div class="reply-preview" onclick="scrollToMessage('${messageData.replyTo.id}')">
            <div class="reply-sender">${escapeHtml(messageData.replyTo.userName)}</div>
            <div class="reply-text">${escapeHtml(messageData.replyTo.text || 'ملف')}</div>
        </div>`;
    }
    
    // File attachment - check both fileUrl and file_url
    const fileUrl = messageData.fileUrl || messageData.file_url;
    const fileName = messageData.fileName || messageData.file_name;
    const fileType = messageData.fileType || messageData.file_type;
    const fileSize = messageData.fileSize || messageData.file_size;
    
    if (fileUrl) {
        if (fileType?.startsWith('image/')) {
            content += `<img src="${fileUrl}" class="message-image" onclick="window.open('${fileUrl}')">`;
        } else {
            content += `<a href="${fileUrl}" target="_blank" class="message-file">
                📎 ${escapeHtml(fileName)} (${formatFileSize(fileSize)})
            </a>`;
        }
    }
    
    // Voice message
    const voiceUrl = messageData.voiceUrl || messageData.voice_url;
    if (voiceUrl) {
        content += `<audio controls class="message-audio"><source src="${voiceUrl}" type="audio/webm"></audio>`;
    }
    
    // Text content
    if (messageData.text) {
        content += `<div class="message-content">${escapeHtml(messageData.text)}</div>`;
    }
    
    messageDiv.innerHTML = `
        ${!isOwn ? `<div class="message-header" style="color: ${senderColor}">${escapeHtml(senderName)}</div>` : ''}
        ${content}
        <div class="message-footer">
            <span class="message-time">${time}</span>
            <div class="message-actions">
                <button onclick="replyToMessage('${messageData.id}')" title="رد"><i class="fas fa-reply"></i></button>
                <button onclick="pinMessage('${messageData.id}')" title="${messageData.isPinned ? 'إلغاء التثبيت' : 'تثبيت'}" style="${messageData.isPinned ? 'color: #ff4444;' : ''}"><i class="fas fa-thumbtack" style="${messageData.isPinned ? 'transform: rotate(-45deg);' : ''}"></i></button>
            </div>
        </div>
    `;
    
    chatMessages.appendChild(messageDiv);
    scrollToBottom();
}

// إضافة رسالة نظام
function addSystemMessage(text) {
    const messageDiv = document.createElement('div');
    messageDiv.className = 'system-message';
    messageDiv.textContent = text;
    chatMessages.appendChild(messageDiv);
    scrollToBottom();
}

// التمرير إلى الأسفل
function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// بدء الكتابة
function startTyping() {
    if (!isTyping) {
        isTyping = true;
        socket.emit('chat:typing:start', { userId: socket.id });

    }
    
    // إعادة تعيين مؤقت التوقف عن الكتابة
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(stopTyping, 3000); // زيادة الوقت إلى 3 ثوان
}

// إيقاف الكتابة
function stopTyping() {
    if (isTyping) {
        isTyping = false;
        socket.emit('chat:typing:stop', { userId: socket.id });

    }
    clearTimeout(typingTimeout);
}

// تحديث عداد المستخدمين المتصلين
function updateOnlineCount(count) {
    onlineUsers = count;
    onlineCount.textContent = `المتصلون: ${count}`;
}

// معالجة أحداث Socket.io للدردشة

// استقبال رسالة جديدة
socket.on('chat:message', (messageData) => {

    
    // التحقق من صحة البيانات
    if (!messageData || !messageData.text || !messageData.userId) {
        console.error('بيانات الرسالة غير صالحة:', messageData);
        return;
    }
    
    // إضافة الرسالة فقط إذا كانت من مستخدم آخر
    if (messageData.userId !== socket.id) {
        addMessage(messageData, false);
        
        // إضافة إشعار للرسالة الجديدة
        if (window.notificationManager) {
            const senderName = messageData.userName || `مستخدم ${messageData.userId.substring(0, 6)}`;
            window.notificationManager.newChatMessage(senderName, messageData.text);
        }
        

    } else {

    }
});

// استقبال تاريخ الرسائل
socket.on('chat:history', (messages) => {


    
    allMessages = messages;
    
    // مسح الرسائل الحالية (عدا رسالة الترحيب)
    const systemMessages = chatMessages.querySelectorAll('.system-message');
    chatMessages.innerHTML = '';
    systemMessages.forEach(msg => chatMessages.appendChild(msg));
    
    // إضافة الرسائل من التاريخ
    messages.forEach(messageData => {
        addMessage(messageData, messageData.userId === socket.id);
    });
    
    // تحديث الرسائل المثبتة
    updatePinnedMessages();
});

// معالجة مؤشر الكتابة
let currentTypingUsers = new Set();

socket.on('chat:typing:start', (data) => {

    
    if (data && data.userId && data.userId !== socket.id) {
        currentTypingUsers.add(data.userId);
        updateTypingIndicator();

    }
});

socket.on('chat:typing:stop', (data) => {

    
    if (data && data.userId && data.userId !== socket.id) {
        currentTypingUsers.delete(data.userId);
        updateTypingIndicator();

    }
});

// دالة لتحديث مؤشر الكتابة
function updateTypingIndicator() {
    if (currentTypingUsers.size === 0) {
        typingIndicator.textContent = '';
    } else if (currentTypingUsers.size === 1) {
        const userId = Array.from(currentTypingUsers)[0];
        typingIndicator.textContent = `مستخدم ${userId.substring(0, 6)} يكتب...`;
    } else {
        typingIndicator.textContent = `${currentTypingUsers.size} مستخدمين يكتبون...`;
    }
}

// تحديث عدد المستخدمين المتصلين
socket.on('chat:users:count', (count) => {
    updateOnlineCount(count);
});

socket.on('chat:user:left', (data) => {
    if (data.userId) {
        currentTypingUsers.delete(data.userId);
        updateTypingIndicator();
    }
});





// قائمة الإيموجي الشائعة
const emojis = ['😀','😃','😄','😁','😅','😂','🤣','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','😝','😜','🤪','🤨','🧐','🤓','😎','🥳','😏','😒','😞','😔','😟','😕','🙁','☹️','😣','😖','😫','😩','🥺','😢','😭','😤','😠','😡','🤬','🤯','😳','🥵','🥶','😱','😨','😰','😥','😓','🤗','🤔','🤭','🤫','🤥','😶','😐','😑','😬','🙄','😯','😦','😧','😮','😲','🥱','😴','🤤','😪','😵','🤐','🥴','🤢','🤮','🤧','😷','🤒','🤕','🤑','🤠','👍','👎','👌','✌️','🤞','🤟','🤘','🤙','👈','👉','👆','👇','☝️','✋','🤚','🖐','🖖','👋','🤝','💪','🙏','✍️','💅','🤳','💃','🕺','👯','🧘','🛀','🛌','🎉','🎊','🎈','🎁','🎀','🎂','🎄','🎃','🎆','🎇','✨','🎈','🎉','❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝','🔥','⭐','🌟','✨','💫','💥','💯','✅','❌'];

const emojiBtn = document.getElementById('emojiBtn');
const emojiPicker = document.getElementById('emojiPicker');

// إنشاء قائمة الإيموجي
emojis.forEach(emoji => {
    const span = document.createElement('span');
    span.textContent = emoji;
    span.onclick = () => {
        chatInput.value += emoji;
        chatInput.focus();
        emojiPicker.classList.add('hidden');
    };
    emojiPicker.appendChild(span);
});

// فتح/إغلاق قائمة الإيموجي
emojiBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    emojiPicker.classList.toggle('hidden');
    
    if (!emojiPicker.classList.contains('hidden')) {
        const rect = emojiBtn.getBoundingClientRect();
        const pickerHeight = 300;
        const pickerWidth = 280;
        
        let top = rect.top - pickerHeight - 5;
        if (top < 10) {
            top = 10;
        }
        
        let left = rect.left;
        if (left + pickerWidth > window.innerWidth) {
            left = window.innerWidth - pickerWidth - 10;
        }
        if (left < 10) {
            left = 10;
        }
        
        emojiPicker.style.top = top + 'px';
        emojiPicker.style.left = left + 'px';
        emojiPicker.style.bottom = 'auto';
    }
});

// إغلاق القائمة عند النقر خارجها
document.addEventListener('click', (e) => {
    if (!emojiPicker.contains(e.target) && !emojiBtn.contains(e.target)) {
        emojiPicker.classList.add('hidden');
    }
});

// إضافة مستمعي الأحداث
sendBtn.addEventListener('click', sendMessage);

chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

chatInput.addEventListener('input', () => {
    if (chatInput.value.trim()) {
        startTyping();
    } else {
        stopTyping();
    }
});

chatInput.addEventListener('blur', stopTyping);

// تهيئة الدردشة عند تحميل الصفحة
initChat();

// دالة مساعدة لتنظيف النص (موجودة في script.js أيضاً)
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// إضافة معالجات إضافية للاتصال
socket.on('connect', () => {

    
    // إعادة تعيين حالة الكتابة
    isTyping = false;
    currentTypingUsers.clear();
    typingIndicator.textContent = '';
});

socket.on('disconnect', (reason) => {

    // مسح مؤشر الكتابة عند قطع الاتصال
    typingIndicator.textContent = '';
    currentTypingUsers.clear();
});

// Reply functions
window.replyToMessage = function(messageId) {
    const msg = allMessages.find(m => m.id == messageId);
    if (!msg) return;
    
    replyingTo = msg;
    const replyBar = document.getElementById('replyBar');
    const replyText = document.getElementById('replyText');
    
    replyText.textContent = `رد على: ${msg.userName} - ${msg.text || 'ملف'}`;
    replyBar.classList.remove('hidden');
    chatInput.focus();
};

window.cancelReply = function() {
    replyingTo = null;
    document.getElementById('replyBar').classList.add('hidden');
};

window.scrollToMessage = function(messageId, event) {
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }
    const msgEl = document.querySelector(`[data-message-id="${messageId}"]`);
    if (msgEl) {
        chatMessages.scrollTo({
            top: msgEl.offsetTop - chatMessages.offsetTop - 50,
            behavior: 'smooth'
        });
        msgEl.style.backgroundColor = '#fff3cd';
        setTimeout(() => msgEl.style.backgroundColor = '', 2000);
    }
};

// Pin functions
window.pinMessage = function(messageId) {

    socket.emit('chat:pin', { messageId });
};

window.unpinMessage = function(messageId) {

    socket.emit('chat:unpin', { messageId });
};

function updatePinnedMessages() {
    const pinned = allMessages.filter(m => m.isPinned);
    
    if (pinned.length === 0) {
        pinnedMessages.classList.add('hidden');
        return;
    }
    
    pinnedMessages.classList.remove('hidden');
    pinnedMessages.innerHTML = `
        <button class="pinned-toggle" onclick="togglePinnedDropdown(event)">
            <i class="fas fa-thumbtack"></i>
            <span>الرسائل المثبتة (${pinned.length})</span>
            <i class="fas fa-chevron-down"></i>
        </button>
        <div class="pinned-dropdown" id="pinnedDropdown"></div>
    `;
    
    const dropdown = document.getElementById('pinnedDropdown');
    pinned.forEach(msg => {
        const div = document.createElement('div');
        div.className = 'pinned-message';
        
        let displayText = msg.text || '';
        if (!displayText && msg.fileName) {
            displayText = `📎 ${msg.fileName}`;
        } else if (!displayText && msg.voiceUrl) {
            displayText = '🎤 رسالة صوتية';
        } else if (!displayText) {
            displayText = 'ملف';
        }
        
        div.innerHTML = `
            <span onclick="window.scrollToMessage('${msg.id}', event)"><i class="fas fa-thumbtack"></i> ${escapeHtml(displayText)}</span>
            <button onclick="event.stopPropagation(); window.unpinMessage('${msg.id}')"><i class="fas fa-times"></i></button>
        `;
        dropdown.appendChild(div);
    });
}

window.togglePinnedDropdown = function(event) {
    event.stopPropagation();
    const dropdown = document.getElementById('pinnedDropdown');
    dropdown.classList.toggle('show');
};

document.addEventListener('click', (e) => {
    const dropdown = document.getElementById('pinnedDropdown');
    if (dropdown && !e.target.closest('.pinned-messages')) {
        dropdown.classList.remove('show');
    }
});

// File upload
fileBtn.addEventListener('click', () => fileInput.click());

let pendingFile = null;

fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    if (file.size > 10 * 1024 * 1024) {
        alert('حجم الملف يجب أن يكون أقل من 10MB');
        return;
    }
    
    pendingFile = file;
    showFilePreview(file);
    fileInput.value = '';
});

function showFilePreview(file) {
    const modal = document.getElementById('filePreviewModal');
    const preview = document.getElementById('filePreviewContent');
    const caption = document.getElementById('fileCaption');
    
    if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = (e) => {
            preview.innerHTML = `<img src="${e.target.result}" style="max-width:100%;max-height:400px;border-radius:8px;">`;
        };
        reader.readAsDataURL(file);
    } else {
        preview.innerHTML = `<div style="padding:40px;text-align:center;">
            <div style="font-size:48px;">📎</div>
            <div style="margin-top:10px;">${file.name}</div>
            <div style="color:#999;font-size:12px;">${formatFileSize(file.size)}</div>
        </div>`;
    }
    
    caption.value = '';
    modal.classList.add('show');
    caption.focus();
}

async function sendFileMessage() {
    if (!pendingFile) return;
    
    const modal = document.getElementById('filePreviewModal');
    const caption = document.getElementById('fileCaption').value.trim();
    const file = pendingFile;
    
    modal.classList.remove('show');
    pendingFile = null;
    
    const formData = new FormData();
    formData.append('file', file);
    
    try {
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json();
        
        if (data.url) {
            const messageData = {
                text: caption || null,
                fileUrl: data.url,
                fileName: file.name,
                fileType: file.type,
                fileSize: file.size,
                timestamp: new Date().toISOString(),
                userId: socket.id,
                replyToId: replyingTo?.id
            };
            
            socket.emit('chat:message', messageData);
            window.cancelReply();
        }
    } catch (err) {
        console.error('Upload error:', err);
        alert('فشل رفع الملف');
    }
}

window.cancelFilePreview = function() {
    document.getElementById('filePreviewModal').classList.remove('show');
    pendingFile = null;
};

window.sendFileMessage = sendFileMessage;

// Handle message sent confirmation
socket.on('chat:message:sent', (messageData) => {
    addMessage(messageData, true);
});

// Voice recording
voiceBtn.addEventListener('click', toggleRecording);

async function toggleRecording() {
    if (!isRecording) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorder = new MediaRecorder(stream);
            audioChunks = [];
            
            mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
            mediaRecorder.onstop = async () => {
                const blob = new Blob(audioChunks, { type: 'audio/webm' });
                const formData = new FormData();
                formData.append('file', blob, 'voice.webm');
                
                try {
                    const res = await fetch('/api/upload', { method: 'POST', body: formData });
                    const data = await res.json();
                    
                    if (data.url) {
                        socket.emit('chat:message', {
                            voiceUrl: data.url,
                            timestamp: new Date().toISOString(),
                            userId: socket.id,
                            replyToId: replyingTo?.id
                        });
                        window.cancelReply();
                    }
                } catch (err) {
                    console.error('Upload error:', err);
                }
                
                stream.getTracks().forEach(t => t.stop());
            };
            
            mediaRecorder.start();
            isRecording = true;
            voiceBtn.textContent = '⏹️';
            voiceBtn.style.backgroundColor = '#ff4444';
        } catch (err) {
            console.error('Mic error:', err);
            alert('فشل الوصول للميكروفون');
        }
    } else {
        mediaRecorder.stop();
        isRecording = false;
        voiceBtn.textContent = '🎤';
        voiceBtn.style.backgroundColor = '';
    }
}

// Search
searchBtn.addEventListener('click', () => {
    searchInput.classList.toggle('hidden');
    if (!searchInput.classList.contains('hidden')) searchInput.focus();
});

searchInput.addEventListener('input', (e) => {
    const query = e.target.value.toLowerCase();
    document.querySelectorAll('.chat-message').forEach(msg => {
        const text = msg.textContent.toLowerCase();
        msg.style.display = text.includes(query) ? '' : 'none';
    });
});

searchInput.addEventListener('blur', () => {
    setTimeout(() => {
        if (!searchInput.value.trim()) {
            searchInput.classList.add('hidden');
        }
    }, 200);
});

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + 'B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + 'KB';
    return (bytes / (1024 * 1024)).toFixed(1) + 'MB';
}

// Socket events for new features
socket.on('chat:pinned', (data) => {

    const msg = allMessages.find(m => m.id == data.messageId);
    if (msg) {
        msg.isPinned = true;
        msg.pinnedAt = data.pinnedAt;
        msg.pinnedBy = data.pinnedBy;
        updatePinnedMessages();
        updateMessagePinIcon(data.messageId, true);
    } else {

    }
});

socket.on('chat:unpinned', (data) => {

    const msg = allMessages.find(m => m.id == data.messageId);
    if (msg) {
        msg.isPinned = false;
        updatePinnedMessages();
        updateMessagePinIcon(data.messageId, false);
    }
});

function updateMessagePinIcon(messageId, isPinned) {
    const msgEl = document.querySelector(`[data-message-id="${messageId}"]`);
    if (msgEl) {
        const pinBtn = msgEl.querySelector('.message-actions button:last-child');
        if (pinBtn) {
            pinBtn.style.color = isPinned ? '#ff4444' : '';
            pinBtn.title = isPinned ? 'إلغاء التثبيت' : 'تثبيت';
            const icon = pinBtn.querySelector('i');
            if (icon) {
                icon.style.transform = isPinned ? 'rotate(-45deg)' : '';
            }
        }
    }
}


