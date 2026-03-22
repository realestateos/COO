/**
 * COO Heartbeat - Main Entry Point
 * Scheduled monitoring and reporting system
 */

require('dotenv').config();

const DailyBrief = require('./src/reports/daily-brief');
const WeeklyCOOReport = require('./src/reports/weekly-coo');
const AlertSystem = require('./src/reports/alerts');
const Storage = require('./src/utils/storage');
const { log, sleep } = require('./src/utils/calculations');

class COOHeartbeat {
  constructor() {
    this.storage = new Storage(process.env.DB_PATH);
    this.alertSystem = new AlertSystem();
    this.running = false;
  }

  /**
   * Run alert checks
   */
  async checkAlerts() {
    if (process.env.ENABLE_REAL_TIME_ALERTS !== 'true') {
      log('Real-time alerts disabled', 'debug');
      return;
    }

    try {
      log('Running alert checks...', 'info');
      const alerts = await this.alertSystem.checkAll();
      
      for (const alert of alerts) {
        this.storage.saveAlert(alert);
      }

      log(`Alert check complete: ${alerts.length} alerts`, 'info');
      return alerts;
    } catch (error) {
      log(`Alert check failed: ${error.message}`, 'error');
    }
  }

  /**
   * Run daily brief
   */
  async runDailyBrief() {
    try {
      log('Generating daily brief...', 'info');
      const brief = new DailyBrief();
      const report = await brief.generate();
      
      this.storage.saveSnapshot('daily', report);
      
      log('Daily brief complete', 'info');
      return report;
    } catch (error) {
      log(`Daily brief failed: ${error.message}`, 'error');
    }
  }

  /**
   * Run weekly report
   */
  async runWeeklyReport() {
    try {
      log('Generating weekly report...', 'info');
      const report = new WeeklyCOOReport();
      const data = await report.generate();
      
      this.storage.saveSnapshot('weekly', data);
      
      log('Weekly report complete', 'info');
      return data;
    } catch (error) {
      log(`Weekly report failed: ${error.message}`, 'error');
    }
  }

  /**
   * Main heartbeat loop
   */
  async start() {
    this.running = true;
    log('COO Heartbeat starting...', 'info');

    while (this.running) {
      const now = new Date();
      const hour = now.getHours();
      const day = now.getDay(); // 0 = Sunday, 1 = Monday
      const minute = now.getMinutes();

      // Daily brief at 8:00 AM
      if (hour === parseInt(process.env.DAILY_REPORT_HOUR || 8) && minute === 0) {
        await this.runDailyBrief();
      }

      // Weekly report on Monday at 9:00 AM
      if (day === parseInt(process.env.WEEKLY_REPORT_DAY || 1) && 
          hour === parseInt(process.env.WEEKLY_REPORT_HOUR || 9) && 
          minute === 0) {
        await this.runWeeklyReport();
      }

      // Alert checks every 15 minutes
      if (minute % 15 === 0) {
        await this.checkAlerts();
      }

      // Wait 1 minute before next check
      await sleep(60000);
    }
  }

  /**
   * Stop the heartbeat
   */
  stop() {
    this.running = false;
    log('COO Heartbeat stopping...', 'info');
  }

  /**
   * Run once and exit
   */
  async runOnce() {
    const mode = process.argv[2];

    switch (mode) {
      case 'daily':
        await this.runDailyBrief();
        break;
      case 'weekly':
        await this.runWeeklyReport();
        break;
      case 'alerts':
        await this.checkAlerts();
        break;
      default:
        await this.checkAlerts();
    }
  }
}

// Run if called directly
if (require.main === module) {
  const heartbeat = new COOHeartbeat();
  
  // Handle graceful shutdown
  process.on('SIGINT', () => {
    heartbeat.stop();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    heartbeat.stop();
    process.exit(0);
  });

  // Run once or start continuous
  if (process.argv.includes('--continuous')) {
    heartbeat.start();
  } else {
    heartbeat.runOnce().then(() => process.exit(0));
  }
}

module.exports = COOHeartbeat;
