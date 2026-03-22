/**
 * Command Center Dashboard JavaScript
 * Main application logic
 */

class COOCommandCenter {
    constructor() {
        this.currentPage = 'executive';
        this.charts = {};
        this.refreshInterval = null;
        
        this.init();
    }
    
    init() {
        this.setupNavigation();
        this.setupEventListeners();
        this.initializeCharts();
        this.startAutoRefresh();
        this.loadInitialData();
    }
    
    setupNavigation() {
        const menuItems = document.querySelectorAll('.menu-item');
        
        menuItems.forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const page = item.dataset.page;
                if (page) {
                    this.navigateToPage(page);
                }
            });
        });
    }
    
    navigateToPage(page) {
        // Update active menu item
        document.querySelectorAll('.menu-item').forEach(item => {
            item.classList.remove('active');
            if (item.dataset.page === page) {
                item.classList.add('active');
            }
        });
        
        // Update page content
        document.querySelectorAll('.page').forEach(p => {
            p.classList.remove('active');
        });
        
        const targetPage = document.getElementById(`page-${page}`);
        if (targetPage) {
            targetPage.classList.add('active');
        } else {
            // Load page dynamically if not exists
            this.loadPage(page);
        }
        
        this.currentPage = page;
        
        // Update charts for the new page
        setTimeout(() => {
            this.updateChartsForPage(page);
        }, 100);
    }
    
    loadPage(page) {
        // This would dynamically load page HTML
        // For now, we'll show the executive page with updated content
        console.log(`Loading page: ${page}`);
    }
    
    setupEventListeners() {
        // Refresh button
        document.getElementById('refresh-btn')?.addEventListener('click', () => {
            this.refreshData();
        });
        
        // Export button
        document.getElementById('export-btn')?.addEventListener('click', () => {
            this.exportReport();
        });
        
        // Chart filters
        document.querySelectorAll('.chart-filter').forEach(filter => {
            filter.addEventListener('click', (e) => {
                const parent = e.target.closest('.chart-actions');
                parent.querySelectorAll('.chart-filter').forEach(f => f.classList.remove('active'));
                e.target.classList.add('active');
                this.updateTrendsChart(e.target.textContent);
            });
        });
        
        // Acknowledge buttons
        document.querySelectorAll('.btn-acknowledge').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const alertItem = e.target.closest('.alert-item');
                this.acknowledgeAlert(alertItem);
            });
        });
    }
    
    initializeCharts() {
        // Trends Chart
        const trendsCtx = document.getElementById('trends-chart');
        if (trendsCtx) {
            this.charts.trends = new Chart(trendsCtx, {
                type: 'line',
                data: this.getTrendsData('7 Days'),
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            position: 'top',
                            labels: {
                                color: '#94a3b8',
                                usePointStyle: true,
                                padding: 20
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: {
                                color: '#334155',
                                drawBorder: false
                            },
                            ticks: {
                                color: '#94a3b8'
                            }
                        },
                        y: {
                            grid: {
                                color: '#334155',
                                drawBorder: false
                            },
                            ticks: {
                                color: '#94a3b8'
                            }
                        }
                    }
                }
            });
        }
        
        // Funnel Chart
        const funnelCtx = document.getElementById('funnel-chart');
        if (funnelCtx) {
            this.charts.funnel = new Chart(funnelCtx, {
                type: 'bar',
                data: {
                    labels: ['Leads', 'Contact', 'Appt Set', 'Appt Held', 'Signed', 'Pending', 'Closed'],
                    datasets: [{
                        label: 'Conversion Funnel',
                        data: [100, 25, 12, 8, 5, 4, 3.8],
                        backgroundColor: [
                            '#6366f1',
                            '#8b5cf6',
                            '#a78bfa',
                            '#c4b5fd',
                            '#ddd6fe',
                            '#ede9fe',
                            '#f5f3ff'
                        ],
                        borderRadius: 6
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    indexAxis: 'y',
                    plugins: {
                        legend: {
                            display: false
                        }
                    },
                    scales: {
                        x: {
                            grid: {
                                color: '#334155',
                                drawBorder: false
                            },
                            ticks: {
                                color: '#94a3b8'
                            }
                        },
                        y: {
                            grid: {
                                display: false
                            },
                            ticks: {
                                color: '#94a3b8'
                            }
                        }
                    }
                }
            });
        }
    }
    
    getTrendsData(period) {
        const labels = period === '7 Days' 
            ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
            : period === '30 Days'
            ? Array.from({length: 30}, (_, i) => `${i + 1}`)
            : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        
        return {
            labels: labels,
            datasets: [
                {
                    label: 'Calls',
                    data: labels.map(() => Math.floor(Math.random() * 100) + 80),
                    borderColor: '#6366f1',
                    backgroundColor: 'rgba(99, 102, 241, 0.1)',
                    fill: true,
                    tension: 0.4
                },
                {
                    label: 'Appointments',
                    data: labels.map(() => Math.floor(Math.random() * 5) + 2),
                    borderColor: '#10b981',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    fill: true,
                    tension: 0.4
                },
                {
                    label: 'Score',
                    data: labels.map(() => Math.floor(Math.random() * 20) + 70),
                    borderColor: '#f59e0b',
                    backgroundColor: 'rgba(245, 158, 11, 0.1)',
                    fill: true,
                    tension: 0.4,
                    yAxisID: 'y1'
                }
            ]
        };
    }
    
    updateTrendsChart(period) {
        if (this.charts.trends) {
            this.charts.trends.data = this.getTrendsData(period);
            this.charts.trends.update();
        }
    }
    
    updateChartsForPage(page) {
        // Update charts based on current page
        console.log(`Updating charts for ${page}`);
    }
    
    loadInitialData() {
        // Load initial KPI data
        this.updateKPIs();
        this.updateAlerts();
    }
    
    updateKPIs() {
        // In production, this would fetch from API
        const kpis = {
            calls: Math.floor(Math.random() * 200) + 800,
            appointments: Math.floor(Math.random() * 10) + 15,
            pipeline: '$' + (Math.floor(Math.random() * 1000) + 4000) / 10 + 'M',
            gci: '$' + (Math.floor(Math.random() * 50) + 100) + 'K',
            leads: Math.floor(Math.random() * 20) + 60,
            sla: Math.floor(Math.random() * 15) + 80 + '%'
        };
        
        Object.entries(kpis).forEach(([key, value]) => {
            const el = document.getElementById(`kpi-${key}`);
            if (el) el.textContent = value;
        });
    }
    
    updateAlerts() {
        // Update alert count badge
        const badge = document.getElementById('alert-count');
        if (badge) {
            badge.textContent = Math.floor(Math.random() * 5) + 1;
        }
    }
    
    async refreshData() {
        const btn = document.getElementById('refresh-btn');
        btn.classList.add('spinning');
        
        // Simulate data refresh
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        this.updateKPIs();
        this.updateAlerts();
        this.updateLastUpdated();
        
        btn.classList.remove('spinning');
    }
    
    updateLastUpdated() {
        const el = document.getElementById('last-updated');
        if (el) {
            el.textContent = new Date().toLocaleTimeString();
        }
    }
    
    acknowledgeAlert(alertItem) {
        alertItem.style.opacity = '0.5';
        alertItem.style.transform = 'translateX(20px)';
        
        setTimeout(() => {
            alertItem.remove();
            this.updateAlertCount();
        }, 300);
    }
    
    updateAlertCount() {
        const badge = document.getElementById('alert-count');
        const currentCount = parseInt(badge.textContent);
        badge.textContent = Math.max(0, currentCount - 1);
    }
    
    exportReport() {
        // Simulate report export
        const btn = document.getElementById('export-btn');
        const originalText = btn.innerHTML;
        
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Exporting...';
        
        setTimeout(() => {
            btn.innerHTML = '<i class="fas fa-check"></i> Exported!';
            
            setTimeout(() => {
                btn.innerHTML = originalText;
            }, 2000);
        }, 1500);
    }
    
    startAutoRefresh() {
        // Refresh every 5 minutes
        this.refreshInterval = setInterval(() => {
            this.refreshData();
        }, 5 * 60 * 1000);
    }
    
    stopAutoRefresh() {
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
        }
    }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    window.cooDashboard = new COOCommandCenter();
});

// Add spinning animation for refresh button
const style = document.createElement('style');
style.textContent = `
    @keyframes spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
    }
    .spinning i {
        animation: spin 1s linear infinite;
    }
`;
document.head.appendChild(style);
