/**
 * Customer Service KPI Module
 * Tracks response times and satisfaction
 */

class CustomerServiceKPI {
  constructor(loftyAPI) {
    this.api = loftyAPI;
  }

  /**
   * Get customer service metrics
   */
  async getCSMetrics(startDate, endDate) {
    const [texts, emails, calls] = await Promise.all([
      this.api.getTextHistory({ startDate, endDate }),
      this.api.getEmailHistory({ startDate, endDate }),
      this.api.getCalls({ startDate, endDate })
    ]);

    return {
      responseTimes: this.calculateResponseTimes(texts, emails, calls),
      communicationVolume: this.calculateVolume(texts, emails, calls),
      satisfaction: await this.getSatisfactionMetrics(startDate, endDate)
    };
  }

  /**
   * Calculate response time metrics
   */
  calculateResponseTimes(texts, emails, calls) {
    // Calculate average response times
    const textResponseTimes = texts
      .filter(t => t.responseTime)
      .map(t => t.responseTime);
    
    const emailResponseTimes = emails
      .filter(e => e.responseTime)
      .map(e => e.responseTime);

    const avgTextResponse = textResponseTimes.length > 0
      ? (textResponseTimes.reduce((a, b) => a + b, 0) / textResponseTimes.length)
      : 0;

    const avgEmailResponse = emailResponseTimes.length > 0
      ? (emailResponseTimes.reduce((a, b) => a + b, 0) / emailResponseTimes.length)
      : 0;

    return {
      text: {
        averageMinutes: avgTextResponse.toFixed(1),
        target: 30,
        withinTarget: avgTextResponse <= 30
      },
      email: {
        averageMinutes: avgEmailResponse.toFixed(1),
        target: 240, // 4 hours
        withinTarget: avgEmailResponse <= 240
      },
      call: {
        total: calls.length,
        answered: calls.filter(c => c.answered).length,
        answerRate: calls.length > 0 
          ? ((calls.filter(c => c.answered).length / calls.length) * 100).toFixed(1)
          : 0
      }
    };
  }

  /**
   * Calculate communication volume
   */
  calculateVolume(texts, emails, calls) {
    return {
      texts: {
        sent: texts.filter(t => !t.incoming).length,
        received: texts.filter(t => t.incoming).length,
        total: texts.length
      },
      emails: {
        sent: emails.filter(e => !e.incoming).length,
        received: emails.filter(e => e.incoming).length,
        total: emails.length
      },
      calls: {
        outbound: calls.filter(c => c.direction === 'outbound').length,
        inbound: calls.filter(c => c.direction === 'inbound').length,
        total: calls.length
      }
    };
  }

  /**
   * Get satisfaction metrics
   */
  async getSatisfactionMetrics(startDate, endDate) {
    // This would integrate with review platforms
    // For now, return placeholder structure
    return {
      reviews: {
        total: 0,
        average: 0,
        fiveStar: 0
      },
      nps: {
        score: 0,
        promoters: 0,
        detractors: 0
      }
    };
  }
}

module.exports = CustomerServiceKPI;
