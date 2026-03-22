/**
 * Agent Mobile Scorecards
 * Generates mobile-optimized personal scorecards for ISAs
 */

const LoftyAPI = require('../api/lofty');
const InsideSalesKPI = require('../kpi/inside-sales');
const Storage = require('../utils/storage');
const { log } = require('../utils/calculations');

class MobileScorecard {
  constructor() {
    this.api = new LoftyAPI();
    this.isaKPI = new InsideSalesKPI(this.api);
    this.storage = new Storage();
  }

  /**
   * Generate scorecard for a specific ISA
   */
  async generateScorecard(isaId, isaName, period = 'today') {
    try {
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

      // Get personal metrics
      const metrics = await this.isaKPI.getISAPerformance(startDate, endDate, isaId);
      const score = this.isaKPI.calculateISAScore(metrics);

      // Get team ranking
      const scoreboard = await this.isaKPI.getISAScoreboard(startDate, endDate);
      const rank = scoreboard.findIndex(s => s.id === isaId) + 1;
      const total = scoreboard.length;

      // Get historical trend
      const trend = await this.getTrend(isaId, 7);

      // Store scorecard
      const scorecard = {
        isaId,
        isaName,
        period,
        generatedAt: new Date().toISOString(),
        score,
        rank,
        total,
        metrics,
        trend
      };

      this.storage.saveSnapshot('scorecard', scorecard);

      return scorecard;
    } catch (error) {
      log(`Failed to generate scorecard for ${isaName}: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get performance trend
   */
  async getTrend(isaId, days) {
    const snapshots = this.storage.getSnapshots('scorecard', days);
    const mySnapshots = snapshots.filter(s => s.data.isaId === isaId);

    if (mySnapshots.length < 2) return { direction: 'stable', change: 0 };

    const scores = mySnapshots.map(s => s.data.score);
    const firstScore = scores[0];
    const lastScore = scores[scores.length - 1];
    const change = lastScore - firstScore;

    return {
      direction: change > 5 ? 'up' : change < -5 ? 'down' : 'stable',
      change: Math.round(change),
      scores: scores.slice(-7) // Last 7 scores
    };
  }

  /**
   * Generate HTML scorecard for mobile
   */
  generateHTML(scorecard) {
    const { isaName, period, score, rank, total, metrics, trend } = scorecard;

    const trendEmoji = trend.direction === 'up' ? '📈' : trend.direction === 'down' ? '📉' : '➡️';
    const trendColor = trend.direction === 'up' ? '#28a745' : trend.direction === 'down' ? '#dc3545' : '#ffc107';
    const scoreColor = score >= 80 ? '#28a745' : score >= 60 ? '#ffc107' : '#dc3545';

    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>${isaName} - Scorecard</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, sans-serif;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      min-height: 100vh;
      color: #333;
    }
    
    .container {
      max-width: 480px;
      margin: 0 auto;
      padding: 20px;
    }
    
    .header {
      background: white;
      border-radius: 20px 20px 0 0;
      padding: 30px;
      text-align: center;
      box-shadow: 0 -5px 20px rgba(0,0,0,0.1);
    }
    
    .avatar {
      width: 80px;
      height: 80px;
      border-radius: 50%;
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 15px;
      font-size: 32px;
      color: white;
      font-weight: bold;
    }
    
    .name {
      font-size: 24px;
      font-weight: 700;
      color: #1a1a2e;
    }
    
    .period {
      color: #888;
      margin-top: 5px;
      text-transform: uppercase;
      font-size: 12px;
      letter-spacing: 1px;
    }
    
    .score-section {
      background: white;
      padding: 30px;
      display: flex;
      justify-content: space-around;
      align-items: center;
      border-bottom: 1px solid #f0f0f0;
    }
    
    .score-circle {
      width: 120px;
      height: 120px;
      border-radius: 50%;
      border: 8px solid ${scoreColor};
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    
    .score-value {
      font-size: 36px;
      font-weight: 800;
      color: ${scoreColor};
    }
    
    .score-label {
      font-size: 12px;
      color: #888;
      text-transform: uppercase;
    }
    
    .rank-box {
      text-align: center;
    }
    
    .rank-value {
      font-size: 32px;
      font-weight: 700;
      color: #667eea;
    }
    
    .rank-total {
      font-size: 14px;
      color: #888;
    }
    
    .trend-box {
      text-align: center;
    }
    
    .trend-emoji {
      font-size: 32px;
    }
    
    .trend-change {
      font-size: 14px;
      color: ${trendColor};
      font-weight: 600;
    }
    
    .metrics-grid {
      background: white;
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 1px;
      background: #f0f0f0;
    }
    
    .metric-box {
      background: white;
      padding: 20px;
      text-align: center;
    }
    
    .metric-value {
      font-size: 28px;
      font-weight: 700;
      color: #1a1a2e;
    }
    
    .metric-label {
      font-size: 12px;
      color: #888;
      margin-top: 5px;
      text-transform: uppercase;
    }
    
    .metric-target {
      font-size: 11px;
      color: ${metrics.performance.callTargetMet ? '#28a745' : '#dc3545'};
      margin-top: 3px;
    }
    
    .footer {
      background: white;
      border-radius: 0 0 20px 20px;
      padding: 20px;
      text-align: center;
      margin-bottom: 20px;
    }
    
    .timestamp {
      font-size: 11px;
      color: #aaa;
    }
    
    .refresh-btn {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      border: none;
      padding: 15px 40px;
      border-radius: 30px;
      font-size: 16px;
      font-weight: 600;
      margin-top: 15px;
      cursor: pointer;
      width: 100%;
    }
    
    .push-toggle {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      margin-top: 15px;
      font-size: 13px;
      color: #666;
    }
    
    .toggle {
      width: 50px;
      height: 28px;
      background: #ddd;
      border-radius: 14px;
      position: relative;
      cursor: pointer;
      transition: background 0.3s;
    }
    
    .toggle.active {
      background: #28a745;
    }
    
    .toggle::after {
      content: '';
      position: absolute;
      width: 24px;
      height: 24px;
      background: white;
      border-radius: 50%;
      top: 2px;
      left: 2px;
      transition: transform 0.3s;
    }
    
    .toggle.active::after {
      transform: translateX(22px);
    }
    
    .chart-container {
      background: white;
      padding: 20px;
      border-bottom: 1px solid #f0f0f0;
    }
    
    .chart-title {
      font-size: 14px;
      color: #888;
      margin-bottom: 15px;
      text-transform: uppercase;
    }
    
    .trend-chart {
      display: flex;
      align-items: flex-end;
      justify-content: space-around;
      height: 80px;
      gap: 8px;
    }
    
    .trend-bar {
      flex: 1;
      background: linear-gradient(to top, #667eea, #764ba2);
      border-radius: 4px 4px 0 0;
      min-height: 5px;
      position: relative;
    }
    
    .trend-bar::after {
      content: attr(data-value);
      position: absolute;
      bottom: -18px;
      left: 50%;
      transform: translateX(-50%);
      font-size: 10px;
      color: #888;
    }
    
    @media (max-width: 480px) {
      .container {
        padding: 0;
      }
      
      .header, .score-section, .metrics-grid, .footer {
        border-radius: 0;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div class="avatar">${isaName.charAt(0)}</div>
      <div class="name">${isaName}</div>
      <div class="period">${period} Performance</div>
    </div>
    
    <div class="score-section">
      <div class="score-circle">
        <div class="score-value">${score}</div>
        <div class="score-label">Score</div>
      </div>
      <div class="rank-box">
        <div class="rank-value">#${rank}</div>
        <div class="rank-total">of ${total}</div>
      </div>
      <div class="trend-box">
        <div class="trend-emoji">${trendEmoji}</div>
        <div class="trend-change">${trend.change > 0 ? '+' : ''}${trend.change}</div>
      </div>
    </div>
    
    ${trend.scores ? `
    <div class="chart-container">
      <div class="chart-title">7-Day Trend</div>
      <div class="trend-chart">
        ${trend.scores.map(s => `
          <div class="trend-bar" style="height: ${Math.max(s, 20)}%" data-value="${s}"></div>
        `).join('')}
      </div>
    </div>
    ` : ''}
    
    <div class="metrics-grid">
      <div class="metric-box">
        <div class="metric-value">${metrics.calls.total}</div>
        <div class="metric-label">Calls</div>
        <div class="metric-target">Goal: ${metrics.calls.target}</div>
      </div>
      <div class="metric-box">
        <div class="metric-value">${metrics.contacts.total}</div>
        <div class="metric-label">Contacts</div>
        <div class="metric-target">${metrics.contacts.rate}% rate</div>
      </div>
      <div class="metric-box">
        <div class="metric-value">${metrics.appointments.set}</div>
        <div class="metric-label">Appts Set</div>
        <div class="metric-target">Goal: ${metrics.appointments.target}</div>
      </div>
      <div class="metric-box">
        <div class="metric-value">${metrics.appointments.showRate}%</div>
        <div class="metric-label">Show Rate</div>
        <div class="metric-target">Goal: 70%</div>
      </div>
      <div class="metric-box">
        <div class="metric-value">${metrics.calls.talkTimeHours}</div>
        <div class="metric-label">Talk Hours</div>
        <div class="metric-target">Goal: 6 hrs</div>
      </div>
      <div class="metric-box">
        <div class="metric-value">${metrics.appointments.conversionRate}%</div>
        <div class="metric-label">Conversion</div>
        <div class="metric-target">Goal: 50%</div>
      </div>
    </div>
    
    <div class="footer">
      <div class="timestamp">Last updated: ${new Date(scorecard.generatedAt).toLocaleTimeString()}</div>
      <button class="refresh-btn" onclick="location.reload()">↻ Refresh</button>
      <div class="push-toggle">
        <span>Push Notifications</span>
        <div class="toggle active" onclick="this.classList.toggle('active')"></div>
      </div>
    </div>
  </div>
  
  <script>
    // Register service worker for push notifications
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/mobile/sw.js').catch(console.error);
    }
    
    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  </script>
</body>
</html>`;
  }

  /**
   * Generate all team scorecards
   */
  async generateAllScorecards(period = 'today') {
    try {
      const team = await this.api.getTeamMembers();
      const isas = team.filter(m => m.role === 'ISA' || m.role === 'Inside Sales');

      const scorecards = [];
      for (const isa of isas) {
        const scorecard = await this.generateScorecard(isa.id, isa.name, period);
        scorecards.push(scorecard);
      }

      return scorecards.sort((a, b) => b.score - a.score);
    } catch (error) {
      log(`Failed to generate all scorecards: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Save scorecard HTML to file
   */
  saveScorecardHTML(scorecard, outputDir = './data/scorecards') {
    const fs = require('fs');
    const path = require('path');

    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const html = this.generateHTML(scorecard);
    const filename = `${scorecard.isaId}-${scorecard.period}.html`;
    const filepath = path.join(outputDir, filename);

    fs.writeFileSync(filepath, html);
    log(`Scorecard saved: ${filepath}`, 'info');

    return filepath;
  }
}

module.exports = MobileScorecard;
