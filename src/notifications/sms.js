/**
 * SMS Service
 * Twilio integration for SMS alerts
 */

const { log } = require('../utils/calculations');

class SMSService {
  constructor() {
    this.accountSid = process.env.TWILIO_ACCOUNT_SID;
    this.authToken = process.env.TWILIO_AUTH_TOKEN;
    this.fromNumber = process.env.TWILIO_PHONE_NUMBER;
    this.baseUrl = 'https://api.twilio.com/2010-04-01';
    
    this.enabled = !!(this.accountSid && this.authToken && this.fromNumber);
    
    if (!this.enabled) {
      log('Twilio not configured - SMS alerts disabled', 'warn');
    }
  }

  /**
   * Send SMS message
   */
  async send(to, message) {
    if (!this.enabled) {
      log(`SMS would be sent (Twilio disabled) to ${to}: ${message.substring(0, 50)}...`, 'debug');
      return { sid: 'mock', status: 'skipped' };
    }

    try {
      // Format phone number
      const formattedTo = this.formatPhone(to);
      
      // Truncate if too long (Twilio limit is 1600 chars, but we keep it reasonable)
      const truncatedMessage = message.length > 500 
        ? message.substring(0, 497) + '...' 
        : message;

      const credentials = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
      
      const response = await fetch(
        `${this.baseUrl}/Accounts/${this.accountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${credentials}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: new URLSearchParams({
            To: formattedTo,
            From: this.fromNumber,
            Body: truncatedMessage
          })
        }
      );

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Twilio API error: ${error}`);
      }

      const result = await response.json();
      log(`SMS sent to ${formattedTo}: ${result.sid}`, 'info');
      
      return {
        sid: result.sid,
        status: result.status,
        to: formattedTo,
        segments: result.num_segments
      };
    } catch (error) {
      log(`Failed to send SMS: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Send SMS to multiple recipients
   */
  async sendBulk(recipients, message) {
    const results = [];
    
    for (const recipient of recipients) {
      try {
        const result = await this.send(recipient, message);
        results.push({ success: true, ...result });
      } catch (error) {
        results.push({ success: false, error: error.message, to: recipient });
      }
    }
    
    return results;
  }

  /**
   * Format phone number to E.164
   */
  formatPhone(phone) {
    // Remove all non-numeric characters
    const cleaned = phone.replace(/\D/g, '');
    
    // Add country code if missing
    if (cleaned.length === 10) {
      return `+1${cleaned}`;
    }
    
    if (cleaned.length === 11 && cleaned.startsWith('1')) {
      return `+${cleaned}`;
    }
    
    if (cleaned.startsWith('+')) {
      return cleaned;
    }
    
    return `+${cleaned}`;
  }

  /**
   * Send MMS with media
   */
  async sendMMS(to, message, mediaUrl) {
    if (!this.enabled) {
      log(`MMS would be sent (Twilio disabled) to ${to}`, 'debug');
      return { sid: 'mock', status: 'skipped' };
    }

    try {
      const formattedTo = this.formatPhone(to);
      const credentials = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
      
      const params = new URLSearchParams({
        To: formattedTo,
        From: this.fromNumber,
        Body: message
      });

      if (mediaUrl) {
        params.append('MediaUrl', mediaUrl);
      }

      const response = await fetch(
        `${this.baseUrl}/Accounts/${this.accountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${credentials}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: params
        }
      );

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Twilio API error: ${error}`);
      }

      const result = await response.json();
      log(`MMS sent to ${formattedTo}: ${result.sid}`, 'info');
      
      return {
        sid: result.sid,
        status: result.status,
        to: formattedTo
      };
    } catch (error) {
      log(`Failed to send MMS: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get message status
   */
  async getMessageStatus(messageSid) {
    if (!this.enabled) {
      return { disabled: true };
    }

    try {
      const credentials = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
      
      const response = await fetch(
        `${this.baseUrl}/Accounts/${this.accountSid}/Messages/${messageSid}.json`,
        {
          headers: {
            'Authorization': `Basic ${credentials}`
          }
        }
      );

      if (!response.ok) {
        throw new Error('Failed to fetch message status');
      }

      return await response.json();
    } catch (error) {
      log(`Failed to get message status: ${error.message}`, 'error');
      return { error: error.message };
    }
  }

  /**
   * Get account usage
   */
  async getUsage(startDate, endDate) {
    if (!this.enabled) {
      return { disabled: true };
    }

    try {
      const credentials = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
      
      const params = new URLSearchParams();
      if (startDate) params.append('StartDate', startDate);
      if (endDate) params.append('EndDate', endDate);
      params.append('Category', 'sms');

      const response = await fetch(
        `${this.baseUrl}/Accounts/${this.accountSid}/Usage/Records.json?${params}`,
        {
          headers: {
            'Authorization': `Basic ${credentials}`
          }
        }
      );

      if (!response.ok) {
        throw new Error('Failed to fetch usage');
      }

      return await response.json();
    } catch (error) {
      log(`Failed to get usage: ${error.message}`, 'error');
      return { error: error.message };
    }
  }

  /**
   * Validate Twilio configuration
   */
  async validate() {
    if (!this.enabled) {
      return { valid: false, reason: 'Twilio not configured' };
    }

    try {
      const credentials = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
      
      const response = await fetch(
        `${this.baseUrl}/Accounts/${this.accountSid}.json`,
        {
          headers: {
            'Authorization': `Basic ${credentials}`
          }
        }
      );

      if (response.ok) {
        const account = await response.json();
        return {
          valid: true,
          status: account.status,
          from: this.fromNumber,
          friendlyName: account.friendly_name
        };
      }

      return { valid: false, reason: 'Invalid credentials' };
    } catch (error) {
      return { valid: false, reason: error.message };
    }
  }
}

module.exports = SMSService;
