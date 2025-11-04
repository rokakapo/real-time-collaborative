// Snake Animation Background
window.addEventListener('DOMContentLoaded', () => {
    const canvas = document.createElement('canvas');
    canvas.style.position = 'fixed';
    canvas.style.top = '0';
    canvas.style.left = '0';
    canvas.style.width = '100vw';
    canvas.style.height = '100vh';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '0';
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    document.body.insertBefore(canvas, document.body.firstChild);

    const ctx = canvas.getContext('2d');
    
    const snakes = [
        { trail: [], x: Math.random() * canvas.width, y: Math.random() * canvas.height, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, color: 'rgba(102, 126, 234, 0.01)' },
        { trail: [], x: Math.random() * canvas.width, y: Math.random() * canvas.height, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, color: 'rgba(118, 75, 162, 0.01)' },
        { trail: [], x: Math.random() * canvas.width, y: Math.random() * canvas.height, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, color: 'rgba(78, 205, 196, 0.01)' },
        { trail: [], x: Math.random() * canvas.width, y: Math.random() * canvas.height, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3, color: 'rgba(255, 107, 107, 0.01)' }
    ];
    const maxTrail = 50;

    function animate() {
        const theme = document.body.getAttribute('data-theme');
        ctx.fillStyle = theme === 'light' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.1)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        snakes.forEach(snake => {
            snake.x += snake.vx;
            snake.y += snake.vy;

            if (snake.x < 0 || snake.x > canvas.width) snake.vx *= -1;
            if (snake.y < 0 || snake.y > canvas.height) snake.vy *= -1;

            if (Math.random() < 0.05) {
                snake.vx += (Math.random() - 0.5) * 0.5;
                snake.vy += (Math.random() - 0.5) * 0.5;
            }

            if (window.checkBubbleCollision) {
                window.checkBubbleCollision(snake.x, snake.y);
            }

            snake.trail.push({ x: snake.x, y: snake.y });
            if (snake.trail.length > maxTrail) snake.trail.shift();

            ctx.strokeStyle = snake.color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            snake.trail.forEach((point, i) => {
                if (i === 0) ctx.moveTo(point.x, point.y);
                else ctx.lineTo(point.x, point.y);
            });
            ctx.stroke();
        });

        requestAnimationFrame(animate);
    }

    animate();

    window.addEventListener('resize', () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    });
});
