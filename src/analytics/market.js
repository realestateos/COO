/**
 * Market Intelligence Module
 * Compare DOM/DIM to market averages, market trend integration
 */

const LoftyAPI = require('../api/lofty');
const ConversionKPI = require('../kpi/conversion');
const Storage = require('../utils/storage');
const { log } = require('../utils/calculations');

class MarketIntelligence {
  constructor() {
    this.api = new LoftyAPI();
    this.conversionKPI = new ConversionKPI(this.api);
    this.storage = new Storage();
    
    // Market data API endpoints (example integrations)
    this.marketDataProviders = {
      zillow: 'https://api.zillow.com/data',
      realtor: 'https://api.realtor.com/market',
      local: process.env.LOCAL_MARKET_API_URL
    };
  }

  /**
   * Generate market intelligence report
   */
  async generateReport(area = null) {
    try {
      const [teamMetrics, marketData] = await Promise.all([
        this.getTeamMetrics(),
        this.getMarketData(area)
      ]);

      const comparison = this.compareToMarket(teamMetrics, marketData);
      const trends = this.analyzeMarketTrends(marketData);
      const positioning = this.analyzePositioning(teamMetrics, marketData);

      const report = {
        generatedAt: new Date().toISOString(),
        area: area || 'Primary Market',
        teamMetrics,
        marketData,
        comparison,
        trends,
        positioning,
        recommendations: this.generateRecommendations(comparison, positioning)
      };

      this.storage.saveSnapshot('market_intelligence', report);

      return report;
    } catch (error) {
      log(`Market intelligence failed: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get team performance metrics
   */
  async getTeamMetrics() {
    const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const today = new Date().toISOString().split('T')[0];

    const metrics = await this.conversionKPI.getPipelineMetrics(ninetyDaysAgo, today);
    const velocity = await this.conversionKPI.calculateVelocity();

    return {
      dom: parseFloat(metrics.velocity.avgDOM) || 0,
      dim: parseFloat(metrics.velocity.avgDIM) || 0,
      listToContractRatio: this.calculateListToContract(metrics),
      closeRate: parseFloat(metrics.funnel.closed.conversion) || 0,
      avgPrice: await this.getTeamAvgPrice(),
      pricePerSqFt: null, // Would need property data
      totalVolume: await this.getTeamVolume(),
      totalTransactions: metrics.funnel.closed.count
    };
  }

  /**
   * Get market data from external sources
   */
  async getMarketData(area) {
    // This is a placeholder for external market data integration
    // In production, this would call Zillow, Realtor.com, or local MLS APIs
    
    const mockMarketData = {
      area: area || 'Phoenix Metro',
      reportDate: new Date().toISOString(),
      dom: 35, // Days on market
      dim: 45, // Days in market
      listToContractRatio: 85,
      closeRate: 92,
      avgPrice: 485000,
      pricePerSqFt: 265,
      inventory: 4500,
      monthsOfInventory: 2.1,
      priceTrend: {
        direction: 'up',
        change: 3.2, // 3.2% increase
        period: 'year_over_year'
      },
      salesTrend: {
        direction: 'down',
        change: -5.1,
        period: 'year_over_year'
      },
      marketType: 'seller', // seller, buyer, balanced
      competitiveness: 'high'
    };

    // Try to fetch real data if API is configured
    if (process.env.MARKET_DATA_API_KEY) {
      try {
        const realData = await this.fetchExternalMarketData(area);
        return { ...mockMarketData, ...realData, source: 'external' };
      } catch (error) {
        log(`External market data fetch failed, using defaults: ${error.message}`, 'warn');
      }
    }

    return { ...mockMarketData, source: 'estimated' };
  }

  /**
   * Fetch external market data
   */
  async fetchExternalMarketData(area) {
    // Implementation would vary based on which provider is used
    // This is a placeholder structure
    
    const response = await fetch(`${this.marketDataProviders.local}/market-data?area=${area}`, {
      headers: {
        'Authorization': `Bearer ${process.env.MARKET_DATA_API_KEY}`
      }
    });

    if (!response.ok) {
      throw new Error('Failed to fetch external market data');
    }

    return await response.json();
  }

  /**
   * Compare team metrics to market
   */
  compareToMarket(team, market) {
    const comparisons = {
      dom: {
        team: team.dom,
        market: market.dom,
        difference: team.dom - market.dom,
        percentDiff: market.dom > 0 ? ((team.dom - market.dom) / market.dom * 100).toFixed(1) : 0,
        better: team.dom <= market.dom,
        interpretation: this.interpretDOM(team.dom, market.dom)
      },
      dim: {
        team: team.dim,
        market: market.dim,
        difference: team.dim - market.dim,
        percentDiff: market.dim > 0 ? ((team.dim - market.dim) / market.dim * 100).toFixed(1) : 0,
        better: team.dim <= market.dim,
        interpretation: this.interpretDIM(team.dim, market.dim)
      },
      closeRate: {
        team: team.closeRate,
        market: market.closeRate,
        difference: (team.closeRate - market.closeRate).toFixed(1),
        percentDiff: ((team.closeRate - market.closeRate)).toFixed(1),
        better: team.closeRate >= market.closeRate,
        interpretation: this.interpretCloseRate(team.closeRate, market.closeRate)
      },
      avgPrice: {
        team: team.avgPrice,
        market: market.avgPrice,
        difference: team.avgPrice - market.avgPrice,
        percentDiff: market.avgPrice > 0 ? ((team.avgPrice - market.avgPrice) / market.avgPrice * 100).toFixed(1) : 0,
        better: null, // Context dependent
        interpretation: 'Team average price vs market average'
      }
    };

    // Overall score
    const scores = [
      comparisons.dom.better ? 1 : 0,
      comparisons.dim.better ? 1 : 0,
      comparisons.closeRate.better ? 1 : 0
    ];
    const overallScore = (scores.reduce((sum, s) => sum + s, 0) / scores.length * 100).toFixed(0);

    return {
      ...comparisons,
      overallScore: parseInt(overallScore),
      summary: overallScore >= 80 ? 'Outperforming market' : 
               overallScore >= 60 ? 'On par with market' : 
               'Underperforming market'
    };
  }

  /**
   * Interpret DOM comparison
   */
  interpretDOM(team, market) {
    const diff = team - market;
    if (diff <= -7) return 'Significantly faster than market';
    if (diff <= -3) return 'Faster than market';
    if (diff <= 3) return 'On par with market';
    if (diff <= 7) return 'Slower than market';
    return 'Significantly slower than market';
  }

  /**
   * Interpret DIM comparison
   */
  interpretDIM(team, market) {
    const diff = team - market;
    if (diff <= -7) return 'Significantly faster closings';
    if (diff <= -3) return 'Faster closings than market';
    if (diff <= 3) return 'On par with market';
    if (diff <= 7) return 'Slower than market average';
    return 'Significantly slower than market';
  }

  /**
   * Interpret close rate comparison
   */
  interpretCloseRate(team, market) {
    const diff = team - market;
    if (diff >= 5) return 'Excellent close rate';
    if (diff >= 2) return 'Above market average';
    if (diff >= -2) return 'On par with market';
    if (diff >= -5) return 'Below market average';
    return 'Needs improvement';
  }

  /**
   * Analyze market trends
   */
  analyzeMarketTrends(marketData) {
    return {
      priceTrend: {
        direction: marketData.priceTrend.direction,
        change: marketData.priceTrend.change,
        impact: marketData.priceTrend.change > 5 ? 'Significant appreciation' :
                marketData.priceTrend.change > 0 ? 'Modest appreciation' :
                marketData.priceTrend.change > -3 ? 'Stable prices' : 'Declining prices'
      },
      inventoryTrend: {
        monthsOfInventory: marketData.monthsOfInventory,
        marketType: this.determineMarketType(marketData.monthsOfInventory),
        competitiveness: marketData.competitiveness
      },
      salesVelocity: {
        direction: marketData.salesTrend.direction,
        change: marketData.salesTrend.change,
        interpretation: marketData.salesTrend.change < -5 ? 'Slowing market' :
                       marketData.salesTrend.change > 5 ? 'Accelerating market' : 'Steady market'
      }
    };
  }

  /**
   * Determine market type based on inventory
   */
  determineMarketType(monthsOfInventory) {
    if (monthsOfInventory < 2) return 'strong_seller';
    if (monthsOfInventory < 3) return 'seller';
    if (monthsOfInventory < 5) return 'balanced';
    if (monthsOfInventory < 7) return 'buyer';
    return 'strong_buyer';
  }

  /**
   * Analyze competitive positioning
   */
  analyzePositioning(team, market) {
    const domAdvantage = market.dom - team.dom;
    const priceAdvantage = ((team.avgPrice - market.avgPrice) / market.avgPrice * 100);

    return {
      speedPositioning: domAdvantage > 5 ? 'premium_fast' : 
                       domAdvantage > 0 ? 'fast' : 
                       domAdvantage > -5 ? 'average' : 'slow',
      pricePositioning: priceAdvantage > 10 ? 'luxury' : 
                       priceAdvantage > 0 ? 'above_average' : 
                       priceAdvantage > -10 ? 'average' : 'budget',
      competitiveAdvantages: this.identifyAdvantages(team, market),
      improvementAreas: this.identifyImprovements(team, market)
    };
  }

  /**
   * Identify competitive advantages
   */
  identifyAdvantages(team, market) {
    const advantages = [];

    if (team.dom < market.dom - 3) {
      advantages.push('Faster sales than market average');
    }
    if (team.dim < market.dim - 3) {
      advantages.push('Quicker closing process');
    }
    if (team.closeRate > market.closeRate + 2) {
      advantages.push('Higher close rate than market');
    }
    if (team.avgPrice > market.avgPrice * 1.1) {
      advantages.push('Premium price point specialist');
    }

    return advantages;
  }

  /**
   * Identify improvement areas
   */
  identifyImprovements(team, market) {
    const improvements = [];

    if (team.dom > market.dom + 3) {
      improvements.push('Reduce days on market through better pricing/staging');
    }
    if (team.dim > market.dim + 3) {
      improvements.push('Streamline closing process');
    }
    if (team.closeRate < market.closeRate - 2) {
      improvements.push('Improve transaction management to increase close rate');
    }

    return improvements;
  }

  /**
   * Generate recommendations
   */
  generateRecommendations(comparison, positioning) {
    const recommendations = [];

    // Pricing recommendations
    if (!comparison.dom.better) {
      recommendations.push({
        area: 'Pricing Strategy',
        recommendation: 'Review pricing strategy - listings staying on market longer than average',
        priority: 'high'
      });
    }

    // Process recommendations
    if (!comparison.dim.better) {
      recommendations.push({
        area: 'Transaction Management',
        recommendation: 'Implement checklists to reduce time to close',
        priority: 'medium'
      });
    }

    // Market positioning
    if (positioning.speedPositioning === 'slow') {
      recommendations.push({
        area: 'Marketing',
        recommendation: 'Increase marketing spend or improve listing presentation',
        priority: 'high'
      });
    }

    return recommendations;
  }

  /**
   * Calculate list to contract ratio
   */
  calculateListToContract(metrics) {
    const listed = metrics.funnel.lead.count;
    const contracted = metrics.funnel.pending.count;
    return listed > 0 ? Math.round((contracted / listed) * 100) : 0;
  }

  /**
   * Get team average price
   */
  async getTeamAvgPrice() {
    const transactions = await this.api.getTransactions({ status: 'closed' });
    if (transactions.length === 0) return 0;
    
    const total = transactions.reduce((sum, t) => sum + parseFloat(t.price || 0), 0);
    return Math.round(total / transactions.length);
  }

  /**
   * Get team volume
   */
  async getTeamVolume() {
    const transactions = await this.api.getTransactions({ status: 'closed' });
    return transactions.reduce((sum, t) => sum + parseFloat(t.price || 0), 0);
  }

  /**
   * Format report as text
   */
  formatAsText(report) {
    const c = report.comparison;
    
    const lines = [
      '🏘️ MARKET INTELLIGENCE REPORT',
      `Area: ${report.area}`,
      `Generated: ${new Date(report.generatedAt).toLocaleString()}`,
      '',
      'TEAM VS MARKET COMPARISON:',
      `  Overall Score: ${c.overallScore}/100 - ${c.summary}`,
      '',
      'Days on Market:',
      `  Team: ${c.dom.team} | Market: ${c.dom.market} | ${c.dom.better ? '✅' : '⚠️'} ${c.dom.interpretation}`,
      '',
      'Days in Market:',
      `  Team: ${c.dim.team} | Market: ${c.dim.market} | ${c.dim.better ? '✅' : '⚠️'} ${c.dim.interpretation}`,
      '',
      'Close Rate:',
      `  Team: ${c.closeRate.team}% | Market: ${c.closeRate.market}% | ${c.closeRate.better ? '✅' : '⚠️'} ${c.closeRate.interpretation}`,
      '',
      'MARKET TRENDS:',
      `  Prices: ${report.trends.priceTrend.direction} ${report.trends.priceTrend.change}%`,
      `  Inventory: ${report.trends.inventoryTrend.monthsOfInventory} months (${report.trends.inventoryTrend.marketType})`,
      `  Sales: ${report.trends.salesVelocity.interpretation}`
    ];

    return lines.join('\n');
  }
}

module.exports = MarketIntelligence;
