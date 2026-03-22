/**
 * Chart Configuration and Helpers
 */

const ChartColors = {
    primary: '#6366f1',
    secondary: '#8b5cf6',
    success: '#10b981',
    warning: '#f59e0b',
    danger: '#ef4444',
    info: '#06b6d4',
    
    primaryAlpha: (alpha) => `rgba(99, 102, 241, ${alpha})`,
    successAlpha: (alpha) => `rgba(16, 185, 129, ${alpha})`,
    warningAlpha: (alpha) => `rgba(245, 158, 11, ${alpha})`,
    dangerAlpha: (alpha) => `rgba(239, 68, 68, ${alpha})`,
    
    gradient: (ctx, color1, color2) => {
        const gradient = ctx.createLinearGradient(0, 0, 0, 300);
        gradient.addColorStop(0, color1);
        gradient.addColorStop(1, color2);
        return gradient;
    }
};

const CommonChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: {
            labels: {
                color: '#94a3b8',
                font: {
                    family: 'Inter, sans-serif',
                    size: 12
                },
                usePointStyle: true,
                padding: 20
            }
        },
        tooltip: {
            backgroundColor: '#1e293b',
            titleColor: '#f1f5f9',
            bodyColor: '#94a3b8',
            borderColor: '#334155',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 8,
            displayColors: true
        }
    },
    scales: {
        x: {
            grid: {
                color: '#334155',
                drawBorder: false
            },
            ticks: {
                color: '#94a3b8',
                font: {
                    family: 'Inter, sans-serif',
                    size: 11
                }
            }
        },
        y: {
            grid: {
                color: '#334155',
                drawBorder: false
            },
            ticks: {
                color: '#94a3b8',
                font: {
                    family: 'Inter, sans-serif',
                    size: 11
                }
            }
        }
    }
};

// Chart helper functions
const ChartHelpers = {
    // Create a sparkline chart
    createSparkline: (ctx, data, color) => {
        return new Chart(ctx, {
            type: 'line',
            data: {
                labels: data.map((_, i) => i),
                datasets: [{
                    data: data,
                    borderColor: color,
                    backgroundColor: color + '20',
                    fill: true,
                    tension: 0.4,
                    pointRadius: 0,
                    borderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: { enabled: false }
                },
                scales: {
                    x: { display: false },
                    y: { display: false }
                }
            }
        });
    },
    
    // Create a gauge chart
    createGauge: (ctx, value, max, color) => {
        return new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: ['Value', 'Remaining'],
                datasets: [{
                    data: [value, max - value],
                    backgroundColor: [color, '#334155'],
                    borderWidth: 0,
                    cutout: '75%'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                rotation: -90,
                circumference: 180,
                plugins: {
                    legend: { display: false },
                    tooltip: { enabled: false }
                }
            }
        });
    },
    
    // Create a horizontal bar chart
    createHorizontalBar: (ctx, labels, data, colors) => {
        return new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    backgroundColor: colors,
                    borderRadius: 6
                }]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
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
                        grid: { display: false },
                        ticks: {
                            color: '#94a3b8'
                        }
                    }
                }
            }
        });
    },
    
    // Create a pie/donut chart
    createDonut: (ctx, labels, data, colors) => {
        return new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    backgroundColor: colors,
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '60%',
                plugins: {
                    legend: {
                        position: 'right',
                        labels: {
                            color: '#94a3b8',
                            usePointStyle: true,
                            padding: 15
                        }
                    }
                }
            }
        });
    }
};

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ChartColors, CommonChartOptions, ChartHelpers };
}
