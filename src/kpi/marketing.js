/**
 * Marketing KPI Module
 * Tracks lead generation and campaign performance
 */

class MarketingKPI {
  constructor(loftyAPI) {
    this.api = loftyAPI;
  }

  /**
   * Get marketing performance metrics
   */
  async getMarketingMetrics(startDate, endDate) {
    const leads = await this.api.getLeads({ startDate, endDate, limit: 1000 });
    
    return {
      overview: this.calculateOverview(leads, startDate, endDate),
      bySource: this.calculateBySource(leads),
      byDay: this.calculateByDay(leads),
      quality: this.calculateLeadQuality(leads)
    };
  }

  /**
   * Calculate marketing overview
   */
  calculateOverview(leads, startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const days = Math.max(1, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));

    const totalLeads = leads.length;
    const uniqueSources = new Set(leads.map(l => l.source)).size;

    return {
      totalLeads,
      dailyAverage: (totalLeads / days).toFixed(1),
      uniqueSources,
      period: days,
      newVsReturning: {
        new: leads.filter(l => l.type === 'new').length,
        returning: leads.filter(l => l.type === 'returning').length
      }
    };
  }

  /**
   * Calculate metrics by lead source
   */
  calculateBySource(leads) {
    const sources = {};

    for (const lead of leads) {
      const source = lead.source || 'Unknown';
      if (!sources[source]) {
        sources[source] = {
          count: 0,
          byType: {},
          byStage: {}
        };
      }
      
      sources[source].count++;
      
      const type = lead.type || 'Unknown';
      sources[source].byType[type] = (sources[source].byType[type] || 0) + 1;
      
      const stage = lead.stage || 'New';
      sources[source].byStage[stage] = (sources[source].byStage[stage] || 0) + 1;
    }

    // Calculate percentages and sort by volume
    return Object.entries(sources)
      .map(([source, data]) => ({
        source,
        count: data.count,
        percentage: ((data.count / leads.length) * 100).toFixed(1),
        byType: data.byType,
        byStage: data.byStage
      }))
      .sort((a, b) => b.count - a.count);
  }

  /**
   * Calculate daily lead flow
   */
  calculateByDay(leads) {
    const days = {};

    for (const lead of leads) {
      const date = lead.createdAt 
        ? new Date(lead.createdAt).toISOString().split('T')[0]
        : 'Unknown';
      
      if (!days[date]) {
        days[date] = { count: 0, sources: {} };
      }
      
      days[date].count++;
      
      const source = lead.source || 'Unknown';
      days[date].sources[source] = (days[date].sources[source] || 0) + 1;
    }

    return Object.entries(days)
      .map(([date, data]) => ({ date, ...data }))
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  /**
   * Calculate lead quality metrics
   */
  calculateLeadQuality(leads) {
    const scored = leads.filter(l => l.score !== undefined);
    const avgScore = scored.length > 0 
      ? (scored.reduce((sum, l) => sum + (l.score || 0), 0) / scored.length).toFixed(1)
      : 0;

    const highQuality = scored.filter(l => (l.score || 0) >= 80).length;
    const mediumQuality = scored.filter(l => (l.score || 0) >= 50 && (l.score || 0) < 80).length;
    const lowQuality = scored.filter(l => (l.score || 0) < 50).length;

    return {
      totalScored: scored.length,
      averageScore: avgScore,
      distribution: {
        high: highQuality,
        medium: mediumQuality,
        low: lowQuality
      },
      highQualityRate: scored.length > 0 ? ((highQuality / scored.length) * 100).toFixed(1) : 0
    };
  }

  /**
   * Get cost per lead (requires manual input of ad spend)
   */
  async getCostPerLead(startDate, endDate, adSpendBySource = {}) {
    const leads = await this.api.getLeads({ startDate, endDate, limit: 1000 });
    const bySource = this.calculateBySource(leads);

    return bySource.map(sourceData => {
      const spend = adSpendBySource[sourceData.source] || 0;
      return {
        source: sourceData.source,
        leads: sourceData.count,
        adSpend: spend,
        costPerLead: sourceData.count > 0 ? (spend / sourceData.count).toFixed(2) : 0
      };
    });
  }

  /**
   * Compare lead flow to previous period
   */
  async getTrendComparison(currentStart, currentEnd) {
    const currentPeriod = await this.api.getLeads({ 
      startDate: currentStart, 
      endDate: currentEnd,
      limit: 1000 
    });

    // Calculate previous period dates
    const currentStartDate = new Date(currentStart);
    const currentEndDate = new Date(currentEnd);
    const periodLength = currentEndDate - currentStartDate;
    
    const prevEndDate = new Date(currentStartDate.getTime() - 1);
    const prevStartDate = new Date(prevEndDate.getTime() - periodLength);

    const previousPeriod = await this.api.getLeads({ 
      startDate: prevStartDate.toISOString(), 
      endDate: prevEndDate.toISOString(),
      limit: 1000 
    });

    const currentCount = currentPeriod.length;
    const previousCount = previousPeriod.length;
    const change = previousCount > 0 
      ? ((currentCount - previousCount) / previousCount * 100).toFixed(1)
      : 0;

    return {
      current: currentCount,
      previous: previousCount,
      change: `${change > 0 ? '+' : ''}${change}%`,
      isPositive: parseFloat(change) >= 0
    };
  }
}

module.exports = MarketingKPI;
