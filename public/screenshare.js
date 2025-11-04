// Screen Share Management
const MAX_SHARERS = 3;
const SHARE_DURATION = 10 * 60 * 1000; // 10 minutes
const WARNING_TIME = 1 * 60 * 1000; // 1 minute before end

let localStream = null;
let peerConnections = new Map();
let isSharing = false;
let shareStartTime = null;
let shareTimer = null;
let activeShares = [];
let queuePosition = null;

const startShareBtn = document.getElementById('start-share-btn');
const stopShareBtn = document.getElementById('stop-share-btn');
const screensList = document.getElementById('screens-list');
const mainScreenView = document.getElementById('main-screen-view');

// Request active shares on load
if (window.socket) {
    window.socket.emit('screenshare:get-active');
}

// Listen for active shares list
window.socket?.on('screenshare:active-list', (shares) => {
    activeShares = shares;
    updateScreensList();
    updateStartButton();
});

// Start sharing
startShareBtn?.addEventListener('click', async () => {
    // Check if mobile device
    if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) {
        showAlert('⚠️ بدء المشاركة متاح فقط على أجهزة الكمبيوتر. يمكنك مشاهدة الشاشات المشاركة من الآخرين.', 'fa-mobile-alt');
        return;
    }
    
    if (activeShares.length >= MAX_SHARERS) {
        showAlert('الحد الأقصى للمشاركين (3) تم الوصول إليه. يرجى الانتظار.', 'fa-exclamation-triangle');
        return;
    }
    
    try {
        localStream = await navigator.mediaDevices.getDisplayMedia({
            video: { mediaSource: 'screen' },
            audio: false
        });
        
        isSharing = true;
        window.isSharing = true;
        shareStartTime = Date.now();
        
        startShareBtn.style.display = 'none';
        stopShareBtn.style.display = 'flex';
        
        const user = JSON.parse(localStorage.getItem('user'));
        window.socket.emit('screenshare:start', { userName: user?.name || 'مستخدم' });
        
        startTimer();
        
        localStream.getVideoTracks()[0].onended = () => {
            stopSharing();
        };
        
        showAlert('بدأت مشاركة الشاشة - المدة: 10 دقائق', 'fa-desktop');
    } catch (error) {
        console.error('Error starting screen share:', error);
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        const message = isMobile 
            ? '⚠️ بدء المشاركة متاح فقط على أجهزة الكمبيوتر. يمكنك مشاهدة الشاشات المشاركة من الآخرين.'
            : 'فشل بدء مشاركة الشاشة';
        showAlert(message, 'fa-exclamation-triangle');
    }
});

// Stop sharing
stopShareBtn?.addEventListener('click', () => {
    stopSharing();
});

function stopSharing() {
    if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        localStream = null;
    }
    
    peerConnections.forEach(pc => pc.close());
    peerConnections.clear();
    
    isSharing = false;
    window.isSharing = false;
    shareStartTime = null;
    currentViewers.clear();
    
    if (shareTimer) {
        clearInterval(shareTimer);
        shareTimer = null;
    }
    
    startShareBtn.style.display = 'flex';
    stopShareBtn.style.display = 'none';
    
    window.socket?.emit('screenshare:stop');
    showAlert('تم إيقاف مشاركة الشاشة', 'fa-desktop');
}

function startTimer() {
    if (shareTimer) clearInterval(shareTimer);
    
    shareTimer = setInterval(() => {
        const elapsed = Date.now() - shareStartTime;
        const remaining = SHARE_DURATION - elapsed;
        
        if (remaining <= 0) {
            stopSharing();
            showAlert('انتهت مدة المشاركة (10 دقائق)', 'fa-clock');
            return;
        }
        
        if (remaining <= WARNING_TIME && remaining > WARNING_TIME - 1000) {
            showAlert('⚠️ تبقى دقيقة واحدة على انتهاء المشاركة', 'fa-exclamation-triangle');
        }
        
        updateTimerDisplay(remaining);
    }, 1000);
}

function updateTimerDisplay(remaining) {
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    const timerText = `${minutes}:${seconds.toString().padStart(2, '0')}`;
    
    // Update timer in screen item if exists
    const myScreenItem = document.querySelector('.screen-item.own .screen-timer');
    if (myScreenItem) {
        myScreenItem.textContent = timerText;
        if (remaining <= WARNING_TIME) {
            myScreenItem.classList.add('warning');
        }
    }
}

function updateScreensList() {
    if (!screensList) return;
    
    if (activeShares.length === 0 && !isSharing) {
        screensList.innerHTML = '<div class="no-shares">لا توجد شاشات مشاركة</div>';
        return;
    }
    
    screensList.innerHTML = '';
    
    if (isSharing) {
        const user = JSON.parse(localStorage.getItem('user'));
        const myItem = createScreenItem({
            userId: window.socket.id,
            userName: user?.name || 'أنت'
        }, true);
        screensList.appendChild(myItem);
    }
    
    activeShares.forEach(share => {
        if (share.userId !== window.socket?.id) {
            const item = createScreenItem(share, false);
            screensList.appendChild(item);
        }
    });
}

function createScreenItem(share, isOwn) {
    const div = document.createElement('div');
    div.className = 'screen-item' + (isOwn ? ' own' : '');
    div.dataset.userId = share.userId;
    
    const elapsed = isOwn && shareStartTime ? Date.now() - shareStartTime : 0;
    const remaining = SHARE_DURATION - elapsed;
    const minutes = Math.floor(remaining / 60000);
    const seconds = Math.floor((remaining % 60000) / 1000);
    
    const viewersList = Array.from(currentViewers).join('، ');
    const viewersText = currentViewers.size > 0 ? viewersList : 'لا يوجد مشاهدين';
    
    div.innerHTML = `
        ${isOwn ? `<div class="screen-timer">${minutes}:${seconds.toString().padStart(2, '0')}</div>` : ''}
        <div class="screen-user">${share.userName}</div>
        <div class="screen-time">${isOwn ? 'أنت تشارك الآن' : 'يشارك الآن'}</div>
        ${isOwn ? `
            <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.2);">
                <div style="display: flex; align-items: center; gap: 5px; font-size: 12px; color: #4ecdc4;">
                    <i class="fas fa-eye"></i>
                    <span>${currentViewers.size} يشاهد</span>
                </div>
                <div style="font-size: 10px; margin-top: 4px; opacity: 0.8; max-height: 40px; overflow-y: auto;">${viewersText}</div>
            </div>
        ` : ''}
    `;
    
    if (!isOwn) {
        div.addEventListener('click', () => {
            requestScreenView(share.userId);
        });
    }
    
    return div;
}

function requestScreenView(userId) {
    const user = JSON.parse(localStorage.getItem('user'));
    window.socket?.emit('screenshare:request', { 
        to: userId,
        viewerName: user?.name || 'مستخدم'
    });
    showLoadingAlert('جاري طلب عرض الشاشة...');
}

function showLoadingAlert(message) {
    const existing = document.getElementById('loading-alert');
    if (existing) existing.remove();
    
    const alert = document.createElement('div');
    alert.id = 'loading-alert';
    alert.style.cssText = 'position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); background: rgba(0, 0, 0, 0.9); color: white; padding: 30px 40px; border-radius: 15px; z-index: 10001; display: flex; align-items: center; gap: 15px; font-size: 16px; box-shadow: 0 10px 40px rgba(0,0,0,0.5); animation: fadeIn 0.3s ease;';
    
    alert.innerHTML = '<div class="spinner"></div><span>' + message + '</span>';
    
    document.body.appendChild(alert);
    
    setTimeout(() => {
        alert.style.animation = 'fadeOut 0.3s ease';
        setTimeout(() => alert.remove(), 300);
    }, 3000);
}

function updateStartButton() {
    if (!startShareBtn) return;
    
    if (activeShares.length >= MAX_SHARERS) {
        startShareBtn.disabled = true;
        startShareBtn.innerHTML = '<i class="fas fa-clock"></i> الحد الأقصى (3/3)';
    } else {
        startShareBtn.disabled = false;
        startShareBtn.innerHTML = `<i class="fas fa-desktop"></i> بدء المشاركة (${activeShares.length}/3)`;
    }
}

// Socket events
window.socket?.on('screenshare:limit-reached', () => {
    showAlert('⚠️ الحد الأقصى للمشاركين (3) تم الوصول إليه', 'fa-exclamation-triangle');
});

window.socket?.on('screenshare:time-expired', () => {
    showAlert('⏰ انتهت مدة المشاركة (10 دقائق)', 'fa-clock');
    stopSharing();
});

window.socket?.on('screenshare:started', (data) => {
    if (data.userId !== window.socket.id) {
        activeShares.push(data);
        updateScreensList();
        updateStartButton();
        
        if (window.notificationManager) {
            window.notificationManager.showNotification(
                'screenshare',
                '🖥️ مشاركة شاشة جديدة',
                `${data.userName} بدأ مشاركة شاشته`
            );
        }
    }
});

window.socket?.on('screenshare:stopped', (data) => {
    activeShares = activeShares.filter(s => s.userId !== data.userId);
    updateScreensList();
    updateStartButton();
    
    // Remove video if viewing this screen
    const video = document.querySelector(`video[data-user-id="${data.userId}"]`);
    if (video) {
        video.remove();
        currentViewers.clear();
        mainScreenView.innerHTML = `
            <div class="no-screen-placeholder">
                <i class="fas fa-desktop"></i>
                <p>اختر شاشة من القائمة للعرض</p>
            </div>
        `;
    }
    
    peerConnections.get(data.userId)?.close();
    peerConnections.delete(data.userId);
    
    // Update cursor sharing status if it's the current user
    if (data.userId === window.socket?.id) {
        window.isSharing = false;
    }
});

window.socket?.on('screenshare:request', async (data) => {
    if (!isSharing || !localStream) return;
    
    const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    
    localStream.getTracks().forEach(track => {
        pc.addTrack(track, localStream);
    });
    
    pc.onicecandidate = (event) => {
        if (event.candidate) {
            window.socket.emit('screenshare:ice', {
                to: data.from,
                candidate: event.candidate
            });
        }
    };
    
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    
    window.socket.emit('screenshare:offer', {
        to: data.from,
        offer: offer
    });
    
    peerConnections.set(data.from, pc);
    
    // Add viewer to sharer's list
    if (data.viewerName) {
        currentViewers.add(data.viewerName);
        updateScreensList();
    }
});

window.socket?.on('screenshare:viewer-left', (data) => {
    if (isSharing && data.viewerName) {
        currentViewers.delete(data.viewerName);
        updateScreensList();
    }
    if (data.viewerName) {
        currentViewers.delete(data.viewerName);
        const overlay = document.getElementById('screen-overlay');
        if (overlay && overlay.dataset.sharerId === data.sharerId) {
            const share = activeShares.find(s => s.userId === data.sharerId);
            if (share) {
                updateViewersOverlay(share.userName);
            }
        }
    }
});

window.socket?.on('screenshare:offer', async (data) => {
    const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
    });
    
    pc.ontrack = (event) => {
        displayRemoteStream(event.streams[0], data.from);
        window.socket.emit('screenshare:get-viewers', { sharerId: data.from });
    };
    
    pc.onicecandidate = (event) => {
        if (event.candidate) {
            window.socket.emit('screenshare:ice', {
                to: data.from,
                candidate: event.candidate
            });
        }
    };
    
    await pc.setRemoteDescription(data.offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    
    window.socket.emit('screenshare:answer', {
        to: data.from,
        answer: answer
    });
    
    peerConnections.set(data.from, pc);
});

window.socket?.on('screenshare:viewers-list', (data) => {
    currentViewers.clear();
    data.viewers.forEach(name => currentViewers.add(name));
    const share = activeShares.find(s => s.userId === data.sharerId);
    if (share) {
        updateViewersOverlay(share.userName);
    }
});

window.socket?.on('screenshare:viewer-joined', (data) => {
    if (data.viewerName) {
        currentViewers.add(data.viewerName);
        const overlay = document.getElementById('screen-overlay');
        if (overlay && overlay.dataset.sharerId === data.sharerId) {
            const share = activeShares.find(s => s.userId === data.sharerId);
            if (share) {
                updateViewersOverlay(share.userName);
            }
        }
    }
});

window.socket?.on('screenshare:viewer-left', (data) => {
    if (data.viewerName) {
        currentViewers.delete(data.viewerName);
        const overlay = document.getElementById('screen-overlay');
        if (overlay && overlay.dataset.sharerId === data.sharerId) {
            const share = activeShares.find(s => s.userId === data.sharerId);
            if (share) {
                updateViewersOverlay(share.userName);
            }
        }
    }
});

window.socket?.on('screenshare:answer', async (data) => {
    const pc = peerConnections.get(data.from);
    if (pc) {
        await pc.setRemoteDescription(data.answer);
    }
});

window.socket?.on('screenshare:ice', async (data) => {
    const pc = peerConnections.get(data.from);
    if (pc) {
        await pc.addIceCandidate(data.candidate);
    }
});

let currentViewers = new Set();

function displayRemoteStream(stream, userId) {
    mainScreenView.innerHTML = '';
    
    const video = document.createElement('video');
    video.srcObject = stream;
    video.autoplay = true;
    video.className = 'screen-video';
    video.dataset.userId = userId;
    
    mainScreenView.appendChild(video);
    
    const share = activeShares.find(s => s.userId === userId);
    if (share) {
        const overlay = document.createElement('div');
        overlay.className = 'screen-info-overlay';
        overlay.id = 'screen-overlay';
        overlay.dataset.sharerId = userId;
        updateViewersOverlay(share.userName);
        mainScreenView.appendChild(overlay);
    }
}

function updateViewersOverlay(sharerName) {
    const overlay = document.getElementById('screen-overlay');
    if (!overlay) return;
    
    const viewersList = Array.from(currentViewers).join('، ');
    const viewersText = currentViewers.size > 0 ? viewersList : 'لا يوجد مشاهدين';
    
    overlay.innerHTML = `
        <div style="margin-bottom: 8px;"><strong>${sharerName}</strong></div>
        <div class="viewer-count">
            <i class="fas fa-eye"></i>
            <span>${currentViewers.size} يشاهد</span>
        </div>
        <div style="font-size: 11px; margin-top: 5px; opacity: 0.9; max-height: 60px; overflow-y: auto;">${viewersText}</div>
    `;
}



// Handle back button
window.handleScreenshareBack = function() {
    if (isSharing) {
        showConfirm('أنت تشارك الشاشة الآن. هل تريد إيقاف المشاركة والعودة؟', () => {
            stopSharing();
            showCardsGrid();
        });
    } else {
        // Stop viewing if watching someone's screen
        const video = mainScreenView.querySelector('video');
        if (video && video.srcObject) {
            const sharerId = video.dataset.userId;
            if (sharerId) {
                const user = JSON.parse(localStorage.getItem('user'));
                window.socket?.emit('screenshare:viewer-left', { 
                    sharerId: sharerId,
                    viewerName: user?.name || 'مستخدم'
                });
            }
            video.srcObject.getTracks().forEach(track => track.stop());
            video.remove();
        }
        
        // Close peer connections
        peerConnections.forEach(pc => pc.close());
        peerConnections.clear();
        currentViewers.clear();
        
        showCardsGrid();
    }
};

// Cleanup on disconnect
window.addEventListener('beforeunload', () => {
    if (isSharing) {
        stopSharing();
    }
});

const style = document.createElement('style');
style.textContent = '@keyframes fadeIn { from { opacity: 0; transform: translate(-50%, -60%); } to { opacity: 1; transform: translate(-50%, -50%); } } @keyframes fadeOut { from { opacity: 1; } to { opacity: 0; } } .spinner { width: 24px; height: 24px; border: 3px solid rgba(255,255,255,0.3); border-top-color: #4ecdc4; border-radius: 50%; animation: spin 0.8s linear infinite; } @keyframes spin { to { transform: rotate(360deg); } }';
document.head.appendChild(style);

// Update active shares count periodically - تقليل من 5 إلى 10 ثوان
let screenShareUpdateInterval = setInterval(() => {
    if (window.socket && window.currentTab === 'screenshare') {
        window.socket.emit('screenshare:get-active');
    }
}, 10000);

// إيقاف التحديث عند مغادرة التبويب
window.addEventListener('feature-changed', (e) => {
    if (e.detail && e.detail.feature !== 'screenshare') {
        if (screenShareUpdateInterval) {
            clearInterval(screenShareUpdateInterval);
            screenShareUpdateInterval = null;
        }
    } else if (e.detail && e.detail.feature === 'screenshare' && !screenShareUpdateInterval) {
        screenShareUpdateInterval = setInterval(() => {
            if (window.socket) {
                window.socket.emit('screenshare:get-active');
            }
        }, 10000);
    }
});
