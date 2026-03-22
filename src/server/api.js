/**
 * Leaderboard API
 * REST endpoints for TV displays and dashboards
 */

const express = require('express');
const LoftyAPI = require('../api/lofty');
const InsideSalesKPI = require('../kpi/inside-sales');
const ConversionKPI = require('../kpi/conversion');
const { log } = require('../utils/calculations');

class LeaderboardAPI {
  constructor(port = process.env.API_PORT || 3002) {
    this.app = express();
    this.port = port;
    this.api = new LoftyAPI();
    this.isaKPI = new InsideSalesKPI(this.api);
    this.conversionKPI = new ConversionKPI(this.api);
    
    this.setupMiddleware();
    this.setupRoutes();
  }

  /**
   * Configure middleware
   */
  setupMiddleware() {
    // CORS for TV displays
    this.app.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      next();
    });

    // JSON parsing
    this.app.use(express.json());

    // Request logging
    this.app.use((req, res, next) => {
      log(`${req.method} ${req.path}`, 'debug');
      next();
    });

    // Simple API key auth
    this.app.use((req, res, next) => {
      const apiKey = req.headers.authorization?.replace('Bearer ', '');
      const validKey = process.env.API_KEY;
      
      if (validKey && apiKey !== validKey) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      
      next();
    });
  }

  /**
   * Configure routes
   */
  setupRoutes() {
    // Health check
    this.app.get('/api/health', (req, res) => {
      res.json({ 
        status: 'healthy', 
        timestamp: new Date().toISOString(),
        version: '1.0.0'
      });
    });

    // ISA Leaderboard
    this.app.get('/api/leaderboard/isa', async (req, res) => {
      try {
        const { period = 'week', limit = 10 } = req.query;
        
        let startDate, endDate;
        
        switch (period) {
          case 'today':
            startDate = endDate = new Date().toISOString().split('T')[0];
            break;
          case 'week':
            const weekStart = new Date();
            weekStart.setDate(weekStart.getDate() - weekStart.getDay());
            startDate = weekStart.toISOString().split('T')[0];
            endDate = new Date().toISOString().split('T')[0];
            break;
          case 'month':
            const monthStart = new Date();
            monthStart.setDate(1);
            startDate = monthStart.toISOString().split('T')[0];
            endDate = new Date().toISOString().split('T')[0];
            break;
          default:
            startDate = endDate = new Date().toISOString().split('T')[0];
        }

        const scoreboard = await this.isaKPI.getISAScoreboard(startDate, endDate);
        
        const leaderboard = scoreboard.slice(0, parseInt(limit)).map((isa, index) => ({
          rank: index + 1,
          name: isa.name,
          score: isa.score,
          calls: isa.metrics.calls.total,
          talkTime: isa.metrics.calls.talkTimeHours,
          appointments: isa.metrics.appointments.set,
          showRate: isa.metrics.appointments.showRate,
          conversionRate: isa.metrics.appointments.conversionRate,
          trend: index < 3 ? 'up' : 'stable'
        }));

        res.json({
          period,
          generatedAt: new Date().toISOString(),
          total: scoreboard.length,
          leaderboard
        });
      } catch (error) {
        log(`ISA leaderboard error: ${error.message}`, 'error');
        res.status(500).json({ error: 'Failed to fetch leaderboard' });
      }
    });

    // Team Leaderboard
    this.app.get('/api/leaderboard/team', async (req, res) => {
      try {
        const today = new Date().toISOString().split('T')[0];
        const weekStart = new Date();
        weekStart.setDate(weekStart.getDate() - weekStart.getDay());
        
        const [isaMetrics, pipeline, funnel] = await Promise.all([
          this.isaKPI.getISAPerformance(weekStart.toISOString().split('T')[0], today),
          this.conversionKPI.getPendingPipeline(),
          this.conversionKPI.getPipelineMetrics(
            new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            today
          )
        ]);

        const stats = {
          generatedAt: new Date().toISOString(),
          today: {
            calls: isaMetrics.calls.total,
            appointments: isaMetrics.appointments.set,
            showRate: isaMetrics.appointments.showRate
          },
          week: {
            calls: isaMetrics.calls.total,
            appointments: isaMetrics.appointments.set
          },
          pipeline: {
            pending: pipeline.totalPending,
            value: parseInt(pipeline.totalValue),
            avgDealSize: parseInt(pipeline.avgDealSize)
          },
          conversion: {
            leadToContact: funnel.funnel.contact.conversion,
            contactToAppointment: funnel.funnel.appointmentSet.conversion,
            appointmentToSigned: funnel.funnel.signed.conversion,
            overall: funnel.funnel.overall.leadToClose
          }
        };

        res.json(stats);
      } catch (error) {
        log(`Team leaderboard error: ${error.message}`, 'error');
        res.status(500).json({ error: 'Failed to fetch team stats' });
      }
    });

    // Real-time stats for TV display
    this.app.get('/api/leaderboard/realtime', async (req, res) => {
      try {
        const today = new Date().toISOString().split('T')[0];
        
        // Get today's metrics
        const [isaMetrics, scoreboard] = await Promise.all([
          this.isaKPI.getISAPerformance(today, today),
          this.isaKPI.getISAScoreboard(today, today)
        ]);

        // Format for TV display
        const display = {
          timestamp: new Date().toISOString(),
          refreshInterval: 30, // seconds
          theme: req.query.theme || 'dark',
          layout: {
            header: {
              title: 'ISA Performance Dashboard',
              date: new Date().toLocaleDateString()
            },
            metrics: [
              { label: 'Calls Today', value: isaMetrics.calls.total, target: isaMetrics.calls.target },
              { label: 'Appointments', value: isaMetrics.appointments.set, target: isaMetrics.appointments.target },
              { label: 'Show Rate', value: `${isaMetrics.appointments.showRate}%`, target: '70%' }
            ],
            leaderboard: scoreboard.slice(0, 5).map((isa, i) => ({
              position: i + 1,
              name: isa.name.split(' ')[0], // First name only
              score: isa.score,
              calls: isa.metrics.calls.total,
              appointments: isa.metrics.appointments.set
            }))
          }
        };

        res.json(display);
      } catch (error) {
        log(`Realtime stats error: ${error.message}`, 'error');
        res.status(500).json({ error: 'Failed to fetch realtime stats' });
      }
    });

    // Goals vs Actual
    this.app.get('/api/leaderboard/goals', async (req, res) => {
      try {
        const today = new Date().toISOString().split('T')[0];
        const weekStart = new Date();
        weekStart.setDate(weekStart.getDate() - weekStart.getDay());
        
        const metrics = await this.isaKPI.getISAPerformance(weekStart.toISOString().split('T')[0], today);

        const goals = {
          generatedAt: new Date().toISOString(),
          daily: {
            calls: { actual: metrics.calls.total, target: 100, percent: Math.round((metrics.calls.total / 100) * 100) },
            talkTime: { actual: metrics.calls.talkTimeDaily, target: 6, percent: Math.round((metrics.calls.talkTimeDaily / 6) * 100) },
            appointments: { actual: metrics.appointments.set, target: 3, percent: Math.round((metrics.appointments.set / 3) * 100) }
          },
          weekly: {
            calls: { actual: metrics.calls.total, target: 500, percent: Math.round((metrics.calls.total / 500) * 100) },
            appointments: { actual: metrics.appointments.set, target: 15, percent: Math.round((metrics.appointments.set / 15) * 100) }
          }
        };

        res.json(goals);
      } catch (error) {
        log(`Goals error: ${error.message}`, 'error');
        res.status(500).json({ error: 'Failed to fetch goals' });
      }
    });

    // Historical data for charts
    this.app.get('/api/leaderboard/history', async (req, res) => {
      try {
        const { days = 7 } = req.query;
        const Storage = require('../utils/storage');
        const storage = new Storage();
        
        const snapshots = storage.getSnapshots('kpi_inside_sales', parseInt(days));
        
        const history = snapshots.map(s => ({
          date: s.timestamp,
          calls: s.data.calls?.total || 0,
          appointments: s.data.appointments?.set || 0,
          score: s.data.performance ? this.calculateDayScore(s.data) : 0
        }));

        res.json({
          days: parseInt(days),
          dataPoints: history.length,
          history
        });
      } catch (error) {
        log(`History error: ${error.message}`, 'error');
        res.status(500).json({ error: 'Failed to fetch history' });
      }
    });

    // 404 handler
    this.app.use((req, res) => {
      res.status(404).json({ error: 'Not found' });
    });

    // Error handler
    this.app.use((err, req, res, next) => {
      log(`API error: ${err.message}`, 'error');
      res.status(500).json({ error: 'Internal server error' });
    });
  }

  /**
   * Calculate daily score
   */
  calculateDayScore(metrics) {
    let score = 0;
    const calls = metrics.calls?.total || 0;
    const appts = metrics.appointments?.set || 0;
    const showRate = parseFloat(metrics.appointments?.showRate || 0);
    
    score += Math.min(calls / 100, 1) * 30;
    score += Math.min(appts / 3, 1) * 40;
    score += Math.min(showRate / 70, 1) * 30;
    
    return Math.round(score);
  }

  /**
   * Start the API server
   */
  start() {
    return new Promise((resolve) => {
      this.server = this.app.listen(this.port, () => {
        log(`Leaderboard API listening on port ${this.port}`, 'info');
        resolve(this.server);
      });
    });
  }

  /**
   * Stop the server
   */
  stop() {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          log('Leaderboard API stopped', 'info');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }
}

module.exports = LeaderboardAPI;

// Run if called directly
if (require.main === module) {
  const api = new LeaderboardAPI();
  api.start().catch(err => {
    console.error('Failed to start API:', err);
    process.exit(1);
  });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    await api.stop();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    await api.stop();
    process.exit(0);
  });
}
