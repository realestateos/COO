/**
 * Main Server Entry Point
 * Combines webhook server, API server, and background tasks
 */

require('dotenv').config();

const WebhookServer = require('./webhook');
const LeaderboardAPI = require('./api');
const AlertRouter = require('../notifications/alert-router');
const SlackIntegration = require('../integrations/slack');
const ForecastingModule = require('../analytics/forecast');
const BurnoutDetection = require('../analytics/wellness');
const MobileScorecard = require('../mobile/scorecard');
const { log } = require('../utils/calculations');

class COOServer {
  constructor() {
    this.webhookServer = null;
    this.apiServer = null;
    this.alertRouter = new AlertRouter();
    this.slack = new SlackIntegration();
    this.forecast = new ForecastingModule();
    this.wellness = new BurnoutDetection();
    this.scorecard = new MobileScorecard();
    
    this.isRunning = false;
    this.scheduledTasks = new Map();
  }

  /**
   * Start all services
   */
  async start() {
    try {
      log('Starting COO Server...', 'info');

      // Start webhook server
      if (process.env.ENABLE_WEBHOOK_SERVER !== 'false') {
        this.webhookServer = new WebhookServer(process.env.WEBHOOK_PORT || 3001);
        await this.webhookServer.start();
      }

      // Start API server
      if (process.env.ENABLE_API_SERVER !== 'false') {
        this.apiServer = new LeaderboardAPI(process.env.API_PORT || 3002);
        await this.apiServer.start();
      }

      // Schedule background tasks
      this.scheduleTasks();

      this.isRunning = true;
      log('COO Server started successfully', 'info');

      // Send startup notification
      await this.alertRouter.routeAlert({
        id: `server-start-${Date.now()}`,
        severity: 'info',
        category: 'system',
        title: 'COO Server Started',
        message: 'All services are now running',
        timestamp: new Date().toISOString()
      });

    } catch (error) {
      log(`Failed to start server: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Stop all services
   */
  async stop() {
    log('Stopping COO Server...', 'info');

    // Stop scheduled tasks
    this.scheduledTasks.forEach((task, name) => {
      clearInterval(task);
      log(`Stopped scheduled task: ${name}`, 'debug');
    });
    this.scheduledTasks.clear();

    // Stop servers
    if (this.webhookServer) {
      await this.webhookServer.stop();
    }

    if (this.apiServer) {
      await this.apiServer.stop();
    }

    this.isRunning = false;
    log('COO Server stopped', 'info');
  }

  /**
   * Schedule background tasks
   */
  scheduleTasks() {
    // Daily brief - 8:00 AM
    if (process.env.ENABLE_DAILY_BRIEF !== 'false') {
      this.scheduleTask('daily-brief', this.runDailyBrief.bind(this), this.getMsUntil(8, 0));
    }

    // Wellness check - every 4 hours
    if (process.env.ENABLE_WELLNESS_CHECK !== 'false') {
      this.scheduleTask('wellness-check', this.runWellnessCheck.bind(this), 4 * 60 * 60 * 1000);
    }

    // Forecast update - every 6 hours
    if (process.env.ENABLE_FORECASTING !== 'false') {
      this.scheduleTask('forecast-update', this.runForecastUpdate.bind(this), 6 * 60 * 60 * 1000);
    }

    // Scorecard generation - hourly
    if (process.env.ENABLE_SCORECARDS !== 'false') {
      this.scheduleTask('scorecard-update', this.runScorecardUpdate.bind(this), 60 * 60 * 1000);
    }

    // Health check - every 5 minutes
    this.scheduleTask('health-check', this.runHealthCheck.bind(this), 5 * 60 * 1000);
  }

  /**
   * Schedule a recurring task
   */
  scheduleTask(name, fn, intervalOrDelay) {
    const run = async () => {
      try {
        await fn();
      } catch (error) {
        log(`Scheduled task ${name} failed: ${error.message}`, 'error');
      }
    };

    // If intervalOrDelay > 24 hours, treat as delay for first run, then use 24 hours
    if (intervalOrDelay > 24 * 60 * 60 * 1000) {
      const firstRun = setTimeout(() => {
        run();
        // Then schedule daily
        const recurring = setInterval(run, 24 * 60 * 60 * 1000);
        this.scheduledTasks.set(name, recurring);
      }, intervalOrDelay - Date.now());
      
      this.scheduledTasks.set(`${name}-first`, firstRun);
    } else {
      // Regular interval
      const task = setInterval(run, intervalOrDelay);
      this.scheduledTasks.set(name, task);
      // Run immediately
      run();
    }

    log(`Scheduled task: ${name}`, 'debug');
  }

  /**
   * Get milliseconds until specific time
   */
  getMsUntil(hour, minute) {
    const now = new Date();
    const target = new Date();
    target.setHours(hour, minute, 0, 0);
    
    if (target <= now) {
      target.setDate(target.getDate() + 1);
    }
    
    return target.getTime();
  }

  /**
   * Run daily brief
   */
  async runDailyBrief() {
    log('Running daily brief...', 'info');
    
    try {
      const DailyBrief = require('../reports/daily-brief');
      const brief = new DailyBrief();
      const report = await brief.generate();
      
      // Post to Slack
      await this.slack.postDailyBrief({
        date: new Date().toLocaleDateString(),
        metrics: report.metrics,
        alerts: report.alerts,
        priorities: report.priorities
      });

      log('Daily brief completed', 'info');
    } catch (error) {
      log(`Daily brief failed: ${error.message}`, 'error');
    }
  }

  /**
   * Run wellness check
   */
  async runWellnessCheck() {
    log('Running wellness check...', 'info');
    
    try {
      const results = await this.wellness.analyzeAllISAs();
      
      // Alert on at-risk ISAs
      for (const atRisk of results.atRisk) {
        await this.alertRouter.routeAlert({
          id: `wellness-${atRisk.isaId}-${Date.now()}`,
          severity: 'warning',
          category: 'wellness',
          title: `Burnout Risk: ${atRisk.isaName}`,
          message: `Wellness score: ${atRisk.wellnessScore}/100`,
          data: { indicators: atRisk.indicators },
          timestamp: new Date().toISOString(),
          action: 'Schedule coaching session'
        });
      }

      log(`Wellness check completed: ${results.totalAnalyzed} ISAs analyzed`, 'info');
    } catch (error) {
      log(`Wellness check failed: ${error.message}`, 'error');
    }
  }

  /**
   * Run forecast update
   */
  async runForecastUpdate() {
    log('Running forecast update...', 'info');
    
    try {
      await this.forecast.generateForecast();
      log('Forecast update completed', 'info');
    } catch (error) {
      log(`Forecast update failed: ${error.message}`, 'error');
    }
  }

  /**
   * Run scorecard update
   */
  async runScorecardUpdate() {
    log('Running scorecard update...', 'info');
    
    try {
      const scorecards = await this.scorecard.generateAllScorecards('today');
      
      // Generate HTML for each scorecard
      for (const scorecard of scorecards) {
        this.scorecard.saveScorecardHTML(scorecard);
      }

      log(`Scorecard update completed: ${scorecards.length} scorecards generated`, 'info');
    } catch (error) {
      log(`Scorecard update failed: ${error.message}`, 'error');
    }
  }

  /**
   * Run health check
   */
  async runHealthCheck() {
    const health = {
      timestamp: new Date().toISOString(),
      status: 'healthy',
      services: {
        webhook: !!this.webhookServer,
        api: !!this.apiServer
      },
      scheduledTasks: this.scheduledTasks.size,
      uptime: process.uptime()
    };

    // Check if services are responding
    try {
      if (this.webhookServer) {
        // Server is running if we have the reference
        health.services.webhook = true;
      }
      if (this.apiServer) {
        health.services.api = true;
      }
    } catch (error) {
      health.status = 'degraded';
      health.error = error.message;
    }

    // Log health status periodically (every 30 minutes)
    if (Math.floor(Date.now() / 1000) % (30 * 60) < 5) {
      log(`Health check: ${health.status}`, 'info');
    }

    return health;
  }

  /**
   * Get server status
   */
  getStatus() {
    return {
      running: this.isRunning,
      uptime: process.uptime(),
      services: {
        webhook: !!this.webhookServer,
        api: !!this.apiServer
      },
      scheduledTasks: Array.from(this.scheduledTasks.keys()),
      memory: process.memoryUsage(),
      version: process.env.npm_package_version || '1.0.0'
    };
  }
}

// Main execution
if (require.main === module) {
  const server = new COOServer();
  
  server.start().catch(err => {
    console.error('Failed to start COO Server:', err);
    process.exit(1);
  });

  // Graceful shutdown
  process.on('SIGTERM', async () => {
    await server.stop();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    await server.stop();
    process.exit(0);
  });

  // Handle uncaught errors
  process.on('uncaughtException', (err) => {
    log(`Uncaught exception: ${err.message}`, 'error');
    server.stop().then(() => process.exit(1));
  });

  process.on('unhandledRejection', (reason, promise) => {
    log(`Unhandled rejection at: ${promise}, reason: ${reason}`, 'error');
  });
}

module.exports = COOServer;
