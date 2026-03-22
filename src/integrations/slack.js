/**
 * Slack Bot Integration
 * Posts daily briefs, real-time alerts, and interactive commands
 */

const { log } = require('../utils/calculations');
const InsideSalesKPI = require('../kpi/inside-sales');
const ConversionKPI = require('../kpi/conversion');
const LoftyAPI = require('../api/lofty');

class SlackIntegration {
  constructor() {
    this.webhookUrl = process.env.SLACK_WEBHOOK_URL;
    this.botToken = process.env.SLACK_BOT_TOKEN;
    this.signingSecret = process.env.SLACK_SIGNING_SECRET;
    this.defaultChannel = process.env.SLACK_CHANNEL || '#operations';
    
    this.enabled = !!this.webhookUrl;
    
    if (!this.enabled) {
      log('Slack not configured - notifications disabled', 'warn');
    }
  }

  /**
   * Send message to Slack
   */
  async sendMessage(message, channel = this.defaultChannel) {
    if (!this.enabled) {
      log(`Slack message would be sent: ${message.text?.substring(0, 50) || 'interactive'}...`, 'debug');
      return { ok: true, mock: true };
    }

    try {
      const payload = {
        channel,
        ...message
      };

      const response = await fetch(this.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        throw new Error(`Slack webhook error: ${response.status}`);
      }

      return { ok: true };
    } catch (error) {
      log(`Failed to send Slack message: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Send alert to Slack
   */
  async sendAlert(alert) {
    const colors = {
      critical: '#dc3545',
      warning: '#ffc107',
      info: '#17a2b8'
    };

    const emoji = {
      critical: '🚨',
      warning: '⚠️',
      info: 'ℹ️'
    };

    const mention = alert.severity === 'critical' ? '<!channel> ' : '';

    const message = {
      text: `${mention}${emoji[alert.severity]} *${alert.title}*`,
      attachments: [
        {
          color: colors[alert.severity],
          fields: [
            {
              title: 'Message',
              value: alert.message,
              short: false
            },
            {
              title: 'Category',
              value: alert.category,
              short: true
            },
            {
              title: 'Time',
              value: new Date(alert.timestamp).toLocaleString(),
              short: true
            }
          ],
          actions: [
            {
              type: 'button',
              text: '✓ Acknowledge',
              name: 'acknowledge',
              value: alert.id,
              style: alert.severity === 'critical' ? 'danger' : 'primary'
            },
            {
              type: 'button',
              text: '📊 View Dashboard',
              name: 'dashboard',
              url: process.env.DASHBOARD_URL || 'http://localhost:3000'
            }
          ],
          footer: `COO System • Alert ID: ${alert.id}`,
          ts: Math.floor(Date.now() / 1000)
        }
      ]
    };

    if (alert.action) {
      message.attachments[0].fields.push({
        title: 'Action Required',
        value: alert.action,
        short: false
      });
    }

    return await this.sendMessage(message);
  }

  /**
   * Post daily brief to operations channel
   */
  async postDailyBrief(briefData) {
    const { date, metrics, alerts, priorities } = briefData;

    const alertEmoji = alerts.critical > 0 ? '🔴' : alerts.warning > 0 ? '🟡' : '✅';

    const message = {
      text: `📋 *Daily COO Brief - ${date}*`,
      attachments: [
        {
          color: alerts.critical > 0 ? '#dc3545' : '#28a745',
          fields: [
            {
              title: 'Calls Made',
              value: `${metrics.calls.total} (${metrics.calls.talkTimeHours} hrs)`,
              short: true
            },
            {
              title: 'Appointments Set',
              value: `${metrics.appointments.set} (${metrics.appointments.showRate}% show rate)`,
              short: true
            },
            {
              title: 'Active Alerts',
              value: `${alertEmoji} ${alerts.critical} critical, ${alerts.warning} warning`,
              short: true
            },
            {
              title: 'Pipeline Value',
              value: `$${parseInt(metrics.pipeline.value).toLocaleString()}`,
              short: true
            }
          ],
          actions: [
            {
              type: 'button',
              text: '📈 Full Report',
              name: 'report',
              url: `${process.env.DASHBOARD_URL}/daily`
            },
            {
              type: 'button',
              text: '🚨 View Alerts',
              name: 'alerts',
              url: `${process.env.DASHBOARD_URL}/alerts`
            }
          ],
          footer: 'Real Estate COO System',
          ts: Math.floor(Date.now() / 1000)
        }
      ]
    };

    if (priorities && priorities.length > 0) {
      message.attachments.push({
        color: '#ffc107',
        title: 'Today\'s Priorities',
        text: priorities.map((p, i) => `${i + 1}. ${p}`).join('\n'),
        footer: 'Updated this morning'
      });
    }

    return await this.sendMessage(message);
  }

  /**
   * Post weekly summary
   */
  async postWeeklySummary(weeklyData) {
    const { week, kpiSummary, rankings } = weeklyData;

    const topISA = rankings.isa?.[0];
    const topSource = rankings.sources?.[0];

    const message = {
      text: `📊 *Weekly COO Report - ${week}*`,
      attachments: [
        {
          color: '#17a2b8',
          fields: [
            {
              title: 'Total Revenue',
              value: `$${kpiSummary.revenue?.toLocaleString() || 0}`,
              short: true
            },
            {
              title: 'Deals Closed',
              value: kpiSummary.dealsClosed || 0,
              short: true
            },
            {
              title: 'New Leads',
              value: kpiSummary.newLeads || 0,
              short: true
            },
            {
              title: 'Conversion Rate',
              value: `${kpiSummary.conversionRate || 0}%`,
              short: true
            }
          ]
        },
        {
          color: '#28a745',
          title: '🏆 Top Performers',
          fields: [
            {
              title: 'Top ISA',
              value: topISA ? `${topISA.name} (${topISA.score} pts)` : 'N/A',
              short: true
            },
            {
              title: 'Best Lead Source',
              value: topSource ? `${topSource.source} ($${topSource.volume?.toLocaleString() || 0})` : 'N/A',
              short: true
            }
          ]
        }
      ]
    };

    return await this.sendMessage(message);
  }

  /**
   * Handle /coo slash command
   */
  async handleSlashCommand(command, text, userId) {
    const args = text.trim().split(' ');
    const subcommand = args[0] || 'status';

    switch (subcommand) {
      case 'status':
        return await this.getStatusCommand();
      case 'isa':
        return await this.getISACommand(args[1]);
      case 'pipeline':
        return await this.getPipelineCommand();
      case 'alerts':
        return await this.getAlertsCommand();
      case 'leaderboard':
        return await this.getLeaderboardCommand();
      case 'help':
      default:
        return this.getHelpMessage();
    }
  }

  /**
   * Get status for /coo status
   */
  async getStatusCommand() {
    try {
      const api = new LoftyAPI();
      const isaKPI = new InsideSalesKPI(api);
      const conversionKPI = new ConversionKPI(api);

      const today = new Date().toISOString().split('T')[0];
      const [isaMetrics, pipeline] = await Promise.all([
        isaKPI.getISAPerformance(today, today),
        conversionKPI.getPendingPipeline()
      ]);

      return {
        response_type: 'ephemeral',
        text: `📊 *Current Status*`,
        attachments: [
          {
            color: isaMetrics.performance.callTargetMet ? '#28a745' : '#ffc107',
            fields: [
              {
                title: 'Today\'s Calls',
                value: `${isaMetrics.calls.total} / ${isaMetrics.calls.target}`,
                short: true
              },
              {
                title: 'Talk Time',
                value: `${isaMetrics.calls.talkTimeDaily} hrs`,
                short: true
              },
              {
                title: 'Appointments',
                value: `${isaMetrics.appointments.set} / ${isaMetrics.appointments.target}`,
                short: true
              },
              {
                title: 'Pipeline',
                value: `$${parseInt(pipeline.totalValue).toLocaleString()}`,
                short: true
              }
            ]
          }
        ]
      };
    } catch (error) {
      return {
        response_type: 'ephemeral',
        text: `❌ Error fetching status: ${error.message}`
      };
    }
  }

  /**
   * Get ISA stats for /coo isa [name]
   */
  async getISACommand(isaName) {
    try {
      if (!isaName) {
        return {
          response_type: 'ephemeral',
          text: 'Usage: `/coo isa [name]` - e.g., `/coo isa John`'
        };
      }

      const api = new LoftyAPI();
      const isaKPI = new InsideSalesKPI(api);
      
      const today = new Date().toISOString().split('T')[0];
      const team = await api.getTeamMembers();
      const isa = team.find(m => 
        m.name.toLowerCase().includes(isaName.toLowerCase()) &&
        (m.role === 'ISA' || m.role === 'Inside Sales')
      );

      if (!isa) {
        return {
          response_type: 'ephemeral',
          text: `❌ ISA not found: "${isaName}"`
        };
      }

      const metrics = await isaKPI.getISAPerformance(today, today, isa.id);
      const score = isaKPI.calculateISAScore(metrics);

      return {
        response_type: 'ephemeral',
        text: `👤 *${isa.name}* - Today's Performance`,
        attachments: [
          {
            color: score >= 80 ? '#28a745' : score >= 60 ? '#ffc107' : '#dc3545',
            fields: [
              { title: 'Score', value: `${score}/100`, short: true },
              { title: 'Calls', value: `${metrics.calls.total}`, short: true },
              { title: 'Talk Time', value: `${metrics.calls.talkTimeDaily} hrs`, short: true },
              { title: 'Appointments', value: `${metrics.appointments.set}`, short: true },
              { title: 'Show Rate', value: `${metrics.appointments.showRate}%`, short: true },
              { title: 'Conversion', value: `${metrics.appointments.conversionRate}%`, short: true }
            ]
          }
        ]
      };
    } catch (error) {
      return {
        response_type: 'ephemeral',
        text: `❌ Error: ${error.message}`
      };
    }
  }

  /**
   * Get pipeline for /coo pipeline
   */
  async getPipelineCommand() {
    try {
      const api = new LoftyAPI();
      const conversionKPI = new ConversionKPI(api);
      
      const pipeline = await conversionKPI.getPendingPipeline();
      const funnel = await conversionKPI.getPipelineMetrics(
        new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        new Date().toISOString().split('T')[0]
      );

      return {
        response_type: 'ephemeral',
        text: `📈 *Pipeline Overview*`,
        attachments: [
          {
            color: '#17a2b8',
            fields: [
              { title: 'Pending Deals', value: `${pipeline.totalPending}`, short: true },
              { title: 'Total Value', value: `$${parseInt(pipeline.totalValue).toLocaleString()}`, short: true },
              { title: 'Avg Deal Size', value: `$${parseInt(pipeline.avgDealSize).toLocaleString()}`, short: true },
              { title: 'Lead→Close', value: `${funnel.funnel?.overall?.leadToClose || 0}%`, short: true }
            ]
          },
          {
            color: '#6f42c1',
            title: 'By Closing Month',
            text: pipeline.byMonth?.map(m => 
              `• ${m.month}: ${m.count} deals ($${m.value.toLocaleString()})`
            ).join('\n') || 'No pending deals'
          }
        ]
      };
    } catch (error) {
      return {
        response_type: 'ephemeral',
        text: `❌ Error: ${error.message}`
      };
    }
  }

  /**
   * Get active alerts for /coo alerts
   */
  async getAlertsCommand() {
    const AlertSystem = require('../reports/alerts');
    
    try {
      const alerts = new AlertSystem();
      const activeAlerts = await alerts.checkAll();

      if (activeAlerts.length === 0) {
        return {
          response_type: 'ephemeral',
          text: '✅ No active alerts'
        };
      }

      const critical = activeAlerts.filter(a => a.severity === 'critical');
      const warning = activeAlerts.filter(a => a.severity === 'warning');

      return {
        response_type: 'ephemeral',
        text: `🚨 *Active Alerts (${activeAlerts.length})*`,
        attachments: [
          {
            color: critical.length > 0 ? '#dc3545' : '#ffc107',
            fields: [
              { title: 'Critical', value: `${critical.length}`, short: true },
              { title: 'Warning', value: `${warning.length}`, short: true }
            ]
          },
          ...activeAlerts.slice(0, 5).map(alert => ({
            color: alert.severity === 'critical' ? '#dc3545' : '#ffc107',
            title: `${alert.severity === 'critical' ? '🔴' : '🟡'} ${alert.title}`,
            text: alert.message
          }))
        ]
      };
    } catch (error) {
      return {
        response_type: 'ephemeral',
        text: `❌ Error: ${error.message}`
      };
    }
  }

  /**
   * Get leaderboard for /coo leaderboard
   */
  async getLeaderboardCommand() {
    try {
      const api = new LoftyAPI();
      const isaKPI = new InsideSalesKPI(api);
      
      const startOfWeek = new Date();
      startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
      const startDate = startOfWeek.toISOString().split('T')[0];
      const endDate = new Date().toISOString().split('T')[0];

      const scoreboard = await isaKPI.getISAScoreboard(startDate, endDate);

      const top3 = scoreboard.slice(0, 3).map((isa, i) => {
        const medals = ['🥇', '🥈', '🥉'];
        return `${medals[i]} ${isa.name} - ${isa.score} pts (${isa.metrics.appointments.set} appts)`;
      }).join('\n');

      return {
        response_type: 'ephemeral',
        text: `🏆 *ISA Leaderboard - This Week*`,
        attachments: [
          {
            color: '#ffd700',
            text: top3,
            footer: `${scoreboard.length} ISAs ranked`
          }
        ]
      };
    } catch (error) {
      return {
        response_type: 'ephemeral',
        text: `❌ Error: ${error.message}`
      };
    }
  }

  /**
   * Get help message
   */
  getHelpMessage() {
    return {
      response_type: 'ephemeral',
      text: `🤖 *COO Bot Commands*`,
      attachments: [
        {
          color: '#17a2b8',
          fields: [
            { title: '/coo status', value: 'Current team metrics', short: true },
            { title: '/coo isa [name]', value: 'ISA performance', short: true },
            { title: '/coo pipeline', value: 'Pipeline overview', short: true },
            { title: '/coo alerts', value: 'Active alerts', short: true },
            { title: '/coo leaderboard', value: 'ISA rankings', short: true },
            { title: '/coo help', value: 'This message', short: true }
          ]
        }
      ]
    };
  }

  /**
   * Handle interactive button actions
   */
  async handleInteraction(payload) {
    const action = payload.actions?.[0];
    if (!action) return { text: 'No action found' };

    switch (action.name) {
      case 'acknowledge':
        return await this.acknowledgeAlert(action.value, payload.user);
      case 'view_lead':
        return { text: `Opening lead ${action.value}...` };
      default:
        return { text: 'Unknown action' };
    }
  }

  /**
   * Acknowledge an alert
   */
  async acknowledgeAlert(alertId, user) {
    // Store acknowledgment
    const Storage = require('../utils/storage');
    const storage = new Storage();
    
    storage.saveSnapshot('alert_acknowledgments', {
      alertId,
      acknowledgedBy: user.name || user.id,
      acknowledgedAt: new Date().toISOString()
    });

    return {
      text: `✅ Alert acknowledged by ${user.name || user.id}`,
      replace_original: false
    };
  }
}

module.exports = SlackIntegration;
