// Ludo Game Logic


let ludoState = {
    players: { red: null, blue: null, green: null, yellow: null },
    pieces: {
        red: [0, 0, 0, 0],
        blue: [0, 0, 0, 0],
        green: [0, 0, 0, 0],
        yellow: [0, 0, 0, 0]
    },
    currentTurn: 'red',
    diceValue: 0,
    gameActive: false,
    canMove: false
};

const colors = ['red', 'blue', 'green', 'yellow'];



let ludoInitialized = false;

function initLudo() {
    if (ludoInitialized) return;
    ludoInitialized = true;
    
    createPaths();
    
    document.getElementById('ludo-dice').addEventListener('click', rollDice);
    document.getElementById('ludo-reset-top').addEventListener('click', () => {
        if (typeof socket !== 'undefined') socket.emit('ludo:reset');
    });
    
    colors.forEach(color => {
        const btn = document.getElementById(`join-${color}`);
        btn.addEventListener('click', () => {
            const myColor = getMyColor();
            if (myColor) {

                return;
            }
            if (typeof socket !== 'undefined') {

                socket.emit('ludo:join', color);
                btn.disabled = true;
            }
        });
    });
    
    for (let i = 0; i < 4; i++) {
        colors.forEach(color => {
            const piece = document.getElementById(`${color}-piece-${i}`);
            piece.addEventListener('click', () => {
                const myColor = getMyColor();
                if (myColor === color) {
                    movePiece(color, i);
                } else {

                }
            });
        });
    }
    
    if (typeof socket !== 'undefined') {
        socket.emit('ludo:get-state');
    }
}

function createPaths() {
    const board = document.getElementById('ludo-board');

    if (!board) {
        console.error('Ludo board not found!');
        return;
    }
    const layout = [
        // Row 0-5: Red home + paths
        [2,2,2,2,2,2,0,0,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,0,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,0,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,0,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,0,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,0,0,2,2,2,2,2,2],
        // Row 6-8: Horizontal paths + center
        [0,0,0,0,0,0,0,1,0,0,0,0,0,0,0],
        [0,0,0,0,0,0,1,5,4,0,0,0,0,0,0],
        [0,0,0,0,0,0,0,4,0,0,0,0,0,0,0],
        // Row 9-14: Yellow home + paths
        [2,2,2,2,2,2,0,3,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,3,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,3,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,3,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,3,0,2,2,2,2,2,2],
        [2,2,2,2,2,2,0,0,0,2,2,2,2,2,2]
    ];
    
    const homes = {2: 'home-area', 5: 'center'};
    const paths = {0: '', 1: 'path-red', 3: 'path-yellow', 4: 'path-green'};
    
    let cellNumber = 1;
    
    for (let r = 0; r < 15; r++) {
        for (let c = 0; c < 15; c++) {
            const cell = document.createElement('div');
            const val = layout[r][c];
            
            if (val === 2) {
                cell.className = 'ludo-cell home-area';
                let homeNum = '';
                if (r < 6 && c < 6) {
                    cell.style.background = 'rgb(100, 200, 80)';
                    cell.classList.add('home-green-cell');
                    homeNum = (r * 6 + c + 1) + 'g';
                    if ((r === 2 || r === 3) && (c === 2 || c === 3)) {
                        cell.innerHTML = '<div class="home-spot"></div>';
                    }
                } else if (r < 6 && c > 8) {
                    cell.style.background = 'rgb(220, 50, 50)';
                    cell.classList.add('home-red-cell');
                    homeNum = (r * 6 + (c - 9) + 1) + 'r';
                    if ((r === 2 || r === 3) && (c === 11 || c === 12)) {
                        cell.innerHTML = '<div class="home-spot"></div>';
                    }
                } else if (r > 8 && c < 6) {
                    cell.style.background = 'rgb(60, 140, 220)';
                    cell.classList.add('home-blue-cell');
                    homeNum = ((r - 9) * 6 + c + 1) + 'b';
                    if ((r === 11 || r === 12) && (c === 2 || c === 3)) {
                        cell.innerHTML = '<div class="home-spot"></div>';
                    }
                } else if (r > 8 && c > 8) {
                    cell.style.background = 'rgb(240, 200, 50)';
                    cell.classList.add('home-yellow-cell');
                    homeNum = ((r - 9) * 6 + (c - 9) + 1) + 'y';
                    if ((r === 11 || r === 12) && (c === 11 || c === 12)) {
                        cell.innerHTML = '<div class="home-spot"></div>';
                    }
                }
                if (homeNum) {
                    cell.innerHTML += `<span class="cell-number">${homeNum}</span>`;
                }
            } else if (val === 5) {
                cell.className = 'ludo-cell';
                cell.innerHTML = `
                    <div style="width:100%;height:100%;position:relative;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;">
                        <div style="background:rgb(100, 200, 80);"></div>
                        <div style="background:rgb(220, 50, 50);"></div>
                        <div style="background:rgb(60, 140, 220);"></div>
                        <div style="background:rgb(240, 200, 50);"></div>
                    </div>
                `;
            } else {
                cell.className = 'ludo-cell ' + (paths[val] || '');
                
                // استخدام الترقيم الأساسي
                cell.innerHTML = `<span class="cell-number">${cellNumber}</span>`;
                cell.setAttribute('data-cell-num', cellNumber);
                
                // Color specific cells
                if ([77, 55].includes(cellNumber)) {
                    cell.style.background = 'rgb(240, 200, 50)';
                } else if ([49, 35, 36, 37, 38, 39, 40].includes(cellNumber)) {
                    cell.style.background = 'rgb(60, 140, 220)';
                } else if ([4, 5, 8, 11, 14, 17, 26].includes(cellNumber)) {
                    cell.style.background = 'rgb(100, 200, 80)';
                } else if ([32, 46, 45, 44, 43, 42, 41].includes(cellNumber)) {
                    cell.style.background = 'rgb(220, 50, 50)';
                }
                
                // Add star for safe positions
                if (LUDO_CONFIG.safePositions.includes(cellNumber)) {
                    cell.innerHTML += '<span style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:20px;">⭐</span>';
                }
                
                cellNumber++;
                
                // Entry arrows (on white cells before colored paths)
                if (r === 6 && c === 8) cell.classList.add('entry', 'entry-red');
                if (r === 8 && c === 8) cell.classList.add('entry', 'entry-green');
                if (r === 8 && c === 6) cell.classList.add('entry', 'entry-yellow');
                if (r === 6 && c === 6) cell.classList.add('entry', 'entry-blue');
            }
            
            board.appendChild(cell);
        }
    }

}

function rollDice() {
    const myColor = getMyColor();

    
    if (!ludoState.gameActive) {

        return;
    }
    
    if (!myColor) {

        alert('يجب اختيار لون أولاً');
        return;
    }
    
    if (ludoState.currentTurn !== myColor) {

        return;
    }
    
    if (ludoState.canMove) {

        return;
    }
    
    const dice = document.getElementById('ludo-dice');
    dice.classList.add('rolling');
    
    setTimeout(() => {
        dice.classList.remove('rolling');
    }, 500);
    
    if (typeof socket !== 'undefined') {
        socket.emit('ludo:roll-dice');
    }
}

function movePiece(color, pieceIndex) {
    const myColor = getMyColor();
    

    
    if (!ludoState.canMove) {

        return;
    }
    
    if (color !== myColor) {

        return;
    }
    
    const currentPos = ludoState.pieces[color][pieceIndex];
    
    if (!isValidMove(color, currentPos, ludoState.diceValue)) {

        return;
    }
    

    if (typeof socket !== 'undefined') {
        socket.emit('ludo:move', { color, pieceIndex });
    }
}

function getMyColor() {
    if (typeof socket === 'undefined') return null;
    return Object.keys(ludoState.players).find(key => ludoState.players[key] === socket.id);
}

function updateBoard() {
    const homePositions = {
        red: [[2,2], [2,3], [3,2], [3,3]],
        green: [[2,11], [2,12], [3,11], [3,12]],
        blue: [[11,11], [11,12], [12,11], [12,12]],
        yellow: [[11,2], [11,3], [12,2], [12,3]]
    };
    
    const positionCounts = {};
    const finishedCounts = { red: 0, blue: 0, green: 0, yellow: 0 };
    
    // مواضع توزيع القطع المتعددة في نفس الخانة (شكل دائري)
    const stackOffsets = [
        { x: 0, y: 0 },      // القطعة الأولى في المركز
        { x: 12, y: 0 },     // القطعة الثانية يمين
        { x: 0, y: 12 },     // القطعة الثالثة أسفل
        { x: 12, y: 12 }     // القطعة الرابعة قطري
    ];
    
    colors.forEach(color => {
        for (let i = 0; i < 4; i++) {
            const piece = document.getElementById(`${color}-piece-${i}`);
            if (!piece) continue;
            
            const position = ludoState.pieces[color][i];
            
            if (position === 0) {
                const [row, col] = homePositions[color][i];
                piece.style.top = (row * 40 + 6) + 'px';
                piece.style.left = (col * 40 + 6) + 'px';
                piece.classList.add('in-home');
                piece.classList.remove('finished');
                piece.style.display = 'block';
                piece.style.zIndex = 100;
            } else if (position >= 100) {
                piece.classList.add('finished');
                piece.classList.remove('in-home');
                // توزيع القطع المنتهية في المركز
                const offset = finishedCounts[color] * 10;
                piece.style.left = (280 + offset) + 'px';
                piece.style.top = (280 + offset) + 'px';
                piece.style.display = 'block';
                piece.style.zIndex = 200 + finishedCounts[color];
                finishedCounts[color]++;
            } else {
                piece.classList.remove('in-home', 'finished');
                const coords = getCellCoordinates(color, position);
                
                if (coords.x === 280 && coords.y === 280) {
                    console.warn(`موضع غير صحيح للقطعة ${color}-${i}: ${position}`);
                }
                
                const key = `${position}`;
                positionCounts[key] = positionCounts[key] || 0;
                const stackIndex = positionCounts[key] % 4;
                const offset = stackOffsets[stackIndex];
                positionCounts[key]++;
                
                piece.style.left = (coords.x + offset.x) + 'px';
                piece.style.top = (coords.y + offset.y) + 'px';
                piece.style.display = 'block';
                piece.style.zIndex = 100 + positionCounts[key];
            }
        }
    });
    
    const diceValueEl = document.getElementById('ludo-dice-value');
    const diceEl = document.getElementById('ludo-dice');
    
    diceValueEl.textContent = ludoState.diceValue || '?';
    
    const myColor = getMyColor();
    const isMyTurn = ludoState.currentTurn === myColor;
    
    // النرد معطل إذا: ليس دوري، أو يمكنني الحركة، أو اللعبة غير نشطة
    diceEl.disabled = !ludoState.gameActive || !isMyTurn || ludoState.canMove;
    

    
    updateStatus();
    updateButtons();
}

function getCellCoordinates(color, position) {
    if (position <= 0) return { x: 0, y: 0 };
    if (position >= 100) return { x: 280, y: 280 };
    
    const cell = document.querySelector(`[data-cell-num="${position}"]`);
    if (cell) {
        const rect = cell.getBoundingClientRect();
        const boardRect = document.getElementById('ludo-board').getBoundingClientRect();
        return {
            x: rect.left - boardRect.left + 4,
            y: rect.top - boardRect.top + 4
        };
    }
    
    return { x: 280, y: 280 };
}

function updateStatus() {
    const status = document.getElementById('ludo-status');
    const myColor = getMyColor();
    

    
    if (!ludoState.gameActive) {
        status.textContent = 'في انتظار اللاعبين...';
        status.className = 'ludo-status';
    } else if (!myColor) {
        status.textContent = 'اختر لوناً للانضمام';
        status.className = 'ludo-status';
    } else if (ludoState.currentTurn === myColor) {
        if (ludoState.canMove) {
            status.textContent = `دورك - اختر قطعة للتحريك (النرد: ${ludoState.diceValue})`;
        } else {
            status.textContent = 'دورك - اضغط على النرد';
        }
        status.className = 'ludo-status your-turn';
    } else {
        const playerName = getUserName(ludoState.players[ludoState.currentTurn]);
        status.textContent = `دور ${playerName} (${ludoState.currentTurn})`;
        status.className = 'ludo-status';
    }
}

function updateButtons() {
    const myColor = getMyColor();
    
    colors.forEach(color => {
        const btn = document.getElementById(`join-${color}`);
        if (ludoState.players[color] !== null) {
            btn.disabled = true;
            btn.style.display = 'none';
        } else if (myColor) {
            btn.style.display = 'none';
        } else {
            btn.disabled = false;
            btn.style.display = 'inline-block';
        }
    });
}

function getUserName(userId) {
    if (typeof userProfiles !== 'undefined') {
        const userProfile = userProfiles.get(userId);
        return userProfile ? userProfile.name : 'لاعب';
    }
    return 'لاعب';
}

// Socket events - wait for socket to be ready
function setupSocketEvents() {
    if (typeof socket === 'undefined') {
        setTimeout(setupSocketEvents, 100);
        return;
    }
    

    
    socket.on('ludo:state', (state) => {

        ludoState = { ...ludoState, ...state };
        updateBoard();
    });

socket.on('ludo:player-joined', (data) => {

        // Don't update here - wait for ludo:state
        if (data.userId !== socket.id) {
            const userName = getUserName(data.userId);
            window.notificationManager?.addTabNotification('ludo');
            window.notificationManager?.showNotification('ludo', `${userName} انضم كلاعب ${data.color}`, 'اللعبة جاهزة!');
        }
    });

socket.on('ludo:dice-rolled', (data) => {

        ludoState.diceValue = data.value;
        ludoState.currentTurn = data.currentTurn;
        
        const myColor = getMyColor();
        ludoState.canMove = data.canMove && (ludoState.currentTurn === myColor);
        

        
        if (data.message) {
            alert(data.message);
        }
        updateBoard();
    });

socket.on('ludo:piece-moved', (data) => {

        
        if (data.allPieces) {
            ludoState.pieces = data.allPieces;
        } else {
            ludoState.pieces[data.color][data.pieceIndex] = data.newPosition;
        }
        
        ludoState.currentTurn = data.nextTurn;
        ludoState.canMove = false;
        
        if (!data.keepTurn) {
            ludoState.diceValue = 0;
        }
        

        
        updateBoard();
        
        if (data.shouldRollAgain && data.nextTurn === getMyColor()) {
            setTimeout(() => {
                ludoState.canMove = false;
                updateBoard();
            }, 500);
        }
    });

socket.on('ludo:reset', (state) => {
    ludoState = state;
    updateBoard();
});

socket.on('ludo:player-left', (data) => {
    ludoState.players[data.color] = null;
    updateBoard();
});

    socket.on('ludo:game-won', (data) => {
        const userName = data.userId === socket.id ? 'أنت' : getUserName(data.userId);
        setTimeout(() => {
            alert(`🎉 ${userName} فاز باللعبة! (${data.color})`);
        }, 300);
    });
    
    socket.on('ludo:error', (data) => {
        console.error('❌ Ludo error:', data.message);
        alert('خطأ: ' + data.message);
    });
}

setupSocketEvents();

// Initialize


// Simple initialization
setTimeout(() => {

    const board = document.getElementById('ludo-board');
    if (board && board.children.length === 0 && !ludoInitialized) {

        initLudo();
    } else {

    }
}, 1000);
