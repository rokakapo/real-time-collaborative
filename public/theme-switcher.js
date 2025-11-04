// Theme Switcher
const savedTheme = localStorage.getItem('theme') || 'dark';
document.body.setAttribute('data-theme', savedTheme);

function toggleTheme() {
    const currentTheme = document.body.getAttribute('data-theme');
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    document.body.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
}

// Add theme toggle button to status bar
document.addEventListener('DOMContentLoaded', () => {
    const statusRight = document.querySelector('.status-right');
    const themeBtn = document.createElement('button');
    themeBtn.id = 'theme-toggle';
    themeBtn.title = 'تبديل الوضع';
    themeBtn.innerHTML = '<i class="fas fa-moon"></i>';
    themeBtn.addEventListener('click', () => {
        toggleTheme();
        const theme = document.body.getAttribute('data-theme');
        themeBtn.innerHTML = theme === 'dark' ? '<i class="fas fa-moon"></i>' : '<i class="fas fa-sun"></i>';
    });
    
    if (savedTheme === 'light') {
        themeBtn.innerHTML = '<i class="fas fa-sun"></i>';
    }
    
    statusRight.insertBefore(themeBtn, statusRight.firstChild);
});
