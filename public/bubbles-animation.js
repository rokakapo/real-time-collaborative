// Bubbles Animation
const style = document.createElement('style');
style.textContent = `
    @keyframes bubbleRise {
        0% {
            transform: translateY(0) scale(1);
            opacity: 1;
        }
        40% {
            opacity: 0.6;
        }
        70% {
            opacity: 0.2;
        }
        100% {
            transform: translateY(-100vh) scale(0.5);
            opacity: 0;
        }
    }
    @keyframes bubblePop {
        0% {
            transform: scale(1);
            opacity: 1;
        }
        100% {
            transform: scale(0);
            opacity: 0;
        }
    }
`;
document.head.appendChild(style);

const container = document.createElement('div');
container.style.position = 'fixed';
container.style.bottom = '0';
container.style.left = '0';
container.style.width = '100%';
container.style.height = '100vh';
container.style.pointerEvents = 'none';
container.style.zIndex = '1';
container.style.overflow = 'hidden';
document.body.appendChild(container);

window.bubbles = [];

function createBubble() {
    const bubble = document.createElement('div');
    const size = Math.random() * 20 + 10;
    const left = Math.random() * 100;
    const duration = Math.random() * 3 + 4;
    
    bubble.style.position = 'absolute';
    bubble.style.bottom = '0';
    bubble.style.left = left + '%';
    bubble.style.width = size + 'px';
    bubble.style.height = size + 'px';
    bubble.style.borderRadius = '50%';
    bubble.style.background = 'radial-gradient(circle at 30% 30%, rgba(255, 255, 255, 0.8), rgba(102, 126, 234, 0.3))';
    bubble.style.boxShadow = 'inset 0 0 10px rgba(255, 255, 255, 0.5), 0 0 10px rgba(102, 126, 234, 0.3)';
    bubble.style.animation = `bubbleRise ${duration}s ease-in forwards`;
    
    container.appendChild(bubble);
    
    const bubbleData = {
        element: bubble,
        x: (left / 100) * window.innerWidth + (size / 2),
        y: window.innerHeight,
        size: size,
        duration: duration,
        startTime: Date.now()
    };
    
    window.bubbles.push(bubbleData);
    
    setTimeout(() => {
        bubble.remove();
        window.bubbles = window.bubbles.filter(b => b.element !== bubble);
    }, duration * 1000);
}

function createParticles(x, y, size) {
    const count = Math.floor(size / 3);
    for (let i = 0; i < count; i++) {
        const particle = document.createElement('div');
        const pSize = Math.random() * 5 + 2;
        const angle = (Math.PI * 2 * i) / count;
        const distance = size;
        
        particle.style.position = 'absolute';
        particle.style.left = x + 'px';
        particle.style.bottom = (window.innerHeight - y) + 'px';
        particle.style.width = pSize + 'px';
        particle.style.height = pSize + 'px';
        particle.style.borderRadius = '50%';
        particle.style.background = 'radial-gradient(circle at 30% 30%, rgba(255, 255, 255, 0.9), rgba(102, 126, 234, 0.5))';
        particle.style.animation = 'bubblePop 0.5s ease-out forwards';
        particle.style.transform = `translate(${Math.cos(angle) * distance}px, ${Math.sin(angle) * distance}px)`;
        
        container.appendChild(particle);
        
        setTimeout(() => particle.remove(), 500);
    }
}

window.checkBubbleCollision = function(snakeX, snakeY) {
    for (let i = window.bubbles.length - 1; i >= 0; i--) {
        const bubble = window.bubbles[i];
        const elapsed = (Date.now() - bubble.startTime) / 1000;
        const progress = Math.min(elapsed / bubble.duration, 1);
        const currentY = window.innerHeight - (progress * window.innerHeight * 1.5);
        
        const dx = snakeX - bubble.x;
        const dy = snakeY - currentY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        const collisionRadius = (bubble.size / 2) + 8;
        
        if (distance < collisionRadius) {
            bubble.element.style.animation = 'none';
            bubble.element.remove();
            window.bubbles.splice(i, 1);
            createParticles(bubble.x, currentY, bubble.size);
            break;
        }
    }
};

setInterval(createBubble, 300);
