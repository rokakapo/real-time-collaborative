// Tic-Tac-Toe Game Logic


let gameState = {
    board: Array(9).fill(null),
    currentPlayer: 'X',
    gameActive: false,
    players: { X: null, O: null },
    winner: null
};

let initialized = false;

function initTicTacToe() {
    if (initialized) return;
    

    
    const cells = document.querySelectorAll('.ttt-cell');
    const resetBtn = document.getElementById('ttt-reset');
    const joinXBtn = document.getElementById('join-x');
    const joinOBtn = document.getElementById('join-o');
    
    if (!cells.length || !window.socket) {
        console.error('❌ Elements or socket not ready');
        return;
    }
    

    
    cells.forEach((cell, index) => {
        cell.addEventListener('click', () => {
            if (!gameState.gameActive || gameState.board[index]) return;
            const mySymbol = Object.keys(gameState.players).find(k => gameState.players[k] === window.socket.id);
            if (mySymbol === gameState.currentPlayer) {
                window.socket.emit('tictactoe:move', { index, player: mySymbol });
            }
        });
    });
    
    resetBtn.addEventListener('click', () => {

        window.socket.emit('tictactoe:reset');
    });
    
    joinXBtn.addEventListener('click', () => {

        window.socket.emit('tictactoe:join', 'X');
    });
    
    joinOBtn.addEventListener('click', () => {

        window.socket.emit('tictactoe:join', 'O');
    });
    
    // Socket events
    window.socket.on('tictactoe:state', (state) => {

        gameState = state;
        updateBoard();
    });
    
    window.socket.on('tictactoe:move', (data) => {
        gameState.board[data.index] = data.player;
        gameState.currentPlayer = data.nextPlayer;
        updateBoard();
    });
    
    window.socket.on('tictactoe:game-over', (data) => {
        gameState.winner = data.winner;
        gameState.gameActive = false;
        if (data.winningLine) {
            data.winningLine.forEach(i => {
                cells[i].style.background = 'linear-gradient(135deg, #4ecdc4 0%, #44a3a0 100%)';
                cells[i].style.color = 'white';
            });
        }
        updateBoard();
    });
    
    window.socket.on('tictactoe:reset', (state) => {
        gameState = state;
        cells.forEach(cell => {
            cell.style.background = '';
            cell.style.color = '';
        });
        updateBoard();
    });
    
    window.socket.on('tictactoe:player-joined', (data) => {

        gameState.players[data.symbol] = data.userId;
        gameState.gameActive = gameState.players.X && gameState.players.O;
        updateBoard();
    });
    
    window.socket.on('tictactoe:player-left', (data) => {
        gameState.players[data.symbol] = null;
        gameState.gameActive = false;
        updateBoard();
    });
    
    window.socket.emit('tictactoe:get-state');
    initialized = true;
}

function updateBoard() {
    const cells = document.querySelectorAll('.ttt-cell');
    const statusText = document.getElementById('ttt-status');
    const joinXBtn = document.getElementById('join-x');
    const joinOBtn = document.getElementById('join-o');
    
    cells.forEach((cell, index) => {
        cell.textContent = gameState.board[index] || '';
        cell.classList.remove('x', 'o');
        if (gameState.board[index]) {
            cell.classList.add(gameState.board[index].toLowerCase());
        }
    });
    
    // Update status
    if (gameState.winner) {
        statusText.textContent = `🎉 الفائز: ${gameState.winner}`;
        statusText.className = 'ttt-status winner';
    } else if (!gameState.board.includes(null)) {
        statusText.textContent = '🤝 تعادل!';
        statusText.className = 'ttt-status draw';
    } else if (gameState.gameActive) {
        const mySymbol = Object.keys(gameState.players).find(k => gameState.players[k] === window.socket.id);
        const isMyTurn = mySymbol === gameState.currentPlayer;
        statusText.textContent = `دور: ${gameState.currentPlayer}`;
        statusText.className = isMyTurn ? 'ttt-status your-turn' : 'ttt-status';
    } else {
        statusText.textContent = 'في انتظار اللاعبين...';
        statusText.className = 'ttt-status';
    }
    
    // Update buttons
    const mySymbol = Object.keys(gameState.players).find(k => gameState.players[k] === window.socket.id);
    

    
    if (mySymbol) {
        joinXBtn.style.display = 'none';
        joinOBtn.style.display = 'none';
    } else {
        joinXBtn.style.display = gameState.players.X ? 'none' : 'inline-block';
        joinOBtn.style.display = gameState.players.O ? 'none' : 'inline-block';
    }
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (window.socket && document.querySelectorAll('.ttt-cell').length > 0) {
            initTicTacToe();
        }
    }, 1000);
});

window.addEventListener('tictactoe-tab-opened', () => {

    if (!initialized && window.socket) {
        initTicTacToe();
    } else if (initialized && window.socket) {
        window.socket.emit('tictactoe:get-state');
    }
});
