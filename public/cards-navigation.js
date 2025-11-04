// التنقل بين البطاقات والميزات
document.addEventListener('DOMContentLoaded', () => {
    const cardsGrid = document.getElementById('cardsGrid');
    const featureCards = document.querySelectorAll('.feature-card');
    
    featureCards.forEach(card => {
        card.addEventListener('click', () => {
            const feature = card.dataset.feature;
            
            if (feature === 'games') {
                showGamesTab();
            } else if (feature === 'screenshare') {
                showScreenshareTab();
            } else {
                showFeature(feature);
            }
        });
    });
    
    // أزرار اختيار اللعبة
    document.querySelectorAll('.game-select-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const game = btn.dataset.game;
            showGame(game);
        });
    });
});

function showFeature(feature) {
    const cardsGrid = document.getElementById('cardsGrid');
    const targetTab = document.getElementById(`${feature}-tab`);
    const h1 = document.querySelector('h1');
    const description = document.querySelector('.platform-description');
    
    if (cardsGrid && targetTab) {
        cardsGrid.style.display = 'none';
        document.querySelectorAll('.tab-content').forEach(tab => {
            tab.classList.remove('active');
        });
        targetTab.classList.add('active');
        if (h1) h1.style.display = 'none';
        if (description) description.style.display = 'none';
        isInSubPage = true;
        
        // Update current tab for cursor tracking
        if (window.currentTab !== undefined) {
            window.currentTab = feature;
        }
        
        // Notify Excel iframe
        if (feature === 'excel') {
            const iframe = targetTab.querySelector('iframe');
            if (iframe && iframe.contentWindow) {
                iframe.contentWindow.postMessage({ type: 'excel-visible' }, '*');
            }
        }
    }
}

function showGamesTab() {
    const cardsGrid = document.getElementById('cardsGrid');
    const gamesTab = document.getElementById('games-tab');
    const h1 = document.querySelector('h1');
    const description = document.querySelector('.platform-description');
    
    if (cardsGrid && gamesTab) {
        cardsGrid.style.display = 'none';
        document.querySelectorAll('.tab-content').forEach(tab => {
            tab.classList.remove('active');
        });
        gamesTab.classList.add('active');
        if (h1) h1.style.display = 'none';
        if (description) description.style.display = 'none';
        isInSubPage = true;
        
        // Update current tab for cursor tracking
        if (window.currentTab !== undefined) {
            window.currentTab = 'games';
        }
    }
}

function showScreenshareTab() {
    const cardsGrid = document.getElementById('cardsGrid');
    const screenshareTab = document.getElementById('screenshare-tab');
    const h1 = document.querySelector('h1');
    const description = document.querySelector('.platform-description');
    
    if (cardsGrid && screenshareTab) {
        cardsGrid.style.display = 'none';
        document.querySelectorAll('.tab-content').forEach(tab => {
            tab.classList.remove('active');
        });
        screenshareTab.classList.add('active');
        if (h1) h1.style.display = 'none';
        if (description) description.style.display = 'none';
        isInSubPage = true;
        
        // Update current tab for cursor tracking
        if (window.currentTab !== undefined) {
            window.currentTab = 'screenshare';
        }
    }
}

function showGame(game) {
    document.querySelectorAll('.game-content').forEach(content => {
        content.style.display = 'none';
    });
    
    const gameContent = document.getElementById(`${game}-game`);
    if (gameContent) {
        gameContent.style.display = 'flex';
        
        // Trigger event for game initialization
        if (game === 'tictactoe') {
            window.dispatchEvent(new Event('tictactoe-tab-opened'));
        } else if (game === 'ludo') {
            window.dispatchEvent(new Event('ludo-tab-opened'));
        } else if (game === 'airhockey') {
            console.log('🏒 Opening Air Hockey game...');
            // Dispatch event to initialize
            window.dispatchEvent(new Event('airhockey-tab-opened'));
        }
    }
}

function showCardsGrid() {
    const cardsGrid = document.getElementById('cardsGrid');
    const h1 = document.querySelector('h1');
    const description = document.querySelector('.platform-description');
    
    if (cardsGrid) {
        // Notify Excel iframe before hiding
        const excelTab = document.getElementById('excel-tab');
        if (excelTab && excelTab.classList.contains('active')) {
            const iframe = excelTab.querySelector('iframe');
            if (iframe && iframe.contentWindow) {
                iframe.contentWindow.postMessage({ type: 'excel-hidden' }, '*');
            }
        }
        
        cardsGrid.style.display = 'grid';
        document.querySelectorAll('.tab-content').forEach(tab => {
            tab.classList.remove('active');
        });
        document.querySelectorAll('.game-content').forEach(content => {
            content.style.display = 'none';
        });
        if (h1) h1.style.display = 'block';
        if (description) description.style.display = 'block';
        isInSubPage = false;
        
        // Update current tab for cursor tracking
        if (window.currentTab !== undefined) {
            window.currentTab = 'cards';
        }
    }
}

// إضافة زر العودة لكل ميزة
document.addEventListener('DOMContentLoaded', () => {
    const features = ['todos', 'drawing', 'whiteboard', 'chat'];
    
    features.forEach(feature => {
        const tab = document.getElementById(`${feature}-tab`);
        if (tab && !tab.querySelector('.back-to-cards-btn')) {
            const backBtn = document.createElement('button');
            backBtn.className = 'back-to-cards-btn';
            backBtn.innerHTML = '<i class="fas fa-arrow-right"></i> العودة';
            backBtn.onclick = (e) => {
                e.preventDefault();
                showCardsGrid();
            };
            backBtn.style.marginBottom = '15px';
            backBtn.style.alignSelf = 'flex-start';
            tab.insertBefore(backBtn, tab.firstChild);
        }
    });
});

// منع زر الرجوع من الخروج للـ login
let isInSubPage = false;

window.addEventListener('popstate', (e) => {
    e.preventDefault();
    if (isInSubPage) {
        showCardsGrid();
        isInSubPage = false;
    }
    history.pushState(null, '', window.location.href);
});

history.pushState(null, '', window.location.href);
