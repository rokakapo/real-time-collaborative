// Air Hockey Game
let ahCanvas, ahCtx;
let myPaddle = null;
let animationId = null;
let socketEventsSetup = false;

const GAME = {
    width: 400,
    height: 600,
    puckRadius: 15,
    paddleRadius: 30
};

let ahGameState = {
    puck: { x: 200, y: 300, vx: 0, vy: 0 },
    paddles: { top: { x: 200, y: 50 }, bottom: { x: 200, y: 550 } },
    score: { top: 0, bottom: 0 },
    players: { top: null, bottom: null },
    gameActive: false
};

window.animationId = null;

// Join functions
window.joinAirHockeyTop = function() {

    if (window.socket && window.socket.connected) {
        window.socket.emit('airhockey:join', 'top');
    } else {
        alert('الاتصال غير جاهز');
    }
};

window.joinAirHockeyBottom = function() {

    if (window.socket && window.socket.connected) {
        window.socket.emit('airhockey:join', 'bottom');
    } else {
        alert('الاتصال غير جاهز');
    }
};

window.resetAirHockey = function() {
    if (window.socket && window.socket.connected) {
        window.socket.emit('airhockey:reset');
    }
};

window.initAirHockey = function() {

    ahCanvas = document.getElementById('airhockey-canvas');
    if (!ahCanvas) return;
    
    ahCtx = ahCanvas.getContext('2d');
    ahCanvas.width = GAME.width;
    ahCanvas.height = GAME.height;

    const oldCanvas = ahCanvas.cloneNode(true);
    ahCanvas.parentNode.replaceChild(oldCanvas, ahCanvas);
    ahCanvas = oldCanvas;
    ahCtx = ahCanvas.getContext('2d');
    
    let isTouching = false;
    
    const handleMove = (e) => {
        if (!myPaddle || !window.socket) return;
        if (e.type.startsWith('touch') && !isTouching) return;
        
        e.preventDefault();
        
        const rect = ahCanvas.getBoundingClientRect();
        let x, y;
        
        if (e.touches && e.touches[0]) {
            x = e.touches[0].clientX - rect.left;
            y = e.touches[0].clientY - rect.top;
        } else if (e.type === 'mousemove') {
            x = e.clientX - rect.left;
            y = e.clientY - rect.top;
        } else {
            return;
        }
        
        window.socket.emit('airhockey:move', { side: myPaddle, x, y });
    };
    
    ahCanvas.addEventListener('touchstart', (e) => {
        if (!myPaddle || isTouching) return;
        
        e.preventDefault();
        const rect = ahCanvas.getBoundingClientRect();
        const x = e.touches[0].clientX - rect.left;
        const y = e.touches[0].clientY - rect.top;
        
        const paddle = ahGameState.paddles[myPaddle];
        const dx = x - paddle.x;
        const dy = y - paddle.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        
        if (dist <= GAME.paddleRadius) {
            isTouching = true;
        }
    }, { passive: false });
    
    ahCanvas.addEventListener('touchmove', handleMove, { passive: false });
    
    ahCanvas.addEventListener('touchend', () => {
        isTouching = false;
    });
    
    ahCanvas.addEventListener('touchcancel', () => {
        isTouching = false;
    });
    
    ahCanvas.addEventListener('mousemove', handleMove);
    

}

window.setupSocketEvents = function() {
    if (socketEventsSetup || !window.socket) {

        return;
    }

    socketEventsSetup = true;
    
    window.socket.on('airhockey:state', (state) => {
        ahGameState = state;
        updateUI();
    });

    window.socket.on('airhockey:joined', (data) => {
        if (data.userId === window.socket.id) {
            myPaddle = data.side;
        } else if (!myPaddle && !data.gameActive) {
            // Show notification only if game is not full yet
            const availableSide = data.side === 'top' ? 'bottom' : 'top';
            const sideText = availableSide === 'top' ? 'أحمر (أعلى)' : 'أزرق (أسفل)';
            
            setTimeout(() => {
                if (window.showConfirm) {
                    window.showConfirm('لاعب انضم للعبة. هل تريد الانضمام كـ ' + sideText + '؟', () => {
                        window.socket.emit('airhockey:join', availableSide);
                        const gamesTab = document.querySelector('[data-feature="games"]');
                        if (gamesTab) gamesTab.click();
                        setTimeout(() => {
                            const airHockeyBtn = document.querySelector('[data-game="airhockey"]');
                            if (airHockeyBtn) airHockeyBtn.click();
                        }, 100);
                    }, 'fa-hockey-puck');
                }
            }, 500);
        }
        
        // Hide the button for the side that was taken
        const btn = document.getElementById(data.side === 'top' ? 'join-top' : 'join-bottom');
        if (btn) {
            btn.style.display = 'none';

        }
        
        // Start game loop if not running
        if (!window.animationId) {

            window.gameLoop();
        }
        updateUI();
    });

    window.socket.on('airhockey:update', (state) => {
        ahGameState = state;
    });

    window.socket.on('airhockey:goal', (data) => {
        ahGameState.score = data.score;
        updateUI();
    });

    window.socket.on('airhockey:game-over', (data) => {
        ahGameState.gameActive = false;
        const winner = data.winner === 'top' ? 'الأحمر (أعلى)' : 'الأزرق (أسفل)';
        if (window.showAlert) {
            window.showAlert('🏆 فاز الفريق ' + winner + '!', 'fa-trophy');
        } else {
            alert('🏆 فاز الفريق ' + winner + '!');
        }
    });

    window.socket.on('airhockey:game-full', () => {
        // Close any open confirm dialogs
        const confirmModal = document.querySelector('.confirm-modal');
        if (confirmModal) {
            confirmModal.remove();
        }
    });

    window.socket.on('airhockey:reset', (state) => {
        ahGameState = state;
        myPaddle = null;
        // Show all buttons again
        const joinTop = document.getElementById('join-top');
        const joinBottom = document.getElementById('join-bottom');
        if (joinTop) joinTop.style.display = 'inline-block';
        if (joinBottom) joinBottom.style.display = 'inline-block';
        updateUI();
    });
}

// Setup when socket is ready
if (window.socket && window.socket.connected) {
    setupSocketEvents();
} else if (window.socket) {
    window.socket.on('connect', () => {
        if (!socketEventsSetup) setupSocketEvents();
    });
}

// Setup buttons when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(setupButtons, 2000);
});

// Game loop - تغيير من requestAnimationFrame إلى setInterval لتقليل الاستهلاك
window.gameLoop = function() {
    if (!ahCtx || !ahCanvas || !ahGameState) return;
    
    ahCtx.fillStyle = '#e8f4f8';
    ahCtx.fillRect(0, 0, GAME.width, GAME.height);
    
    ahCtx.strokeStyle = '#ff0000';
    ahCtx.lineWidth = 3;
    ahCtx.setLineDash([]);
    ahCtx.beginPath();
    ahCtx.moveTo(0, GAME.height / 2);
    ahCtx.lineTo(GAME.width, GAME.height / 2);
    ahCtx.stroke();
    
    ahCtx.beginPath();
    ahCtx.arc(GAME.width / 2, GAME.height / 2, 50, 0, Math.PI * 2);
    ahCtx.stroke();
    
    ahCtx.fillStyle = '#000000';
    ahCtx.fillRect(GAME.width / 2 - 80, 0, 160, 10);
    ahCtx.fillRect(GAME.width / 2 - 80, GAME.height - 10, 160, 10);
    
    ahCtx.fillStyle = '#ff4444';
    ahCtx.strokeStyle = '#cc0000';
    ahCtx.lineWidth = 3;
    ahCtx.beginPath();
    ahCtx.arc(ahGameState.paddles.top.x, ahGameState.paddles.top.y, GAME.paddleRadius, 0, Math.PI * 2);
    ahCtx.fill();
    ahCtx.stroke();
    
    ahCtx.fillStyle = '#4444ff';
    ahCtx.strokeStyle = '#0000cc';
    ahCtx.beginPath();
    ahCtx.arc(ahGameState.paddles.bottom.x, ahGameState.paddles.bottom.y, GAME.paddleRadius, 0, Math.PI * 2);
    ahCtx.fill();
    ahCtx.stroke();
    
    ahCtx.fillStyle = '#000000';
    ahCtx.strokeStyle = '#333333';
    ahCtx.lineWidth = 2;
    ahCtx.beginPath();
    ahCtx.arc(ahGameState.puck.x, ahGameState.puck.y, GAME.puckRadius, 0, Math.PI * 2);
    ahCtx.fill();
    ahCtx.stroke();
};

// بدء الحلقة بمعدل 30 FPS بدلاً من 60
window.startGameLoop = function() {
    if (window.ahGameLoopInterval) return;
    window.ahGameLoopInterval = setInterval(gameLoop, 1000 / 30);
};

window.stopGameLoop = function() {
    if (window.ahGameLoopInterval) {
        clearInterval(window.ahGameLoopInterval);
        window.ahGameLoopInterval = null;
    }
}

window.updateUI = function() {
    const status = document.getElementById('airhockey-status');
    const scoreTop = document.getElementById('score-top');
    const scoreBottom = document.getElementById('score-bottom');
    
    if (status) {
        if (!ahGameState.gameActive) {
            status.textContent = 'في انتظار اللاعبين...';
        } else if (myPaddle) {
            status.textContent = `أنت: ${myPaddle === 'top' ? 'أحمر (أعلى)' : 'أزرق (أسفل)'}`;
        } else {
            status.textContent = 'جارٍ اللعب...';
        }
    }
    
    if (scoreTop) scoreTop.textContent = ahGameState.score.top;
    if (scoreBottom) scoreBottom.textContent = ahGameState.score.bottom;
}

// Start game loop when tab opens
window.addEventListener('airhockey-tab-opened', () => {

    
    // Stop old animation if exists
    if (window.animationId) {
        cancelAnimationFrame(window.animationId);
        window.animationId = null;
    }
    
    // Clear any existing intervals
    if (window.ahGameLoopInterval) {
        clearInterval(window.ahGameLoopInterval);
        window.ahGameLoopInterval = null;
    }
    
    initAirHockey();
    setupSocketEvents();
    setupButtons();
    
    // Start game loop
    if (!window.ahGameLoopInterval) {

        startGameLoop();
    }
    
    // Request current state
    setTimeout(() => {
        if (window.socket && window.socket.connected) {

            window.socket.emit('airhockey:get-state');
        }
    }, 200);
});

window.setupButtons = function() {

    const joinTop = document.getElementById('join-top');
    const joinBottom = document.getElementById('join-bottom');
    const resetBtn = document.getElementById('airhockey-reset');
    

    
    if (joinTop) {
        // Remove old listeners
        const newJoinTop = joinTop.cloneNode(true);
        joinTop.parentNode.replaceChild(newJoinTop, joinTop);
        
        newJoinTop.onclick = (e) => {
            e.preventDefault();

            if (window.socket && window.socket.connected) {
                myPaddle = 'top';
                window.socket.emit('airhockey:join', 'top');
                newJoinTop.style.display = 'none';
                if (document.getElementById('join-bottom')) {
                    document.getElementById('join-bottom').style.display = 'none';
                }
            } else {
                if (window.showAlert) {
                    window.showAlert('الاتصال غير جاهز', 'fa-exclamation-triangle');
                } else {
                    alert('الاتصال غير جاهز');
                }
            }
        };
    }
    
    if (joinBottom) {
        // Remove old listeners
        const newJoinBottom = joinBottom.cloneNode(true);
        joinBottom.parentNode.replaceChild(newJoinBottom, joinBottom);
        
        newJoinBottom.onclick = (e) => {
            e.preventDefault();

            if (window.socket && window.socket.connected) {
                myPaddle = 'bottom';
                window.socket.emit('airhockey:join', 'bottom');
                newJoinBottom.style.display = 'none';
                if (document.getElementById('join-top')) {
                    document.getElementById('join-top').style.display = 'none';
                }
            } else {
                if (window.showAlert) {
                    window.showAlert('الاتصال غير جاهز', 'fa-exclamation-triangle');
                } else {
                    alert('الاتصال غير جاهز');
                }
            }
        };
    }
    
    if (resetBtn) {
        // Remove old listeners
        const newResetBtn = resetBtn.cloneNode(true);
        resetBtn.parentNode.replaceChild(newResetBtn, resetBtn);
        
        newResetBtn.onclick = (e) => {
            e.preventDefault();

            if (window.socket && window.socket.connected) {
                myPaddle = null;
                window.socket.emit('airhockey:reset');
            }
        };
    }
    

}

// Stop loop when leaving
window.addEventListener('beforeunload', () => {
    stopGameLoop();
});

// إيقاف الحلقة عند مغادرة التبويب
window.addEventListener('feature-changed', (e) => {
    if (e.detail && e.detail.feature !== 'games') {
        stopGameLoop();
    }
});
