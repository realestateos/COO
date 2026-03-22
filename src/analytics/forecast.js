/**
 * Forecasting Module
 * Predict closings, revenue, and lead flow
 */

const LoftyAPI = require('../api/lofty');
const ConversionKPI = require('../kpi/conversion');
const InsideSalesKPI = require('../kpi/inside-sales');
const Storage = require('../utils/storage');
const { log, formatCurrency } = require('../utils/calculations');

class ForecastingModule {
  constructor() {
    this.api = new LoftyAPI();
    this.conversionKPI = new ConversionKPI(this.api);
    this.isaKPI = new InsideSalesKPI(this.api);
    this.storage = new Storage();
    
    // Historical conversion rates for forecasting
    this.defaultRates = {
      leadToContact: 0.25,
      contactToAppointment: 0.50,
      appointmentToSigned: 0.40,
      signedToPending: 0.80,
      pendingToClosed: 0.95
    };
  }

  /**
   * Generate comprehensive forecast
   */
  async generateForecast() {
    try {
      const [pipeline, historical] = await Promise.all([
        this.getCurrentPipeline(),
        this.getHistoricalRates()
      ]);

      const forecast = {
        generatedAt: new Date().toISOString(),
        historicalRates: historical,
        predictions: {
          '30day': await this.predictPeriod(30, pipeline, historical),
          '60day': await this.predictPeriod(60, pipeline, historical),
          '90day': await this.predictPeriod(90, pipeline, historical)
        },
        leadFlow: await this.projectLeadFlow(),
        trends: this.analyzeTrends()
      };

      // Store forecast
      this.storage.saveSnapshot('forecast', forecast);

      return forecast;
    } catch (error) {
      log(`Forecast generation failed: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get current pipeline with stage breakdown
   */
  async getCurrentPipeline() {
    const today = new Date().toISOString().split('T')[0];
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const [pipeline, metrics] = await Promise.all([
      this.conversionKPI.getPendingPipeline(),
      this.conversionKPI.getPipelineMetrics(thirtyDaysAgo, today)
    ]);

    return {
      totalPending: pipeline.totalPending,
      totalValue: parseFloat(pipeline.totalValue),
      avgDealSize: parseFloat(pipeline.avgDealSize),
      stages: {
        lead: metrics.funnel.lead.count,
        contact: metrics.funnel.contact.count,
        appointmentSet: metrics.funnel.appointmentSet.count,
        appointmentHeld: metrics.funnel.appointmentHeld.count,
        signed: metrics.funnel.signed.count,
        pending: metrics.funnel.pending.count
      }
    };
  }

  /**
   * Get historical conversion rates
   */
  async getHistoricalRates() {
    const snapshots = this.storage.getSnapshots('kpi_conversion', 90);
    
    if (snapshots.length < 7) {
      return this.defaultRates;
    }

    // Calculate average rates from historical data
    const rates = snapshots.map(s => s.data.funnel);
    
    return {
      leadToContact: this.avg(rates.map(r => parseFloat(r.contact?.conversion) || 0)) / 100 || this.defaultRates.leadToContact,
      contactToAppointment: this.avg(rates.map(r => parseFloat(r.appointmentSet?.conversion) || 0)) / 100 || this.defaultRates.contactToAppointment,
      appointmentToSigned: this.avg(rates.map(r => parseFloat(r.signed?.conversion) || 0)) / 100 || this.defaultRates.appointmentToSigned,
      signedToPending: this.avg(rates.map(r => parseFloat(r.pending?.conversion) || 0)) / 100 || this.defaultRates.signedToPending,
      pendingToClosed: this.avg(rates.map(r => parseFloat(r.closed?.conversion) || 0)) / 100 || this.defaultRates.pendingToClosed
    };
  }

  /**
   * Predict outcomes for a specific period
   */
  async predictPeriod(days, pipeline, rates) {
    // Current stage counts
    const current = pipeline.stages;

    // Calculate velocity (deals moving per day)
    const velocity = await this.calculateVelocity();

    // Predict conversions based on current pipeline
    const predictions = {
      fromLead: this.predictStage(current.lead, rates.leadToContact, days, velocity),
      fromContact: this.predictStage(current.contact, rates.contactToAppointment, days, velocity),
      fromAppointment: this.predictStage(current.appointmentHeld, rates.appointmentToSigned, days, velocity),
      fromSigned: this.predictStage(current.signed, rates.signedToPending * rates.pendingToClosed, days, velocity),
      fromPending: this.predictStage(current.pending, rates.pendingToClosed, days, velocity)
    };

    // Calculate expected closings
    const expectedClosings = Math.round(
      predictions.fromLead.closings +
      predictions.fromContact.closings +
      predictions.fromAppointment.closings +
      predictions.fromSigned.closings +
      predictions.fromPending.closings
    );

    // Calculate revenue
    const expectedRevenue = expectedClosings * pipeline.avgDealSize;

    // Confidence interval (±20% for 30 days, ±30% for 60 days, ±40% for 90 days)
    const uncertainty = 0.2 + (days / 30 - 1) * 0.1;
    const confidenceLow = Math.round(expectedClosings * (1 - uncertainty));
    const confidenceHigh = Math.round(expectedClosings * (1 + uncertainty));

    return {
      period: `${days} days`,
      expectedClosings,
      confidenceRange: { low: confidenceLow, high: confidenceHigh },
      expectedRevenue: Math.round(expectedRevenue),
      avgDealSize: pipeline.avgDealSize,
      byStage: predictions
    };
  }

  /**
   * Predict conversions from a specific stage
   */
  predictStage(count, conversionRate, days, velocity) {
    // Adjust for velocity (how quickly deals move)
    const timeToConvert = 30 / velocity; // Average days to move through pipeline
    const probabilityOfConverting = Math.min(days / timeToConvert, 1);
    
    const closings = count * conversionRate * probabilityOfConverting;
    
    return {
      startingCount: count,
      conversionRate,
      probabilityOfConverting,
      closings: Math.round(closings * 10) / 10
    };
  }

  /**
   * Calculate pipeline velocity
   */
  async calculateVelocity() {
    const sixtyDaysAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const today = new Date().toISOString().split('T')[0];

    const metrics = await this.conversionKPI.getPipelineMetrics(sixtyDaysAgo, today);
    
    // Velocity = number of stages progressed / total time
    const totalStages = 6; // Lead -> Contact -> Appt Set -> Appt Held -> Signed -> Pending -> Closed
    const closedDeals = metrics.funnel.closed.count;
    
    if (closedDeals === 0) return 1; // Default: 1 stage per 30 days
    
    // Average days to close
    const velocity = (60 * totalStages) / closedDeals;
    return Math.max(velocity, 0.5); // Minimum velocity
  }

  /**
   * Project lead flow based on marketing spend
   */
  async projectLeadFlow() {
    // Get historical lead generation
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const today = new Date().toISOString().split('T')[0];

    const leads = await this.api.getLeads({
      startDate: ninetyDaysAgo,
      endDate: today,
      limit: 1000
    });

    // Calculate daily average
    const dailyAverage = leads.length / 90;
    
    // Group by source
    const bySource = {};
    leads.forEach(lead => {
      const source = lead.source || 'Unknown';
      bySource[source] = (bySource[source] || 0) + 1;
    });

    // Calculate trend
    const recent30Days = leads.filter(l => 
      new Date(l.createdAt) > new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    ).length;
    const previous30Days = leads.filter(l => {
      const date = new Date(l.createdAt);
      return date > new Date(Date.now() - 60 * 24 * 60 * 60 * 1000) && 
             date <= new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    }).length;

    const trend = previous30Days > 0 
      ? ((recent30Days - previous30Days) / previous30Days * 100).toFixed(1)
      : 0;

    return {
      dailyAverage: Math.round(dailyAverage * 10) / 10,
      monthlyProjection: Math.round(dailyAverage * 30),
      trend: parseFloat(trend),
      bySource: Object.entries(bySource)
        .map(([source, count]) => ({ source, count, daily: Math.round(count / 90 * 10) / 10 }))
        .sort((a, b) => b.count - a.count),
      next30Days: {
        projected: Math.round(dailyAverage * 30 * (1 + parseFloat(trend) / 100)),
        confidence: 'medium'
      }
    };
  }

  /**
   * Analyze historical trends
   */
  analyzeTrends() {
    const forecasts = this.storage.getSnapshots('forecast', 30);
    
    if (forecasts.length < 2) {
      return { direction: 'stable', strength: 'insufficient data' };
    }

    const recent = forecasts.slice(-7);
    const older = forecasts.slice(-14, -7);

    const recentAvg = this.avg(recent.map(f => f.data.predictions['30day'].expectedRevenue));
    const olderAvg = this.avg(older.map(f => f.data.predictions['30day'].expectedRevenue));

    const change = olderAvg > 0 ? ((recentAvg - olderAvg) / olderAvg * 100) : 0;

    return {
      direction: change > 5 ? 'up' : change < -5 ? 'down' : 'stable',
      change: change.toFixed(1),
      strength: Math.abs(change) > 15 ? 'strong' : Math.abs(change) > 5 ? 'moderate' : 'weak'
    };
  }

  /**
   * Calculate average
   */
  avg(values) {
    if (values.length === 0) return 0;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
  }

  /**
   * Format forecast as text report
   */
  formatAsText(forecast) {
    const lines = [
      '🔮 REVENUE FORECAST',
      `Generated: ${new Date(forecast.generatedAt).toLocaleString()}`,
      '',
      '30-DAY PREDICTION:',
      `  Expected Closings: ${forecast.predictions['30day'].expectedClosings} (${forecast.predictions['30day'].confidenceRange.low}-${forecast.predictions['30day'].confidenceRange.high})`,
      `  Expected Revenue: ${formatCurrency(forecast.predictions['30day'].expectedRevenue)}`,
      '',
      '60-DAY PREDICTION:',
      `  Expected Closings: ${forecast.predictions['60day'].expectedClosings} (${forecast.predictions['60day'].confidenceRange.low}-${forecast.predictions['60day'].confidenceRange.high})`,
      `  Expected Revenue: ${formatCurrency(forecast.predictions['60day'].expectedRevenue)}`,
      '',
      '90-DAY PREDICTION:',
      `  Expected Closings: ${forecast.predictions['90day'].expectedClosings} (${forecast.predictions['90day'].confidenceRange.low}-${forecast.predictions['90day'].confidenceRange.high})`,
      `  Expected Revenue: ${formatCurrency(forecast.predictions['90day'].expectedRevenue)}`,
      '',
      'LEAD FLOW PROJECTION:',
      `  Daily Average: ${forecast.leadFlow.dailyAverage}`,
      `  Monthly Projection: ${forecast.leadFlow.monthlyProjection}`,
      `  Trend: ${forecast.leadFlow.trend > 0 ? '+' : ''}${forecast.leadFlow.trend}%`,
      '',
      `Trend Analysis: ${forecast.trends.direction} (${forecast.trends.strength})`
    ];

    return lines.join('\n');
  }
}

module.exports = ForecastingModule;

// Run if called directly
if (require.main === module) {
  const forecast = new ForecastingModule();
  
  forecast.generateForecast()
    .then(result => {
      console.log(forecast.formatAsText(result));
    })
    .catch(err => {
      console.error('Forecast failed:', err);
      process.exit(1);
    });
}
