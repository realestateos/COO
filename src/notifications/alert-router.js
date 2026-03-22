/**
 * Alert Router
 * Routes alerts by severity to appropriate channels
 * critical = SMS + Email + Slack
 * warning = Email + Slack
 * info = Slack only
 */

const EmailService = require('./email');
const SMSService = require('./sms');
const { log } = require('../utils/calculations');

class AlertRouter {
  constructor() {
    this.email = new EmailService();
    this.sms = new SMSService();
    this.alertHistory = new Map();
    this.dedupWindow = 30 * 60 * 1000; // 30 minutes
    
    // Notification preferences by severity
    this.routingRules = {
      critical: ['sms', 'email', 'slack'],
      warning: ['email', 'slack'],
      info: ['slack']
    };
  }

  /**
   * Route an alert to appropriate channels
   */
  async routeAlert(alert) {
    try {
      // Deduplication check
      if (this.isDuplicate(alert)) {
        log(`Duplicate alert suppressed: ${alert.id}`, 'debug');
        return { sent: false, reason: 'duplicate' };
      }

      // Store in history
      this.alertHistory.set(alert.id, {
        ...alert,
        routedAt: new Date().toISOString()
      });

      // Clean old history
      this.cleanHistory();

      const channels = this.routingRules[alert.severity] || ['slack'];
      const results = [];

      // Route to each channel
      for (const channel of channels) {
        try {
          const result = await this.sendToChannel(channel, alert);
          results.push({ channel, success: result });
        } catch (error) {
          log(`Failed to send alert to ${channel}: ${error.message}`, 'error');
          results.push({ channel, success: false, error: error.message });
        }
      }

      log(`Alert ${alert.id} routed to: ${channels.join(', ')}`, 'info');
      
      return {
        sent: true,
        alertId: alert.id,
        channels: results
      };
    } catch (error) {
      log(`Alert routing failed: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Check if alert is a duplicate
   */
  isDuplicate(alert) {
    const existing = this.alertHistory.get(alert.id);
    if (!existing) return false;
    
    const age = Date.now() - new Date(existing.routedAt).getTime();
    return age < this.dedupWindow;
  }

  /**
   * Clean old alert history
   */
  cleanHistory() {
    const cutoff = Date.now() - this.dedupWindow;
    for (const [id, alert] of this.alertHistory) {
      if (new Date(alert.routedAt).getTime() < cutoff) {
        this.alertHistory.delete(id);
      }
    }
  }

  /**
   * Send alert to specific channel
   */
  async sendToChannel(channel, alert) {
    switch (channel) {
      case 'sms':
        return await this.sendSMS(alert);
      case 'email':
        return await this.sendEmail(alert);
      case 'slack':
        return await this.sendSlack(alert);
      default:
        log(`Unknown channel: ${channel}`, 'warn');
        return false;
    }
  }

  /**
   * Send SMS alert for critical issues
   */
  async sendSMS(alert) {
    if (alert.severity !== 'critical') return false;
    
    const message = this.formatSMSMessage(alert);
    const phoneNumbers = this.getEmergencyContacts();

    for (const phone of phoneNumbers) {
      await this.sms.send(phone, message);
    }

    return true;
  }

  /**
   * Send email alert
   */
  async sendEmail(alert) {
    const template = this.getEmailTemplate(alert);
    const recipients = this.getEmailRecipients(alert.severity);

    await this.email.send({
      to: recipients,
      subject: template.subject,
      html: template.html,
      text: template.text
    });

    return true;
  }

  /**
   * Send Slack notification
   */
  async sendSlack(alert) {
    // Delegate to Slack integration
    const SlackIntegration = require('../integrations/slack');
    const slack = new SlackIntegration();
    
    await slack.sendAlert(alert);
    return true;
  }

  /**
   * Format SMS message
   */
  formatSMSMessage(alert) {
    const emoji = alert.severity === 'critical' ? '🔴' : '🟡';
    return `${emoji} COO Alert: ${alert.title}\n${alert.message}\nAction: ${alert.action || 'Check dashboard'}`;
  }

  /**
   * Get email template for alert
   */
  getEmailTemplate(alert) {
    const colors = {
      critical: '#dc3545',
      warning: '#ffc107',
      info: '#17a2b8'
    };

    const subject = `[${alert.severity.toUpperCase()}] COO Alert: ${alert.title}`;
    
    const html = `
<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .alert-header { 
      background: ${colors[alert.severity]}; 
      color: white; 
      padding: 20px; 
      border-radius: 5px 5px 0 0;
    }
    .alert-body { 
      background: #f8f9fa; 
      padding: 20px; 
      border: 1px solid #dee2e6;
      border-radius: 0 0 5px 5px;
    }
    .detail-row { margin: 10px 0; }
    .label { font-weight: bold; color: #666; }
    .action-box { 
      background: #fff3cd; 
      border: 1px solid #ffc107; 
      padding: 15px; 
      margin-top: 20px;
      border-radius: 5px;
    }
    .footer { 
      margin-top: 20px; 
      font-size: 12px; 
      color: #666; 
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="alert-header">
      <h2>${alert.severity.toUpperCase()} Alert</h2>
      <h1>${alert.title}</h1>
    </div>
    <div class="alert-body">
      <div class="detail-row">
        <span class="label">Message:</span>
        <p>${alert.message}</p>
      </div>
      <div class="detail-row">
        <span class="label">Category:</span> ${alert.category}
      </div>
      <div class="detail-row">
        <span class="label">Time:</span> ${new Date(alert.timestamp).toLocaleString()}
      </div>
      ${alert.data ? `
      <div class="detail-row">
        <span class="label">Details:</span>
        <pre style="background: #fff; padding: 10px; border-radius: 3px; overflow-x: auto;">${JSON.stringify(alert.data, null, 2)}</pre>
      </div>
      ` : ''}
      ${alert.action ? `
      <div class="action-box">
        <span class="label">Required Action:</span>
        <p>${alert.action}</p>
      </div>
      ` : ''}
    </div>
    <div class="footer">
      <p>Real Estate COO System | <a href="${process.env.DASHBOARD_URL || '#'}">View Dashboard</a></p>
      <p>Alert ID: ${alert.id}</p>
    </div>
  </div>
</body>
</html>`;

    const text = `
${alert.severity.toUpperCase()} ALERT: ${alert.title}

${alert.message}

Category: ${alert.category}
Time: ${new Date(alert.timestamp).toLocaleString()}

${alert.action ? `ACTION REQUIRED: ${alert.action}` : ''}

Alert ID: ${alert.id}
`;

    return { subject, html, text };
  }

  /**
   * Get emergency contacts for SMS
   */
  getEmergencyContacts() {
    const contacts = process.env.EMERGENCY_CONTACTS;
    if (!contacts) {
      log('No emergency contacts configured', 'warn');
      return [];
    }
    return contacts.split(',').map(p => p.trim());
  }

  /**
   * Get email recipients based on severity
   */
  getEmailRecipients(severity) {
    const baseRecipients = process.env.ALERT_EMAIL ? [process.env.ALERT_EMAIL] : [];
    
    if (severity === 'critical') {
      const emergencyEmails = process.env.EMERGENCY_EMAILS;
      if (emergencyEmails) {
        return [...baseRecipients, ...emergencyEmails.split(',').map(e => e.trim())];
      }
    }
    
    return baseRecipients;
  }

  /**
   * Update routing rules
   */
  updateRoutingRules(severity, channels) {
    this.routingRules[severity] = channels;
    log(`Updated routing rules for ${severity}: ${channels.join(', ')}`, 'info');
  }

  /**
   * Get alert statistics
   */
  getStats() {
    const stats = {
      critical: 0,
      warning: 0,
      info: 0,
      total: this.alertHistory.size
    };

    for (const alert of this.alertHistory.values()) {
      if (stats[alert.severity] !== undefined) {
        stats[alert.severity]++;
      }
    }

    return stats;
  }
}

module.exports = AlertRouter;
