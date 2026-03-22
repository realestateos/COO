/**
 * Email Service
 * SendGrid integration for email alerts
 */

const { log } = require('../utils/calculations');

class EmailService {
  constructor() {
    this.apiKey = process.env.SENDGRID_API_KEY;
    this.fromEmail = process.env.EMAIL_FROM || 'alerts@realestateos.com';
    this.fromName = process.env.EMAIL_FROM_NAME || 'Real Estate COO';
    this.baseUrl = 'https://api.sendgrid.com/v3';
    
    this.enabled = !!this.apiKey;
    
    if (!this.enabled) {
      log('SendGrid not configured - email alerts disabled', 'warn');
    }
  }

  /**
   * Send email via SendGrid
   */
  async send({ to, subject, html, text, attachments = [] }) {
    if (!this.enabled) {
      log(`Email would be sent (SendGrid disabled): ${subject}`, 'debug');
      return { id: 'mock', status: 'skipped' };
    }

    try {
      const recipients = Array.isArray(to) ? to : [to];
      
      const payload = {
        personalizations: [
          {
            to: recipients.map(email => ({ email })),
            subject
          }
        ],
        from: {
          email: this.fromEmail,
          name: this.fromName
        },
        content: [
          { type: 'text/plain', value: text },
          { type: 'text/html', value: html }
        ]
      };

      if (attachments.length > 0) {
        payload.attachments = attachments.map(att => ({
          content: att.content,
          filename: att.filename,
          type: att.type || 'application/octet-stream',
          disposition: 'attachment'
        }));
      }

      const response = await fetch(`${this.baseUrl}/mail/send`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`SendGrid API error: ${error}`);
      }

      const messageId = response.headers.get('X-Message-Id');
      log(`Email sent: ${subject} to ${recipients.join(', ')}`, 'info');
      
      return { id: messageId, status: 'sent' };
    } catch (error) {
      log(`Failed to send email: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Send bulk emails
   */
  async sendBulk(messages) {
    const results = [];
    
    for (const message of messages) {
      try {
        const result = await this.send(message);
        results.push({ success: true, ...result });
      } catch (error) {
        results.push({ success: false, error: error.message });
      }
    }
    
    return results;
  }

  /**
   * Send template email
   */
  async sendTemplate({ to, templateId, dynamicData = {} }) {
    if (!this.enabled) {
      log(`Template email would be sent (SendGrid disabled): ${templateId}`, 'debug');
      return { id: 'mock', status: 'skipped' };
    }

    try {
      const recipients = Array.isArray(to) ? to : [to];
      
      const payload = {
        personalizations: [
          {
            to: recipients.map(email => ({ email })),
            dynamic_template_data: dynamicData
          }
        ],
        from: {
          email: this.fromEmail,
          name: this.fromName
        },
        template_id: templateId
      };

      const response = await fetch(`${this.baseUrl}/mail/send`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`SendGrid API error: ${error}`);
      }

      const messageId = response.headers.get('X-Message-Id');
      log(`Template email sent: ${templateId} to ${recipients.join(', ')}`, 'info');
      
      return { id: messageId, status: 'sent' };
    } catch (error) {
      log(`Failed to send template email: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get email statistics
   */
  async getStats(startDate, endDate) {
    if (!this.enabled) {
      return { disabled: true };
    }

    try {
      const params = new URLSearchParams();
      if (startDate) params.append('start_date', startDate);
      if (endDate) params.append('end_date', endDate);

      const response = await fetch(`${this.baseUrl}/stats?${params}`, {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to fetch stats');
      }

      return await response.json();
    } catch (error) {
      log(`Failed to get email stats: ${error.message}`, 'error');
      return { error: error.message };
    }
  }

  /**
   * Validate email configuration
   */
  async validate() {
    if (!this.enabled) {
      return { valid: false, reason: 'SendGrid not configured' };
    }

    try {
      // Test API key by making a simple request
      const response = await fetch(`${this.baseUrl}/user/profile`, {
        headers: {
          'Authorization': `Bearer ${this.apiKey}`
        }
      });

      if (response.ok) {
        const profile = await response.json();
        return { 
          valid: true, 
          user: profile.email,
          from: this.fromEmail
        };
      }

      return { valid: false, reason: 'Invalid API key' };
    } catch (error) {
      return { valid: false, reason: error.message };
    }
  }
}

module.exports = EmailService;
