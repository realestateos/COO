/**
 * Data Management and API Integration
 */

class COODataManager {
    constructor() {
        this.baseUrl = process.env.API_URL || 'http://localhost:3000/api';
        this.cache = new Map();
        this.cacheExpiry = 5 * 60 * 1000; // 5 minutes
    }
    
    // Generic API request with caching
    async request(endpoint, options = {}) {
        const cacheKey = `${endpoint}-${JSON.stringify(options)}`;
        const cached = this.cache.get(cacheKey);
        
        if (cached && Date.now() - cached.timestamp < this.cacheExpiry) {
            return cached.data;
        }
        
        try {
            const response = await fetch(`${this.baseUrl}${endpoint}`, {
                headers: {
                    'Content-Type': 'application/json',
                    ...options.headers
                },
                ...options
            });
            
            if (!response.ok) {
                throw new Error(`API error: ${response.status}`);
            }
            
            const data = await response.json();
            
            // Cache the response
            this.cache.set(cacheKey, {
                data,
                timestamp: Date.now()
            });
            
            return data;
        } catch (error) {
            console.error('API request failed:', error);
            // Return fallback data
            return this.getFallbackData(endpoint);
        }
    }
    
    // Get executive overview data
    async getExecutiveOverview() {
        return this.request('/dashboard/executive');
    }
    
    // Get ISA performance data
    async getISAPerformance(period = 'today') {
        return this.request(`/kpi/inside-sales?period=${period}`);
    }
    
    // Get pipeline data
    async getPipeline() {
        return this.request('/kpi/pipeline');
    }
    
    // Get marketing data
    async getMarketing(period = '30d') {
        return this.request(`/kpi/marketing?period=${period}`);
    }
    
    // Get finance data
    async getFinance(period = 'month') {
        return this.request(`/kpi/finance?period=${period}`);
    }
    
    // Get team data
    async getTeam() {
        return this.request('/kpi/team');
    }
    
    // Get active alerts
    async getAlerts() {
        return this.request('/alerts/active');
    }
    
    // Get forecast data
    async getForecast() {
        return this.request('/analytics/forecast');
    }
    
    // Get leaderboard data
    async getLeaderboard(type = 'isa') {
        return this.request(`/leaderboard/${type}`);
    }
    
    // Acknowledge alert
    async acknowledgeAlert(alertId) {
        return this.request(`/alerts/${alertId}/acknowledge`, {
            method: 'POST'
        });
    }
    
    // Export report
    async exportReport(format = 'xlsx', period = 'week') {
        const response = await fetch(`${this.baseUrl}/reports/export?format=${format}&period=${period}`);
        const blob = await response.blob();
        
        // Create download link
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `coo-report-${period}.${format}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
    }
    
    // Clear cache
    clearCache() {
        this.cache.clear();
    }
    
    // Fallback data for when API is unavailable
    getFallbackData(endpoint) {
        const fallbacks = {
            '/dashboard/executive': {
                score: 78,
                trend: +5.2,
                kpis: {
                    calls: 847,
                    appointments: 18,
                    pipeline: '$4.2M',
                    gci: '$127K',
                    leads: 67,
                    sla: '87%'
                },
                alerts: [
                    { severity: 'critical', title: 'SLA Breach', message: '5 leads outside response time' },
                    { severity: 'warning', title: 'Low Call Volume', message: '15% below target' }
                ]
            },
            '/kpi/pipeline': {
                totalPending: 23,
                totalValue: 4200000,
                avgDealSize: 182608,
                byStage: [
                    { stage: 'Lead', count: 100, conversion: 100 },
                    { stage: 'Contact', count: 25, conversion: 25 },
                    { stage: 'Appt Set', count: 12, conversion: 12 },
                    { stage: 'Appt Held', count: 8, conversion: 8 },
                    { stage: 'Signed', count: 5, conversion: 5 },
                    { stage: 'Pending', count: 4, conversion: 4 },
                    { stage: 'Closed', count: 3.8, conversion: 3.8 }
                ]
            },
            '/kpi/inside-sales': {
                scoreboard: [
                    { name: 'Mike Johnson', score: 92, calls: 145, appointments: 5 },
                    { name: 'Sarah Smith', score: 87, calls: 132, appointments: 4 },
                    { name: 'David Lee', score: 76, calls: 118, appointments: 3 },
                    { name: 'Jessica Wong', score: 68, calls: 98, appointments: 2 }
                ]
            }
        };
        
        for (const [key, value] of Object.entries(fallbacks)) {
            if (endpoint.includes(key)) {
                return value;
            }
        }
        
        return {};
    }
}

// Mock data generators for demo
const MockData = {
    generateTrends: (days = 7) => {
        const labels = [];
        const calls = [];
        const appointments = [];
        const scores = [];
        
        for (let i = 0; i < days; i++) {
            const date = new Date();
            date.setDate(date.getDate() - (days - i - 1));
            labels.push(date.toLocaleDateString('en-US', { weekday: 'short' }));
            
            calls.push(Math.floor(Math.random() * 50) + 80);
            appointments.push(Math.floor(Math.random() * 4) + 2);
            scores.push(Math.floor(Math.random() * 20) + 70);
        }
        
        return { labels, calls, appointments, scores };
    },
    
    generateISAScoreboard: () => {
        const names = ['Mike Johnson', 'Sarah Smith', 'David Lee', 'Jessica Wong', 'Chris Brown', 'Amy Chen'];
        return names.map((name, i) => ({
            id: `isa-${i + 1}`,
            name,
            score: Math.floor(Math.random() * 30) + 70,
            calls: Math.floor(Math.random() * 50) + 100,
            talkTime: (Math.random() * 3 + 4).toFixed(1),
            appointments: Math.floor(Math.random() * 5) + 2,
            conversionRate: Math.floor(Math.random() * 20) + 40
        })).sort((a, b) => b.score - a.score);
    },
    
    generateLeadSources: () => {
        return [
            { source: 'Zillow', leads: 234, cost: 45, conversion: 12 },
            { source: 'Realtor.com', leads: 187, cost: 52, conversion: 10 },
            { source: 'Google Ads', leads: 156, cost: 38, conversion: 8 },
            { source: 'Facebook', leads: 134, cost: 28, conversion: 6 },
            { source: 'Referrals', leads: 98, cost: 0, conversion: 25 },
            { source: 'Website', leads: 87, cost: 15, conversion: 9 }
        ];
    },
    
    generatePipeline: () => {
        return {
            stages: [
                { name: 'New Leads', count: 156, value: 0 },
                { name: 'Contacted', count: 89, value: 0 },
                { name: 'Appt Scheduled', count: 45, value: 0 },
                { name: 'Appt Completed', count: 32, value: 0 },
                { name: 'Signed', count: 18, value: 3240000 },
                { name: 'Pending', count: 12, value: 2160000 },
                { name: 'Closed', count: 8, value: 1440000 }
            ]
        };
    },
    
    generateAlerts: () => {
        const types = [
            { severity: 'critical', title: 'SLA Breach', message: '5 leads outside response time' },
            { severity: 'warning', title: 'Low Call Volume', message: '15% below daily target' },
            { severity: 'warning', title: 'Appointment No-Show', message: 'Mike Johnson - 2:00 PM' },
            { severity: 'info', title: 'High-Value Lead', message: 'New $1.2M lead from Zillow' },
            { severity: 'info', title: 'Deal Closed', message: '123 Main St - $485,000' }
        ];
        
        return types.map((alert, i) => ({
            ...alert,
            id: `alert-${i}`,
            time: `${Math.floor(Math.random() * 60) + 1} minutes ago`
        }));
    }
};

// Export for use
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { COODataManager, MockData };
}
