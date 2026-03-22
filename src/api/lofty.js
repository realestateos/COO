/**
 * Lofty CRM API Client
 * Handles all communication with Lofty CRM
 */

class LoftyAPI {
  constructor() {
    this.apiKey = process.env.LOFTY_API_KEY;
    this.baseUrl = process.env.LOFTY_BASE_URL || 'https://api.lofty.com/v1.0/';
    this.rateLimitRemaining = 100;
    this.rateLimitReset = Date.now();
    
    if (!this.apiKey) {
      throw new Error('LOFTY_API_KEY environment variable is required');
    }
  }

  /**
   * Make authenticated request to Lofty API
   */
  async request(endpoint, options = {}) {
    // Rate limiting
    if (this.rateLimitRemaining <= 5) {
      const waitTime = this.rateLimitReset - Date.now();
      if (waitTime > 0) {
        console.log(`Rate limit approaching, waiting ${Math.ceil(waitTime / 1000)}s`);
        await this.sleep(waitTime);
      }
    }

    const url = `${this.baseUrl}${endpoint}`;
    const headers = {
      'Authorization': `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
      ...options.headers
    };

    try {
      const response = await fetch(url, {
        ...options,
        headers
      });

      // Update rate limit tracking
      this.rateLimitRemaining = parseInt(response.headers.get('X-RateLimit-Remaining')) || 100;
      const resetTime = parseInt(response.headers.get('X-RateLimit-Reset'));
      if (resetTime) {
        this.rateLimitReset = resetTime * 1000;
      }

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Lofty API Error ${response.status}: ${error}`);
      }

      return await response.json();
    } catch (error) {
      console.error(`API request failed: ${endpoint}`, error.message);
      throw error;
    }
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get leads with filters
   */
  async getLeads(filters = {}) {
    const queryParams = new URLSearchParams();
    
    if (filters.startDate) queryParams.append('startDate', filters.startDate);
    if (filters.endDate) queryParams.append('endDate', filters.endDate);
    if (filters.stage) queryParams.append('stage', filters.stage);
    if (filters.source) queryParams.append('source', filters.source);
    if (filters.assignee) queryParams.append('assignee', filters.assignee);
    if (filters.limit) queryParams.append('limit', filters.limit.toString());
    if (filters.offset) queryParams.append('offset', filters.offset.toString());

    const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return this.request(`leads${query}`);
  }

  /**
   * Get single lead by ID
   */
  async getLead(leadId) {
    return this.request(`leads/${leadId}`);
  }

  /**
   * Get calls with filters
   */
  async getCalls(filters = {}) {
    const queryParams = new URLSearchParams();
    
    if (filters.leadId) queryParams.append('leadId', filters.leadId);
    if (filters.startDate) queryParams.append('startDate', filters.startDate);
    if (filters.endDate) queryParams.append('endDate', filters.endDate);
    if (filters.userId) queryParams.append('userId', filters.userId);

    const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return this.request(`calls${query}`);
  }

  /**
   * Get text message history
   */
  async getTextHistory(filters = {}) {
    const queryParams = new URLSearchParams();
    
    if (filters.leadId) queryParams.append('leadId', filters.leadId);
    if (filters.startDate) queryParams.append('startDate', filters.startDate);
    if (filters.endDate) queryParams.append('endDate', filters.endDate);

    const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return this.request(`communication/text${query}`);
  }

  /**
   * Get email history
   */
  async getEmailHistory(filters = {}) {
    const queryParams = new URLSearchParams();
    
    if (filters.leadId) queryParams.append('leadId', filters.leadId);
    if (filters.startDate) queryParams.append('startDate', filters.startDate);
    if (filters.endDate) queryParams.append('endDate', filters.endDate);

    const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return this.request(`communication/email${query}`);
  }

  /**
   * Get tasks
   */
  async getTasks(filters = {}) {
    const queryParams = new URLSearchParams();
    
    if (filters.leadId) queryParams.append('leadId', filters.leadId);
    if (filters.userId) queryParams.append('userId', filters.userId);
    if (filters.status) queryParams.append('status', filters.status);
    if (filters.startDate) queryParams.append('startDate', filters.startDate);
    if (filters.endDate) queryParams.append('endDate', filters.endDate);

    const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return this.request(`tasks${query}`);
  }

  /**
   * Get appointments
   */
  async getAppointments(filters = {}) {
    const queryParams = new URLSearchParams();
    
    if (filters.leadId) queryParams.append('leadId', filters.leadId);
    if (filters.userId) queryParams.append('userId', filters.userId);
    if (filters.startDate) queryParams.append('startDate', filters.startDate);
    if (filters.endDate) queryParams.append('endDate', filters.endDate);
    if (filters.status) queryParams.append('status', filters.status);

    const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return this.request(`appointments${query}`);
  }

  /**
   * Get transactions
   */
  async getTransactions(filters = {}) {
    const queryParams = new URLSearchParams();
    
    if (filters.leadId) queryParams.append('leadId', filters.leadId);
    if (filters.status) queryParams.append('status', filters.status);

    const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return this.request(`transactions${query}`);
  }

  /**
   * Get system logs (pipeline changes, etc)
   */
  async getSystemLogs(filters = {}) {
    const queryParams = new URLSearchParams();
    
    if (filters.startDate) queryParams.append('startDate', filters.startDate);
    if (filters.endDate) queryParams.append('endDate', filters.endDate);
    if (filters.type) queryParams.append('type', filters.type);

    const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return this.request(`systemLogs${query}`);
  }

  /**
   * Get team members
   */
  async getTeamMembers() {
    return this.request('team/members');
  }

  /**
   * Get routing rules
   */
  async getRoutingRules() {
    return this.request('team/routing');
  }

  /**
   * Get AI Sales Agent working leads
   */
  async getAIWorkingLeads(filters = {}) {
    const queryParams = new URLSearchParams();
    
    if (filters.stage) queryParams.append('stage', filters.stage);
    if (filters.page) queryParams.append('page', filters.page.toString());
    if (filters.limit) queryParams.append('limit', filters.limit.toString());

    const query = queryParams.toString() ? `?${queryParams.toString()}` : '';
    return this.request(`salesAgent/workingLeads${query}`);
  }

  /**
   * Send SMS
   */
  async sendSMS(leadId, message, userId = null) {
    return this.request('message/sms/send', {
      method: 'POST',
      body: JSON.stringify({
        leadId,
        message,
        userId
      })
    });
  }

  /**
   * Send Email
   */
  async sendEmail(leadId, subject, body, userId = null) {
    return this.request('message/email/send', {
      method: 'POST',
      body: JSON.stringify({
        leadId,
        subject,
        body,
        userId
      })
    });
  }
}

module.exports = LoftyAPI;
